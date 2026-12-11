// Run with: node --test scripts/build-gallery.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, labelFor, escapeHtml } from './build-gallery.mjs';

test('label comes from the file name', () => {
  assert.equal(labelFor('07-sites-list.png'), '07 sites list');
});

test('escapes file names, tolerates an empty or missing folder', () => {
  const root = mkdtempSync(join(tmpdir(), 'gal-'));
  mkdirSync(join(root, 'admin'));
  writeFileSync(join(root, 'admin', '01-a"<b>.png'), '');
  const { out } = build(root, new Date(0));
  const html = readFileSync(out, 'utf8');
  assert.ok(!html.includes('<b>'));
  assert.ok(html.includes('01 a&quot;&lt;b&gt;'));
  assert.ok(html.includes('No screenshots yet.'));
  assert.equal(escapeHtml(`&'`), '&amp;&#39;');
});
