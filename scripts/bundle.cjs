'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const read = file => fs.readFileSync(path.resolve(__dirname, '../docs', file), 'utf8').replace(/\r\n/g, '\n');
const digest = (value, format) => createHash('sha256').update(value).digest(format);

function build() {
  let page = read('index.html');
  function replace(token, text) {
    if (page.split(token).length !== 2) throw new Error('Expected exactly one ' + token);
    page = page.replace(token, () => text);
  }
  const scripts = [];
  const styles = [];
  function embed(file, tag, token, hashes) {
    const body = read(file);
    if (body.toLowerCase().includes('</' + tag)) throw new Error('Cannot inline ' + file);
    hashes.push("'sha256-" + digest(body, 'base64') + "'");
    replace(token, '<' + tag + '>' + body + '</' + tag + '>');
  }
  embed('app.css', 'style', '<link rel="stylesheet" href="app.css">', styles);
  for (const file of ['checkrift.js', 'examples.js', 'app.js']) {
    embed(file, 'script', '<script src="' + file + '"></script>', scripts);
  }
  replace("script-src 'self';", 'script-src ' + scripts.join(' ') + ';');
  replace("style-src 'self';", 'style-src ' + styles.join(' ') + ';');
  return page;
}

if (require.main === module) {
  const html = build();
  const out = path.resolve(__dirname, '../dist');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'checkrift.html'), html);
  fs.writeFileSync(path.join(out, 'SHA256SUMS'), digest(html, 'hex') + '  checkrift.html\n');
  console.log('Wrote dist/checkrift.html and dist/SHA256SUMS');
}

module.exports = { build };
