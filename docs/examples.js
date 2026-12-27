/* Synthetic, deterministic examples. No live GitHub requests. */
(function (root) {
  'use strict';
  function job(name, id, seconds, failAt, skip = false, extra = false) {
    const phases = ['Checkout', 'Build', 'Run tests', 'Create tarball', 'Publish artifact'];
    if (extra) phases.splice(2, 0, 'Lint sources');
    const firstBad = phases.indexOf(failAt);
    const start = Date.UTC(2026, 0, 10, 12, 0, 0);
    const timestamp = offset => new Date(start + offset * 1000).toISOString();
    const lengths = [];
    for (let i = 0; i < phases.length; i++) {
      lengths.push(skip || (firstBad >= 0 && i > firstBad) ? 0 : (i === 0 ? 3 : i === 1 ? 45 : i === 2 ? 31 : 8));
    }
    const total = lengths.reduce((x,y) => x+y, 0);
    let prior = 0;
    const steps = phases.map((name,i) => {
      const from = prior;
      prior += lengths[i];
      return {
        name, number: i+1,
        conclusion: !lengths[i] ? 'skipped' : firstBad === i ? 'failure' : 'success',
        startedAt: total ? timestamp(Math.round(seconds * from / total)) : null,
        completedAt: total ? timestamp(Math.round(seconds * prior / total)) : null
      };
    });
    return {
      name, databaseId: id, startedAt: skip ? null : timestamp(0), completedAt: skip ? null : timestamp(seconds),
      conclusion: skip ? 'skipped' : failAt ? 'failure' : 'success', steps: skip ? [] : steps
    };
  }
  const run = (number, jobs) => ({ number, workflowName: 'Release checks', jobs });
  const mixed = {
    base: run(418, [
      job('Linux · x64', 1, 90), job('Linux · arm64', 2, 92, 'Create tarball'),
      job('macOS · arm64', 3, 131, 'Build'), job('Windows · x64', 4, 135, 'Run tests'),
      job('Linux · musl', 5, 89), job('macOS · x64', 6, 144),
      job('Windows · arm64', 7, 25, 'Build'), job('Linux · x86', 8, 88)
    ]),
    current: run(419, [
      job('Linux · x64', 11, 104, 'Run tests'), job('Linux · arm64', 12, 97, 'Create tarball'),
      job('macOS · arm64', 13, 152, 'Create tarball'), job('Windows · x64', 14, 146),
      job('Linux · musl', 15, 91), job('macOS · x64', 16, 151),
      job('Windows · arm64', 17, 21, 'Build'), job('Linux · x86', 18, 0, null, true)
    ])
  };
  const targets = ['Linux x64', 'Linux arm64', 'macOS arm64', 'Windows x64', 'Linux musl',
    'Windows arm64', 'macOS x64', 'Linux armv7', 'Windows x86', 'Linux x86',
    'Linux armv7 musl', 'Linux x86 musl', 'Linux arm64 musl'];
  function packagingRun(number) {
    const jobs = targets.map((name, i) => job(name, number * 100 + i,
      76 + (i * 17 + number) % 80, 'Create tarball'));
    jobs.push(job('Minimum version', 71, 57));
    jobs.push({ name:'Metadata', conclusion:'success', steps:[{ name:'Read crate', conclusion:'success' }] });
    jobs.push({ name:'Formatting', conclusion:'success', steps:[{ name:'Format', conclusion:'success' }] });
    jobs.push({ name:'Deploy', conclusion:'skipped', steps:[] });
    return run(number, jobs);
  }
  const samples = { mixed, packaging: { base: packagingRun(812), current: packagingRun(813) } };
  if (typeof module === 'object' && module.exports) module.exports = samples;
  else root.RunExamples = samples;
})(globalThis);
