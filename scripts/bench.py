"""Repeatable speed check: median and p95 of the main pages against a COPY of a data directory.

    .venv/Scripts/python.exe scripts/bench.py <data dir> [--runs 30] [--lock]

The data directory is copied to a temp folder first; the original is never touched. All outgoing
HTTP is blocked, the scheduler is off and no scan is started. Uses the Flask test client (no server).
"""

import argparse
import os
import shutil
import statistics
import sys
import tempfile
import threading
import time
from pathlib import Path
from unittest.mock import patch

PAGES = ["/", "/watchlist", "/api/latest", "/settings/data", "/subscriptions", "/stats"]


def block_network() -> None:
    import requests

    def refuse(*args, **kwargs):
        raise RuntimeError("bench: outgoing HTTP is blocked")

    patch.object(requests.Session, "request", refuse).start()
    patch.object(requests, "request", refuse).start()


def p95(values: list[float]) -> float:
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(len(ordered) * 0.95))]


def timed(client, path: str) -> tuple[float, int]:
    start = time.perf_counter()
    response = client.get(path)
    elapsed = (time.perf_counter() - start) * 1000
    assert response.status_code == 200, f"{path}: HTTP {response.status_code}"
    return elapsed, len(response.data)


def lock_wait(app_module, client, runs: int) -> None:
    """Reads of /api/latest while another thread keeps saving the latest scan (a scan's worst case).

    A real scan fetches from TMDB outside the lock and writes in short bursts; this is the write part only.
    """
    store = app_module._STORE
    scan = store.latest_scan(profile_id=1)
    if not scan:
        print("lock: no saved scan in the data, skipped")
        return
    stop = threading.Event()

    def writer() -> None:
        while not stop.is_set():
            store.save_scan(
                scan["country"],
                scan["source_name"],
                scan["watchlist_key"],
                scan["results"],
                scan["unavailable"],
                scan["stats"],
                profile_id=1,
            )

    quiet = [timed(client, "/api/latest")[0] for _ in range(runs)]
    thread = threading.Thread(target=writer, daemon=True)
    thread.start()
    busy = [timed(client, "/api/latest")[0] for _ in range(runs)]
    stop.set()
    thread.join()
    print(f"lock  /api/latest, no writer:   median {statistics.median(quiet):.1f} ms, p95 {p95(quiet):.1f}")
    print(f"lock  /api/latest, with writer: median {statistics.median(busy):.1f} ms, p95 {p95(busy):.1f}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("data_dir", nargs="?", default=os.getenv("WATCHLIST_DATA_DIR"))
    parser.add_argument("--runs", type=int, default=30)
    parser.add_argument("--lock", action="store_true", help="also time reads while a fake scan writes")
    args = parser.parse_args()
    if not args.data_dir or not Path(args.data_dir).is_dir():
        parser.error("give a data directory (argument or WATCHLIST_DATA_DIR)")

    work = Path(tempfile.mkdtemp(prefix="wl-bench-"))
    try:
        # The old-layout copies (.pre-vN) are not needed.
        shutil.copytree(args.data_dir, work / "data", ignore=shutil.ignore_patterns("*.pre-v*"))
        os.environ["WATCHLIST_DATA_DIR"] = str(work / "data")
        os.environ["WATCHLIST_DISABLE_SCHEDULER"] = "1"
        os.environ.pop("WATCHLIST_DB", None)
        block_network()
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
        import app as app_module  # reads the environment above when it is imported

        client = app_module.app.test_client()
        sizes: dict[str, int] = {}
        print(f"{'page':<18}{'median ms':>10}{'p95 ms':>10}{'bytes':>10}")
        for path in PAGES:
            timed(client, path)  # warm-up
            times = []
            for _ in range(args.runs):
                elapsed, sizes[path] = timed(client, path)
                times.append(elapsed)
            print(f"{path:<18}{statistics.median(times):>10.1f}{p95(times):>10.1f}{sizes[path]:>10}")
        tag = client.get("/api/latest").headers.get("ETag", "")
        if tag:  # a revalidation that matches: no body, no JSON, no gzip
            times = []
            for _ in range(args.runs):
                start = time.perf_counter()
                answer = client.get("/api/latest", headers={"If-None-Match": tag})
                times.append((time.perf_counter() - start) * 1000)
                assert answer.status_code == 304
            label = "/api/latest 304"
            print(f"{label:<18}{statistics.median(times):>10.1f}{p95(times):>10.1f}{len(answer.data):>10}")
        if args.lock:
            lock_wait(app_module, client, args.runs)
        app_module._STORE.close()
    finally:
        shutil.rmtree(work, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
