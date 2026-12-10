// Every browser module must parse: a quote slip in one file stops the whole page (no build step catches it).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readdirSync} from 'node:fs';

test('every static/js module parses', () => {
  for (const name of readdirSync('static/js').filter(file => file.endsWith('.js'))) {
    assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', `static/js/${name}`], {stdio: 'pipe'}), name);
  }
});
