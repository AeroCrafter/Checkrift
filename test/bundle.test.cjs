'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { build } = require('../scripts/bundle.cjs');

test('single HTML is reproducible with embedded local code and styles', () => {
  const page = build();
  assert.equal(build(), page);
  assert.doesNotMatch(page, /<script[^>]+src=|rel="stylesheet"|unsafe-inline|unsafe-eval/);
  assert.match(page, /connect-src 'none'/);
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const inputs = ['checkrift.js', 'examples.js', 'app.js'].map(file =>
    fs.readFileSync(path.resolve(__dirname, '../docs', file), 'utf8').replace(/\r\n/g, '\n'));
  assert.deepEqual(scripts, inputs);
});
test('only embedded scripts and styles are allowed by the offline policy', () => {
  const page = build();
  for (const [tag, count] of [['script', 3], ['style', 1]]) {
    const regex = new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>', 'g');
    const values = Array.from(page.matchAll(regex), m => m[1]);
    assert.equal(values.length, count);
    const hashes = values.map(s => "'sha256-" + createHash('sha256').update(s).digest('base64') + "'");
    assert.ok(page.includes(tag + '-src ' + hashes.join(' ') + ';'));
  }
});
