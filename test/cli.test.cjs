'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'checkrift-cli-'));
const report = step => JSON.stringify({ jobs: [
  { name: 'mac', conclusion: 'failure', steps: [{ name: step, conclusion: 'failure' }] }
] });
const baseline = path.join(dir, 'before.json');
fs.writeFileSync(baseline, '\uFEFF' + report('Build'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

function run(args, input) {
  return spawnSync(process.execPath, [path.resolve(__dirname,'../cli.cjs'), ...args],
    { input: input || '', cwd: dir, encoding: 'utf8' });
}

test('default CLI summary and step audit', () => {
  const r = run([baseline, '-', '--step', 'Build'], report('Build'));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /1 repeated/);
  assert.match(r.stdout, /Build/);
});
test('JSON export includes a classification for each job', () => {
  const r = run(['--json', baseline, '-'], report('Lint'));
  assert.equal(r.status, 0, r.stderr);
  const result = JSON.parse(r.stdout);
  assert.equal(result.rows[0].change, 'changed');
});
test('one file is a snapshot and Markdown is printable', () => {
  const r = run([baseline, '--markdown']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /1 of 1 jobs failed/);
  assert.match(r.stdout, /Build/);
});
test('invalid files and unsupported shapes fail without quoting their contents', () => {
  for (const input of ['@@private: malformed', '{"jobs":0}', '{}']) {
    const r = run([baseline, '-'], input);
    assert.equal(r.status, 2);
    assert.doesNotMatch(r.stderr, /private|stack|cli\.cjs:/i);
  }
});
test('usage handles help, mutually exclusive modes and invalid repo arguments', () => {
  assert.match(run(['--help']).stdout, /--repo/);
  for (const a of [[], ['-', '-'], ['--step'], ['--json','--markdown',baseline],
    ['--repo','demo/name','-9','1'], ['--repo','not a repo','2','3']]) {
    assert.equal(run(a).status, 2);
  }
});
test('displayed names cannot inject terminal control sequences', () => {
  const r = run(['-'], report('Build\u001b[31m'));
  assert.equal(r.status, 0);
  assert.ok(!r.stdout.includes('\u001b'));
});

test('demo audits a complete matrix without files or a GitHub account', () => {
  const result = run(['--demo', '--step', 'Run tests', '--json']);
  assert.equal(result.status, 0, result.stderr);
  const out = JSON.parse(result.stdout);
  assert.equal(out.counts.repeated, 13);
  assert.equal(out.step.counts.success, 14);
  assert.equal(out.step.counts.missing, 3);
  assert.equal(run(['--demo', baseline]).status, 2);
  assert.equal(run(['--demo', '--repo', 'o/r']).status, 2);
});

test('step JSON points at current rows by outcome and identical attempts are unverified', () => {
  const content = JSON.stringify({ ...JSON.parse(report('Build')), databaseId: 77, attempt: 3 });
  const current = path.join(dir, 'current.json');
  fs.writeFileSync(current, content);
  const result = run([current, '-', '--step', 'Build', '--json'], content);
  assert.equal(result.status, 0, result.stderr);
  const { rows, step } = JSON.parse(result.stdout);
  assert.deepEqual(step.indices.failure, [0]);
  assert.equal(rows[0].change, 'unverified');
  assert.doesNotMatch(run([current, '-'], content).stdout, /repeated/);
});
