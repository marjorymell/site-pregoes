import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookmarkletUrl } from '../site/js/bookmarklet.js';

test('bookmarklet is a self-contained script', () => {
  const code = decodeURIComponent(bookmarkletUrl.replace(/^javascript:/, ''));
  assert.doesNotThrow(() => new Function(code));
  assert.doesNotMatch(code, /\bimport\b|\bexport\b/);
});
