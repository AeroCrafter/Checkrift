'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compare, parseRun, audit, markdown } = require('../docs/checkrift.js');

const step = (name, conclusion = 'success') => ({ name, status: 'completed', conclusion });
const job = (name, conclusion = 'success', ...steps) => ({ name, conclusion, status: 'completed', steps });
const run = (...jobs) => ({ jobs });
const fail = (name, at = 'Publish') => job(name, 'failure', step('Test'), step(at, 'failure'));
const one = (a, b) => compare(run(a), run(b)).rows[0];

test('aligns exact job names across changes in ordering and IDs', () => {
  const a = { ...job('Linux'), databaseId: 93 };
  const b = { ...fail('Linux'), databaseId: 250 };
  const r = compare(run(job('Mac'), a), run(b, job('Mac')));
  assert.deepEqual(r.rows.map(x => x.change), ['new', 'passed']);
  assert.equal(r.rows[0].before.id, '93');
  assert.equal(r.rows[0].after.id, '250');
});

test('same failing step, different failing step and recovery are distinct', () => {
  assert.equal(one(fail('a'), fail('a')).change, 'repeated');
  assert.equal(one(fail('a'), fail('a', 'Lint')).change, 'changed');
  assert.equal(one(fail('a'), job('a')).change, 'recovered');
});

test('missing step evidence never makes two failures a match', () => {
  assert.equal(one(job('a', 'failure'), job('a', 'failure')).change, 'unverified');
  assert.equal(one(fail('a'), job('a', 'timed_out')).change, 'unverified');
  assert.equal(one(job('a', 'skipped'), fail('a')).change, 'unverified');
});

test('matrix failures are grouped and the operator can audit the test step', () => {
  const names = ['linux', 'macos', 'windows'];
  const r = compare(run(...names.map(x => fail(x))), run(...names.map(x => fail(x))));
  assert.equal(r.groups.length, 1);
  assert.deepEqual(r.groups[0], { step: 'Publish', indices: [0, 1, 2] });
  assert.equal(r.counts.repeated, 3);
  assert.equal(r.failed, 3);
  assert.equal(audit(r, 'Test').success, 3);
  assert.equal(audit(r, 'Publish').failure, 3);
  assert.match(markdown(r), /Publish/);
  assert.doesNotMatch(markdown(r), /same (root cause|error)/i);
});

test('a missing step is not evidence that a test was skipped', () => {
  const r = compare(null, run(
    job('a', 'failure', step('Tests', 'skipped')), job('b'),
    job('c', 'success', step('Tests'), step('Tests')), job('d', 'success', step('Tests'))
  ));
  const a = audit(r, 'Tests');
  assert.equal(a.missing, 1);
  assert.equal(a.skipped, 1);
  assert.equal(a.ambiguous, 1);
  assert.equal(a.success, 1);
  assert.equal(r.counts.new, 0);
});

test('skipped, cancelled and in-progress jobs do not masquerade as recoveries', () => {
  for (const state of ['cancelled', 'skipped', 'action_required', 'neutral', 'stale']) {
    assert.equal(one(fail('mac'), job('mac', state)).change, 'incomplete');
  }
  assert.equal(one(fail('mac'), { name: 'mac', status: 'queued', conclusion: null }).change, 'pending');
});

test('added jobs and removed matrix lanes stay visible', () => {
  const r = compare(run(job('a')), run(job('A'), fail('b')));
  assert.deepEqual(r.rows.map(v => v.change), ['added', 'added-failure', 'removed']);
  assert.equal(r.failed, 1);
});

test('preserves duplicate job names without making arbitrary pairs', () => {
  const r = compare(run(fail('test'), job('test')), run(fail('test'), job('test')));
  assert.equal(r.counts.ambiguous, 2);
  assert.equal(r.rows.filter(x => x.after).length, 2);
  assert.equal(r.rows[0].before, null);
  assert.equal(r.failed, 1);
  assert.match(markdown(r), /ambiguous/i);
});

test('duplicate failing step names are not a strong match', () => {
  const row = job('j', 'failure', step('Build'), step('Build', 'failure'));
  assert.equal(one(row, row).change, 'unverified');
});

test('a changed runner label is a warning even for the same job', () => {
  const row = one({ ...fail('mac'), labels: ['macos-14'] }, { ...fail('mac'), labels: ['macos-15'] });
  assert.equal(row.runnerChanged, true);
  assert.equal(row.change, 'unverified');
  assert.equal(one({ ...fail('mac'), labels: ['arm64', 'self-hosted'] },
                   { ...fail('mac'), labels: ['self-hosted', 'arm64'] }).change, 'repeated');
});

test('rejects partial lists, invalid payloads, and mixtures of different runs', () => {
  assert.throws(() => parseRun({ total_count: 2, jobs: [job('a')] }), /page|incomplete/i);
  assert.throws(() => parseRun({ jobs: 'missing' }), /jobs/i);
  assert.throws(() => parseRun({ jobs: [{ status: 'completed' }] }), /name/i);
  assert.throws(() => parseRun({ jobs: [job('x'), { ...job('y'), steps: 'hello' }] }), /steps/i);
  assert.throws(() => parseRun(run({ ...job('a'), run_id: 7 }, { ...job('b'), run_id: 8 })), /run/i);
});

test('flatten paginated REST results without losing structure or unsafe links', () => {
  const good = 'https://github.com/org/repo/actions/runs/7/job/8';
  const r = parseRun([{ total_count: 2, jobs: [{ ...job('a'), id: 8, html_url: good, run_id: 7 }] },
    { total_count: 2, jobs: [{ ...job('b'), id: 9, run_id: 7, html_url: 'javascript:alert(1)' }] }]);
  assert.equal(r.jobs[0].url, good);
  assert.equal(r.jobs[1].url, null);
  assert.equal(r.jobs.length, 2);
  assert.equal(r.repo, 'org/repo');
});

test('declines mismatched workflow identity when metadata exists', () => {
  assert.throws(() => compare({ ...run(job('a')), workflowDatabaseId: 1 },
    { ...run(job('a')), workflowDatabaseId: 2 }), /workflow/i);
  assert.throws(() => compare({ ...run(job('a')), url: 'https://github.com/o/r/actions/runs/9' },
    { ...run(job('a')), url: 'https://github.com/o/x/actions/runs/8' }), /repositor/i);
});

test('timestamps use UTC, unsupported and inverted intervals have no duration', () => {
  const j = { ...job('a'), startedAt: '2026-09-12T21:03:53Z', completedAt: '2026-09-12T21:04:00Z' };
  assert.equal(parseRun(run(j)).jobs[0].seconds, 7);
  assert.equal(parseRun(run({ ...j, startedAt: j.completedAt, completedAt: j.startedAt })).jobs[0].seconds, null);
  assert.equal(parseRun(run(job('a'))).jobs[0].seconds, null);
});

test('names cannot create HTML, links, mentions or Markdown tables in exported text', () => {
  const name = '@random | <b>click</b> `[](' + 'https://example.org)' + '\n# section';
  const out = markdown(compare(run(job(name)), run(fail(name, name))));
  assert.doesNotMatch(out, /<b>|@random|\n# section/);
  assert.match(out, /click/);
});

test('treats unknown conclusion strings as unknown, including terminal controls', () => {
  for (const state of ['new', 'missing', 'passed', 'success\x1b[2J', 'toString']) {
    const r = compare(null, run(job('j', state, step('Test', state))));
    assert.equal(r.after.jobs[0].state, 'unknown');
    assert.equal(audit(r, 'Test').other, 1);
  }
});

test('validates page-level metadata and requires scalar run IDs', () => {
  assert.throws(() => parseRun({ databaseId: [99], jobs: [job('a')] }), /ID/i);
  assert.throws(() => parseRun([{ databaseId: 42, jobs: [job('a')] },
    { databaseId: 43, jobs: [job('b')] }]), /mixes/i);
  assert.throws(() => parseRun([{ databaseId: 42, attempt: 1, jobs: [job('a')] },
    { databaseId: 42, attempt: 2, jobs: [job('b')] }]), /mixes/i);
});

test('distinguishes reruns when only the attempt changes', () => {
  const data = { databaseId: 42, attempt: 1, number: 3, jobs: [fail('mac')] };
  assert.equal(compare(data, data).sameRun, true);
  const diff = compare(data, { ...data, attempt: 2 });
  assert.equal(diff.sameRun, false);
  assert.match(markdown(diff), /#3 · attempt 1 → #3 · attempt 2/);
});

test('two exports of the same attempt cannot establish repetition or a recovery', () => {
  const a = {databaseId: 123, attempt: 2, jobs: [fail('a'), fail('b')]};
  const b = {...a, jobs: [fail('a'), job('b')]};
  const r = compare(a, b);
  assert.equal(r.failed, 1);
  assert.equal(r.counts.repeated, 0);
  assert.equal(r.counts.recovered, 0);
  assert.equal(r.rows[0].change, 'unverified');
  assert.doesNotMatch(markdown(r), /repeated failure patterns/);
  assert.equal(compare(a, {...b, attempt: 3}).counts.repeated, 1);
});

test('an audit lists the exact current rows and handles ambiguous and timed-out steps', () => {
  const { auditRows } = require('../docs/checkrift.js');
  const r = compare(run(job('removed')), run(
    job('one', 'success', step('Test')), job('two'), job('two', 'skipped'),
    job('three', 'failure', step('Test', 'timed_out')), job('four', 'success', step('Test'), step('Test')),
    job('five', 'success', step('test')), job('six', 'failure', step('Test', 'skipped'))
  ));
  const rows = auditRows(r, 'Test');
  assert.deepEqual(rows.missing, [1, 2, 5]);
  assert.deepEqual(rows.ambiguous, [4]);
  assert.deepEqual(rows.failure, [3]);
  assert.deepEqual(rows.skipped, [6]);
  assert.deepEqual(rows.success, [0]);
  assert.deepEqual(Object.values(rows).flat().sort(), [0,1,2,3,4,5,6]);
  for (const [state, indices] of Object.entries(rows)) {
    assert.equal(indices.length, audit(r,'Test')[state]);
  }
});

test('Markdown identifies skipped and missing jobs without unbounded output or mentions', () => {
  const jobs = Array.from({length: 30}, (_, i) => job('@lane-' + i));
  const r = compare(null, run(...jobs, job('linux', 'success', step('Test', 'skipped'))));
  const out = markdown(r, 'Test');
  assert.match(out, /missing.*lane-0/);
  assert.match(out, /skipped.*linux/);
  assert.doesNotMatch(out, /@lane|lane-29/);
  assert.match(out, /more/);
});

test('zero dates from unstarted gh jobs do not report a fake duration', () => {
  const j = { ...job('setup', 'skipped'), startedAt: '0001-01-01T00:00:00Z', completedAt: '0001-01-01T00:00:00Z' };
  assert.equal(parseRun(run(j)).jobs[0].seconds, null);
});
