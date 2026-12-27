/* MIT © AeroCrafter. The CLI and browser share this dependency-free comparison engine. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Checkrift = api;
})(globalThis, function () {
  'use strict';

  const failed = state => state === 'failure' || state === 'timed_out';
  const arrayOf = xs => Array.isArray(xs);
  const byName = xs => {
    const result = new Map();
    for (const x of xs) {
      if (!result.has(x.name)) result.set(x.name, []);
      result.get(x.name).push(x);
    }
    return result;
  };
  const idOf = x => {
    if (x == null) return null;
    if (typeof x !== 'number' && typeof x !== 'string') throw new Error('Expected a numeric GitHub ID.');
    if (typeof x === 'number' && !Number.isSafeInteger(x)) throw new Error('Unsafe numeric ID.');
    if (!/^\d+$/.test(String(x))) throw new Error('Expected a numeric GitHub ID.');
    return String(x);
  };

  function parseURL(value) {
    if (typeof value !== 'string') return null;
    const match = value.match(/^https:\/\/github\.com\/([a-z0-9-]+\/[a-z0-9][a-z0-9._-]*)\/actions\/runs\/(\d+)(?:\/(?:attempts|job)\/\d+)?\/?$/i);
    return match ? { repo: match[1], run: match[2], url: match[0] } : null;
  }

  function nameOf(obj, kind) {
    if (typeof obj?.name !== 'string' || !obj.name.trim()) {
      throw new Error('A ' + kind + ' is missing its name.');
    }
    if (obj.name.length > 2048) throw new Error(kind + ' name is too long.');
    return obj.name;
  }

  const conclusions = new Set(['success', 'failure', 'timed_out', 'neutral', 'skipped',
    'cancelled', 'action_required', 'stale']);
  function stateOf(obj) {
    if (obj.conclusion) {
      if (typeof obj.conclusion !== 'string') throw new Error('Invalid conclusion.');
      const value = obj.conclusion.toLowerCase();
      return conclusions.has(value) ? value : 'unknown';
    }
    return ['queued', 'waiting', 'pending', 'requested', 'in_progress'].includes(obj.status)
      ? 'pending' : 'unknown';
  }

  function elapsed(obj) {
    const start = Date.parse(obj.startedAt ?? obj.started_at);
    const end = Date.parse(obj.completedAt ?? obj.completed_at);
    // gh can emit the Go zero date for a job or step that never started.
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end) return null;
    return (end - start) / 1000;
  }

  function parseRun(data) {
    const pages = arrayOf(data) ? data : [data];
    if (!pages.length || pages.some(p => !arrayOf(p?.jobs))) {
      throw new Error('Expected an object with a jobs array. Export a run with gh run view --json jobs.');
    }
    const first = pages[0];
    const raw = pages.flatMap(p => p.jobs);
    if (pages.some(p => p.total_count != null && p.total_count !== raw.length)) {
      throw new Error('Incomplete job list. Include every page from the same run using --paginate --slurp.');
    }
    if (!raw.length) throw new Error('This run has no jobs to inspect.');
    if (raw.length > 10000) throw new Error('Limit exceeded: at most 10,000 jobs per run.');
    const ids = new Set();
    const runs = new Set();
    const repos = new Set();
    const attempts = new Set();
    const runURL = parseURL(first.url ?? first.html_url);
    function track(info, id, attempt) {
      if (info) {
        repos.add(info.repo.toLowerCase());
        runs.add(info.run);
      }
      if (id != null) runs.add(idOf(id));
      if (attempt != null) attempts.add(idOf(attempt));
    }
    for (const page of pages) {
      track(parseURL(page.url ?? page.html_url), page.databaseId, page.attempt);
    }
    let stepCount = 0;
    const jobs = raw.map(j => {
      const name = nameOf(j, 'job');
      const id = idOf(j.databaseId ?? j.id);
      if (id && ids.has(id)) throw new Error('Repeated job ID. Check for duplicate pages.');
      if (id) ids.add(id);
      const link = parseURL(j.html_url ?? j.url);
      track(link, j.run_id, j.run_attempt);
      if (j.steps != null && !arrayOf(j.steps)) throw new Error('Invalid steps for a job.');
      stepCount += j.steps?.length || 0;
      if (stepCount > 100000) throw new Error('Limit exceeded: at most 100,000 steps per run.');
      const steps = (j.steps ?? []).map(s => ({
        name: nameOf(s, 'step'), state: stateOf(s), seconds: elapsed(s)
      }));
      const labels = arrayOf(j.labels) ? j.labels.filter(x => typeof x === 'string').sort() : [];
      return { name, id, url: link?.url ?? null, state: stateOf(j), seconds: elapsed(j), labels, steps };
    });

    if (runs.size > 1 || repos.size > 1 || attempts.size > 1) {
      throw new Error('This export mixes runs, repositories or attempts. Supply one run per input.');
    }
    const string = v => typeof v === 'string' ? v : null;
    return {
      repo: runURL?.repo ?? [...repos][0] ?? null, id: [...runs][0] ?? null, url: runURL?.url ?? null,
      attempt: [...attempts][0] ?? null, number: idOf(first.number),
      workflow: string(first.workflowName ?? first.name), workflowId: idOf(first.workflowDatabaseId),
      branch: string(first.headBranch ?? first.head_branch), sha: string(first.headSha ?? first.head_sha),
      jobs
    };
  }

  function failureNames(job) {
    const names = job.steps.filter(s => failed(s.state)).map(s => s.name);
    if (!names.length) return null;
    const distinct = byName(job.steps);
    return names.every(n => distinct.get(n).length === 1) ? names : null;
  }

  function classify(before, after, hasBase, ambiguous, runnerChanged) {
    if (!after) return 'removed';
    if (ambiguous) return 'ambiguous';
    if (failed(after.state)) {
      if (!before) return hasBase ? 'added-failure' : 'unverified';
      if (runnerChanged) return 'unverified';
      if (before.state === 'success') return 'new';
      if (!failed(before.state)) return 'unverified';
      const a = failureNames(before);
      const b = failureNames(after);
      if (!a || !b) return 'unverified';
      return before.state === after.state && JSON.stringify(a) === JSON.stringify(b)
        ? 'repeated' : 'changed';
    }
    if (after.state === 'pending') return 'pending';
    if (after.state !== 'success') return 'incomplete';
    if (!before) return hasBase ? 'added' : 'passed';
    return failed(before.state) && !runnerChanged ? 'recovered' : 'passed';
  }

  function compare(base, target) {
    const before = base == null ? null : parseRun(base);
    const after = parseRun(target);
    if (before?.repo && after.repo && before.repo.toLowerCase() !== after.repo.toLowerCase()) {
      throw new Error('These runs are from different repositories.');
    }
    if (before?.workflowId && after.workflowId && before.workflowId !== after.workflowId) {
      throw new Error('These runs use different workflows.');
    }
    const old = byName(before?.jobs ?? []);
    const current = byName(after.jobs);
    const rows = [];
    const counts = Object.fromEntries(['new','repeated','changed','recovered','added','removed',
      'incomplete','pending','added-failure','unverified','ambiguous','passed'].map(k => [k,0]));
    const grouped = new Map();
    const sameRun = !!before?.id && before.id === after.id && before.attempt === after.attempt;
    let failures = 0;
    function append(a, b, ambiguous) {
      const runnerChanged = Boolean(a?.labels.length && b?.labels.length &&
        JSON.stringify(a.labels) !== JSON.stringify(b.labels));
      const change = sameRun && !ambiguous ? 'unverified' : classify(a,b,!!before,ambiguous,runnerChanged);
      counts[change]++;
      const index = rows.length;
      rows.push({ name: (b ?? a).name, before: a, after: b, change, runnerChanged });
      if (!b || !failed(b.state)) return;
      failures++;
      const key = b.steps.find(s => failed(s.state))?.name ?? null;
      if (!grouped.has(key)) grouped.set(key, { step: key, indices: [] });
      grouped.get(key).indices.push(index);
    }
    for (const job of after.jobs) {
      const matches = old.get(job.name) ?? [];
      const ambiguous = matches.length > 1 || current.get(job.name).length > 1;
      append(ambiguous ? null : (matches[0] ?? null), job, ambiguous);
    }
    for (const job of before?.jobs ?? []) {
      if (!current.has(job.name)) append(job, null, false);
    }
    const groups = [...grouped.values()].sort((a,b) => b.indices.length - a.indices.length);
    return { before, after, counts, rows, groups, failed: failures, sameRun };
  }

  function stepState(job, name) {
    const steps = job.steps.filter(x => x.name === name);
    if (!steps.length) return 'missing';
    if (steps.length > 1) return 'ambiguous';
    return steps[0].state;
  }

  function auditRows(report, name) {
    const buckets = { success:[], failure:[], skipped:[], cancelled:[], pending:[],
      missing:[], ambiguous:[], other:[] };
    report.rows.forEach((row, i) => {
      if (!row.after) return;
      const state = stepState(row.after, name);
      const category = failed(state) ? 'failure' : state;
      buckets[Object.hasOwn(buckets, category) ? category : 'other'].push(i);
    });
    return buckets;
  }

  function audit(report, name) {
    return Object.fromEntries(Object.entries(auditRows(report, name)).map(([k, indices]) => [k, indices.length]));
  }

  function clean(value) {
    return String(value).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ');
  }
  function quote(value) {
    return '\x60' + clean(value).replace(/@/g,'＠').replace(/\x60/g,'ʼ')
      .replace(/</g,'‹').replace(/>/g,'›').replace(/\|/g,'¦') + '\x60';
  }
  function markdown(r, focus) {
    const runName = x => {
      const name = (x.number ? '#' + x.number : (x.id ? 'Run ' + x.id : 'Run')) +
        (x.attempt ? ' · attempt ' + x.attempt : '');
      return x.url ? '[' + name + '](' + x.url + ')' : name;
    };
    const c = r.counts;
    const lines = ['## CI comparison', '',
      (r.before ? runName(r.before) + ' → ' : '') + runName(r.after) +
      ' · ' + r.failed + ' of ' + r.after.jobs.length + ' jobs failed.', ''];
    if (r.sameRun) lines.push('Both inputs refer to the same run and attempt.', '');
    if (r.before && !r.sameRun) lines.push(c.new + ' newly failing, ' + c.changed + ' changed failure steps, ' +
      c.repeated + ' repeated failure patterns, ' + c.recovered + ' recovered.', '');
    if (c.ambiguous) lines.push(c.ambiguous + ' jobs have ambiguous names and were not paired.', '');
    if (r.groups.length) {
      lines.push('### First failing step', '');
      for (const g of r.groups) {
        const example = r.rows[g.indices[0]].after;
        lines.push('- ' + (g.step ? quote(g.step) : 'No step recorded') +
          ' × ' + g.indices.length + (example.url ? ' · [Example job](' + example.url + ')' : ''));
      }
      lines.push('');
    }
    if (focus) {
      const items = Object.entries(auditRows(r,focus)).filter(([,ids]) => ids.length);
      lines.push('Step ' + quote(focus) + ': ' + items.map(([k,ids]) => ids.length + ' ' + k).join(', ') + '.', '');
      for (const [category,ids] of items) {
        if (category === 'success') continue;
        const names = ids.slice(0, 8).map(i => quote(r.rows[i].name));
        if (ids.length > 8) names.push('and ' + (ids.length - 8) + ' more');
        lines.push('- ' + category + ' · ' + names.join(', '));
      }
      if (lines.at(-1)) lines.push('');
    }
    const changes = r.rows.filter(x => x.change !== 'passed' || x.runnerChanged);
    if (changes.length) {
      lines.push('### Job evidence', '');
      for (const x of changes) {
        const names = job => job?.steps.filter(s => failed(s.state)).map(s => s.name) || [];
        const state = job => job ? quote([job.state,...names(job)].join(' / ')) : '—';
        lines.push('- ' + quote(x.name) + ' (' + x.change + '): ' +
          (r.before ? state(x.before) + ' → ' : '') + state(x.after) +
          (x.runnerChanged ? ' · runner labels changed' : ''));
      }
      lines.push('');
    }
    lines.push('Compared job and step metadata only. Matching step names do not establish a common cause.');
    return lines.join('\n') + '\n';
  }
  return { parseRun, compare, auditRows, audit, stepState, markdown, failed, clean };
});
