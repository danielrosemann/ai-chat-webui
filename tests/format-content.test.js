import test from 'node:test';
import assert from 'node:assert/strict';
import { formatContent, escapeHtml } from '../utils.js';

test('raw HTML in model output is escaped, never executed', () => {
  const out = formatContent('<img src=x onerror="alert(1)"> and <script>alert(2)</script>');
  assert.ok(!out.includes('<img'));
  assert.ok(!out.includes('<script'));
  assert.ok(out.includes('&lt;img'));
});

test('### headers render as h3 with their text escaped', () => {
  const out = formatContent('### Hello <b>world</b>');
  assert.ok(out.includes('<h3 class="content-header">Hello &lt;b&gt;world&lt;/b&gt;</h3>'));
});

test('code blocks escape code and sanitize the language label', () => {
  const out = formatContent('```js\nconst x = "<tag>";\n```');
  assert.ok(out.includes('language-js'));
  assert.ok(out.includes('&lt;tag&gt;'));
  assert.ok(!out.includes('"<tag>"'));
});

test('bold and numbered lists still work on escaped text', () => {
  const out = formatContent('**bold & co**\n1. first\n2. second');
  assert.ok(out.includes('<strong>bold &amp; co</strong>'));
  assert.ok(out.includes('<ol><li>first</li>'));
});

test('non-string input renders empty', () => {
  assert.equal(formatContent(null), '');
  assert.equal(formatContent(undefined), '');
  assert.equal(escapeHtml(null), '');
});
