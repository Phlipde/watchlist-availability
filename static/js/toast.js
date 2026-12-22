// The toast at the bottom of the page: one message at a time; errors stay longer, a change can offer "Undo".
export function createToast() {
  const toastElement = document.getElementById('app-toast');
  const toast = window.bootstrap ? bootstrap.Toast.getOrCreateInstance(toastElement, {autohide: false}) : {show() {}, hide() {}};
  let toastTimer;
  let toastUndo = null;
  const undoButton = document.getElementById('toast-undo');
  const undoText = undoButton.textContent;  // "Undo"; a toast can name its own way back
  // An error must not look like routine feedback: red border, announced at once, shown longer.
  // With `undo` the toast offers "Undo" for about five seconds.
  function showToast(message, error = false, undo = null, undoLabel = undoText) {
    document.getElementById('toast-message').textContent = message;
    toastElement.classList.toggle('toast-error', error);
    toastElement.setAttribute('role', error ? 'alert' : 'status');
    toastUndo = undo;
    undoButton.hidden = !undo;
    undoButton.textContent = undoLabel;
    clearTimeout(toastTimer);
    toast.show();
    toastTimer = setTimeout(() => { toastUndo = null; toast.hide(); }, error ? 6000 : undo ? 5000 : 2400);
  }
  undoButton.addEventListener('click', () => {
    const undo = toastUndo;
    toastUndo = null;
    toast.hide();
    undo?.();
  });
  return {showToast};
}
