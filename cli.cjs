#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const { compare, audit, auditRows, markdown, clean } = require('./docs/checkrift.js');

const help = [
  'Checkrift · compare GitHub Actions runs',
  '',
  '  node cli.cjs [BASE.json] CURRENT.json [--step NAME] [--markdown | --json]',
  '  node cli.cjs --repo OWNER/REPO [BASE_ID] CURRENT_ID [same options]',
  '  node cli.cjs --demo [same options]   (offline packaging example)',
  '',
  'Use - to read one export from standard input. With --repo, only numeric run IDs',
  'are accepted and your existing gh CLI reads job metadata. No logs are fetched.',
  'Exit 0: report ready (even when jobs failed). Exit 2: input or retrieval error.'
].join('\n');

function options(argv) {
  const opts = { files: [], mode: null, repo: null, step: null, demo: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--step' || arg === '--repo') {
      const key = arg.slice(2);
      const value = argv[++i];
      if (!value || value.startsWith('--') || opts[key]) throw new Error('Expected one value for ' + arg);
      opts[key] = value;
    } else if (arg === '--demo') {
      opts.demo = true;
    } else if (arg === '--json' || arg === '--markdown') {
      if (opts.mode) throw new Error('Select one output format.');
      opts.mode = arg.slice(2);
    } else if (arg.startsWith('-') && arg !== '-') {
      throw new Error('Unknown flag. Use --help for usage.');
    } else {
      opts.files.push(arg);
    }
  }
  if (opts.demo) {
    if (opts.files.length || opts.repo) throw new Error('Use --demo without files or --repo.');
    return opts;
  }
  if (!opts.files.length || opts.files.length > 2 || opts.files.every(f => f === '-') && opts.files.length > 1) {
    throw new Error(help);
  }
  if (opts.repo && (!/^[a-zA-Z0-9-]+\/[a-zA-Z0-9][\w.-]*$/.test(opts.repo) ||
    opts.files.some(id => !/^[1-9]\d*$/.test(id)))) {
    throw new Error('Use --repo OWNER/REPO with numeric workflow run IDs.');
  }
  return opts;
}

function input(value, repo) {
  const limit = 32 * 1024 * 1024;
  let source;
  if (repo) {
    const fields = 'databaseId,number,attempt,workflowName,workflowDatabaseId,headSha,headBranch,url,jobs';
    const p = spawnSync('gh', ['run','view',value,'--repo',repo,'--json',fields], {
      encoding: 'utf8', maxBuffer: limit, timeout: 90000,
      env: { ...process.env, GH_PROMPT_DISABLED: '1' }
    });
    if (p.error || p.status !== 0) {
      throw new Error('Could not read run ' + value + '. Check gh, your repository access and the run ID.');
    }
    source = p.stdout;
  } else {
    if (value !== '-') {
      let stat;
      try { stat = fs.statSync(value); } catch { throw new Error('Cannot find the input file.'); }
      if (!stat.isFile() || stat.size > limit) throw new Error('Expected a JSON file of at most 32 MiB.');
    }
    try { source = fs.readFileSync(value === '-' ? 0 : value, 'utf8'); }
    catch { throw new Error('Could not read the input file.'); }
  }
  if (Buffer.byteLength(source) > limit) throw new Error('Export exceeds 32 MiB.');
  try { return JSON.parse(source.replace(/^\uFEFF/, '')); }
  catch { throw new Error('Invalid JSON. Export metadata with gh run view <id> --json jobs.'); }
}

function text(r, step) {
  const c = r.counts;
  const lines = ['Checkrift  ' + r.failed + '/' + r.after.jobs.length + ' jobs failed'];
  if (r.before && !r.sameRun) {
    lines.push(c.new + ' new · ' + c.changed + ' changed · ' + c.repeated + ' repeated · ' + c.recovered + ' recovered');
  }
  if (r.sameRun) lines.push('Warning: same run and attempt.');
  for (const g of r.groups) lines.push('  ' + g.indices.length + ' × ' + clean(g.step || 'No failing step recorded'));
  if (step) {
    lines.push('Step ' + clean(step) + ': ' + Object.entries(audit(r,step))
      .filter(([,v]) => v).map(([k,v]) => v + ' ' + k).join(', '));
  }
  for (const row of r.rows) {
    if (row.change === 'passed' && !row.runnerChanged) continue;
    const state = j => j?.state ?? '—';
    lines.push('  ' + row.change.padEnd(14) + ' ' + clean(row.name) + '  ' +
      (r.before ? state(row.before) + ' → ' : '') + state(row.after) +
      (row.runnerChanged ? '  [runner changed]' : ''));
  }
  lines.push('Matching step names do not establish a common cause.');
  return lines.join('\n') + '\n';
}

try {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(help);
  } else {
    const opts = options(args);
    let r;
    if (opts.demo) {
      const { packaging } = require('./docs/examples.js');
      r = compare(packaging.base, packaging.current);
    } else {
      const sources = opts.files.map(v => input(v, opts.repo));
      r = compare(sources.length === 2 ? sources[0] : null, sources.at(-1));
    }
    if (opts.mode === 'json') {
      if (opts.step) r.step = { name: opts.step, counts: audit(r,opts.step), indices: auditRows(r,opts.step) };
      process.stdout.write(JSON.stringify(r,null,2) + '\n');
    } else {
      process.stdout.write(opts.mode === 'markdown' ? markdown(r,opts.step) : text(r,opts.step));
    }
  }
} catch (e) {
  console.error('Checkrift: ' + clean(e.message).replace('Checkrift ·', '\nCheckrift ·'));
  process.exitCode = 2;
}
