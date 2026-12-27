'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { compare, audit } = require('../docs/checkrift.js');
const source = name => fs.readFileSync(path.resolve(__dirname, '../docs', name), 'utf8');

test('mixed example distinguishes new, recurring, changed, fixed and skipped jobs', () => {
  const { mixed } = require('../docs/examples.js');
  const r = compare(mixed.base, mixed.current);
  assert.equal(r.counts.new, 1);
  assert.equal(r.counts.changed, 1);
  assert.equal(r.counts.repeated, 2);
  assert.equal(r.counts.recovered, 1);
  assert.equal(r.counts.incomplete, 1);
  assert.equal(audit(r, 'Run tests').skipped, 1);
});
test('packaging example has thirteen failed matrix jobs but no failed tests', () => {
  const { packaging } = require('../docs/examples.js');
  const r = compare(packaging.base, packaging.current);
  assert.equal(r.counts.repeated, 13);
  assert.equal(r.groups[0].step, 'Create tarball');
  assert.equal(audit(r,'Run tests').success, 14);
  assert.equal(audit(r,'Run tests').missing, 3);
  assert.equal(audit(r,'Run tests').failure, 0);
});
test('the browser uses local assets and disallows application network requests', () => {
  const doc = source('index.html');
  assert.match(doc, /connect-src 'none'/);
  assert.doesNotMatch(doc, /(?:src|href)="(?:https?:)?\/\/[^"]+"[^>]*rel="stylesheet"/);
  assert.doesNotMatch(doc, /<script[^>]*src="https?:/);
  assert.doesNotMatch(source('app.js'), /\b(fetch|XMLHttpRequest|WebSocket|localStorage|indexedDB|sendBeacon)\b/);
  for (const f of ['checkrift.js','examples.js','app.js','app.css']) {
    assert.ok(doc.includes('="' + f + '"'));
    assert.ok(source(f).length);
  }
});

test('the demo has canonical share metadata and a self-contained tab icon', () => {
  const doc = source('index.html');
  assert.match(doc, /<meta property="og:url" content="https:\/\/aerocrafter.github.io\/Checkrift\/">/);
  assert.match(doc, /<meta property="og:image" content="https:\/\/aerocrafter.github.io\/Checkrift\/preview.png">/);
  assert.match(doc, /<meta name="twitter:card" content="summary_large_image">/);
  const image = fs.readFileSync(path.resolve(__dirname, '../docs/preview.png'));
  assert.equal(image.toString('ascii', 1, 4), 'PNG');
  for (const [n, dim] of ['width','height'].entries()) {
    const actual = image.readUInt32BE(16 + 4 * n);
    assert.equal(actual, n === 0 ? 1200 : 630);
    assert.ok(doc.includes('<meta property="og:image:' + dim + '" content="' + actual + '">'));
  }
  assert.match(doc, /<link rel="icon" href="data:image\/svg\+xml,/);
});
