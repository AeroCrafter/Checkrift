'use strict';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const button = (cls, label, fn) => {
  const n = el('button', cls, label);
  n.type = 'button';
  n.addEventListener('click', fn);
  return n;
};
const engine = window.Checkrift;
const { mixed, packaging } = window.RunExamples;
let zh = ['#zh', '#packaging-zh'].includes(location.hash);
const t = (en,cn) => zh ? cn : en;
const labels = {
  new: ['New failure','新增失败'], repeated: ['Repeated','重复失败'], changed: ['Changed','失败变化'],
  recovered: ['Recovered','已恢复'], incomplete: ['Incomplete','未完成'], pending: ['Pending','进行中'],
  passed: ['Passed','通过'], unverified: ['Unverified','待核对'], ambiguous: ['Ambiguous','重名'],
  added: ['Added','新增'], removed: ['Removed','已移除'], 'added-failure': ['Added · failed','新增且失败'],
  success: ['Passed','通过'], failure: ['Failed','失败'], cancelled: ['Cancelled','已取消'],
  timed_out: ['Timed out','超时'], skipped: ['Skipped','已跳过'], missing: ['Absent','缺少步骤'],
  neutral: ['Neutral','中性'], other: ['Other','其他'], unknown: ['Unknown','未知'],
  stale: ['Stale','已失效'], action_required: ['Action required','需批准']
};
const label = key => Object.hasOwn(labels,key) ? t(...labels[key]) : t('Unknown','未知');
const tone = key => {
  if (['new','added-failure','timed_out','failure'].includes(key)) return 'bad';
  if (['passed','success','recovered','added'].includes(key)) return 'good';
  if (['repeated','changed','ambiguous','unverified'].includes(key)) return 'watch';
  return 'muted';
};
const countText = (n,noun) => n + ' ' + noun + (n === 1 ? '' : 's');
const time = s => s == null ? '' : s >= 60
  ? Math.floor(s/60) + 'm ' + Math.floor(s%60) + 's' : Math.round(s * 10)/10 + 's';
const jobLink = (url,text) => {
  const link = el('a','',text + ' ↗');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noreferrer';
  return link;
};
let data = mixed;
let example = true;
let report;
let filter = 'all';
let focusGroup;
let page = 80;
let detailID;
const modeList = () => [
  ['all', t('All','全部')], ['failed',t('Failing','失败')], ['fixed',t('Recovered','已恢复')],
  ['gaps',t('Gaps','缺口')]
];

function load(next, isExample = false) {
  const result = engine.compare(next.base, next.current);
  data = next;
  report = result;
  example = isExample;
  filter = 'all';
  focusGroup = undefined;
  page = 80;
  detailID = undefined;
  $('search').value = '';
  render();
}

function runLabel(run, fallback) {
  const name = run.number ? '#' + run.number : run.id ? '#' + run.id : fallback;
  return name + (run.attempt ? t(' · attempt ', ' · 尝试 ') + run.attempt : '');
}
function render() {
  document.documentElement.lang = zh ? 'zh-CN' : 'en';
  document.querySelectorAll('[data-en]').forEach(n => { n.textContent = t(n.dataset.en,n.dataset.zh); });
  $('language').textContent = t('中文','English');
  $('language').lang = t('zh-CN','en');
  $('search').placeholder = t('Find job or step','搜索任务或步骤');
  $('swap').title = t('Swap runs','交换两次运行');
  $('swap').setAttribute('aria-label', $('swap').title);
  $('search').setAttribute('aria-label', $('search').placeholder);
  $('samples').setAttribute('aria-label', t('Example','示例'));
  $('close').setAttribute('aria-label', t('Close','关闭'));
  $('sampleMode').hidden = !example;
  $('reset').hidden = example;
  const { before, after, counts, failed } = report;
  $('workflow').textContent = [after.repo, after.workflow].filter(Boolean).join(' / ') || t('Workflow','工作流');
  $('swap').hidden = !before;
  $('runs').textContent = (before ? runLabel(before,t('Base','基准'))+' → ' : '') +
    runLabel(after,t('Current','当前'));
  const warnings = [];
  if (report.sameRun) warnings.push(t('Both inputs refer to the same run and attempt.', '两份输入来自同一次运行及尝试。'));
  if (counts.ambiguous) warnings.push(t('Duplicate job names were left unpaired.','有同名任务，没有强行配对。'));
  if (report.rows.some(x => x.runnerChanged)) warnings.push(t('Some runner labels differ. Check those jobs before comparing.', '部分运行器标签发生变化，请检查对应的任务。'));
  if (before && (before.workflow && after.workflow && before.workflow !== after.workflow)) {
    warnings.push(t('Workflow names differ.', '工作流名称不同。'));
  }
  if (before && !report.rows.some(r => r.before && r.after)) {
    warnings.push(t('No unique job names matched. Check the two inputs.', '未找到可唯一配对的任务，请检查输入。'));
  }
  $('warning').hidden = !warnings.length;
  $('warning').textContent = warnings.join(' ');
  let title;
  if (failed) {
    if (counts.repeated === failed) title = t(failed + ' failed. All repeated.', failed+' 个失败，全部重复出现。');
    else if (counts.new) title = t(failed + ' failed. ' + counts.new + ' new.',failed+' 个失败，新增 '+counts.new+' 个。');
    else title = t(countText(failed,'failed job') + '.', failed+' 个任务失败。');
  } else {
    title = counts.recovered ? t(counts.recovered+' recovered. No failures.',counts.recovered+' 个恢复，无失败。')
      : t('No failures reported.', '未报告失败。');
  }
  $('headline').textContent = title;
  const lead = report.sameRun
    ? t('Same attempt. Changes cannot be verified.','同一次运行，无法判断任务变化。')
    : before
    ? [t(counts.repeated+' repeated',counts.repeated+' 个重复'),t(counts.changed+' changed',counts.changed+' 个失败步骤变化'),
       t(counts.recovered+' recovered',counts.recovered+' 个恢复')].join('  ·  ')
    : t('Single run. Add a baseline to identify changes.', '当前仅查看一次运行。加入基准即可对比。');
  $('lead').textContent = lead;
  $('signal').replaceChildren();
  const jobs = report.rows.filter(r => r.after);
  for (const r of jobs.slice(0,40)) {
    const item = button('signal-box '+tone(r.after.state), '', () => {
      filter = 'all';
      focusGroup = undefined;
      $('search').value = r.name;
      detailID = r;
      page = 80;
      renderGroups();
      renderTable();
      $('rows').scrollIntoView({ block: 'nearest' });
    });
    item.title = r.name+' · '+label(r.after.state);
    item.setAttribute('aria-label',item.title);
    const icon = engine.failed(r.after.state) ? '×' : r.after.state === 'success' ? '✓' : '–';
    item.append(el('span','',icon));
    $('signal').append(item);
  }
  if (jobs.length > 40) $('signal').append(el('small','', '+' + (jobs.length - 40)));
  renderGroups();
  const selected = $('step').value;
  const names = new Set(after.jobs.flatMap(j => j.steps.map(s => s.name)));
  $('step').replaceChildren();
  for (const name of names) $('step').add(new Option(name,name));
  const preferred = Array.from(names).find(n => /^(run )?tests?$/i.test(n)) ||
    Array.from(names).find(n => /\btests?\b/i.test(n));
  $('step').value = names.has(selected) ? selected : preferred || Array.from(names)[0] || '';
  $('step').disabled = !names.size;
  renderAudit();
  renderTable();
}

function showGroup(group) {
  focusGroup = group;
  filter = group && !group.category ? 'failed' : 'all';
  $('search').value = '';
  page = 80;
  renderTable();
  if (window.innerWidth <= 830 && group) $('tableTitle').scrollIntoView({block:'start'});
}

function renderGroups() {
  const target = $('groups');
  target.replaceChildren();
  if (!report.groups.length) target.append(el('p','fine', t('No failed jobs.','没有失败任务。')));
  for (const g of report.groups) {
    const item = button('group','', () => showGroup(focusGroup === g ? undefined : g));
    item.append(el('span','',g.step ?? t('No step recorded','无步骤信息')),el('b','',String(g.indices.length)));
    item.setAttribute('aria-pressed',String(g === focusGroup));
    target.append(item);
  }
}
function renderAudit() {
  const target = $('stats');
  target.replaceChildren();
  const name = $('step').value;
  if (!name) {
    target.append(el('p','fine',t('No step data in this export.','文件中没有步骤信息。')));
    return;
  }
  const buckets = engine.auditRows(report,name);
  const grid = el('div','tiles');
  const summary = el('div','breakdown');
  for (const j of report.after.jobs.slice(0,120)) {
    const state = engine.stepState(j,name);
    const cell = el('span','tile '+tone(state));
    cell.title = j.name+' · '+label(state);
    grid.append(cell);
  }
  for (const [k,indices] of Object.entries(buckets)) {
    if (!indices.length) continue;
    const line = button('line','', () => {
      showGroup(focusGroup?.category === k ? undefined : { step:name, category:k, indices });
    });
    line.dataset.result = k;
    line.setAttribute('aria-controls', 'rows');
    line.setAttribute('aria-pressed', String(focusGroup?.category === k));
    line.append(el('span','status '+tone(k),label(k)),el('b','',String(indices.length)));
    summary.append(line);
  }
  target.append(grid,summary);
  if (report.after.jobs.length > 120) target.append(el('small','fine',t('Showing first 120 tiles. Counts include all jobs.','方格只显示前 120 项，计数包含全部。')));
  if (buckets.missing.length) target.append(el('p','fine',t('Absent means the export has no step by this name.', '缺少步骤表示导出中没有同名步骤。')));
}

function matches(row, name) {
  switch (name) {
    case 'failed': return !!row.after && engine.failed(row.after.state);
    case 'fixed': return row.change === 'recovered';
    case 'gaps': return !row.after || ['incomplete','pending','ambiguous','unverified'].includes(row.change);
    default: return true;
  }
}
function phase(job) {
  if (!job) return el('span','missing','—');
  const v = el('span','jobstate');
  v.append(el('span','status '+tone(job.state), label(job.state)));
  if (job.seconds != null) v.append(el('small','',time(job.seconds)));
  return v;
}
function details(row) {
  const box = el('div','inspection');
  if (row.runnerChanged) box.append(el('p','fine',t('Runner labels changed','运行器标签变化')));
  if (row.change === 'ambiguous') box.append(el('p','fine',t('A job name repeats. No baseline job was paired.', '有同名任务，未匹配基准。')));
  const pair = el('div','pair');
  for (const [caption,job] of [[t('Baseline','基准'), row.before],[t('Current','当前'), row.after]]) {
    if (!job) continue;
    const side = el('section','');
    const top = el('h3','',caption+' · '+label(job.state));
    if (job.url) top.append(jobLink(job.url,t('View job','查看任务')));
    side.append(top);
    if (job.labels.length) side.append(el('p','fine',job.labels.join(', ')));
    for (const s of job.steps) {
      const node = el('div','phase');
      const tag = el('span','status '+tone(s.state),s.name);
      node.append(tag,el('small','',label(s.state)+(s.seconds == null ? '' : ' · '+time(s.seconds))));
      side.append(node);
    }
    if (!job.steps.length) side.append(el('p','fine',t('No steps recorded.','未记录步骤。')));
    pair.append(side);
  }
  box.append(pair);
  return box;
}

function renderTable() {
  $('groups').querySelectorAll('button').forEach((b,i) => {
    b.setAttribute('aria-pressed', String(focusGroup === report.groups[i]));
  });
  $('stats').querySelectorAll('[data-result]').forEach(b => {
    b.setAttribute('aria-pressed', String(focusGroup?.category === b.dataset.result));
  });
  const q = $('search').value.trim().toLowerCase();
  const indices = focusGroup && new Set(focusGroup.indices);
  const hits = report.rows.filter((row,i) => {
    if (indices && !indices.has(i) || !matches(row,filter)) return false;
    return !q || row.name.toLowerCase().includes(q) || [row.before,row.after].some(job =>
      job?.steps.some(s => s.name.toLowerCase().includes(q)));
  });
  $('range').textContent = t(hits.length+' of '+report.rows.length, hits.length+' / '+report.rows.length);
  $('filters').replaceChildren();
  for (const [name,text] of modeList()) {
    const n = report.rows.filter(row => matches(row,name)).length;
    const item = button('filter',text+' '+n, () => {
      focusGroup = undefined;
      filter = name;
      page = 80;
      renderTable();
    });
    item.setAttribute('aria-pressed',String(name === filter));
    $('filters').append(item);
  }
  const tag = $('activeFilter');
  tag.hidden = !focusGroup;
  if (focusGroup) {
    const title = focusGroup.category
      ? focusGroup.step+' · '+label(focusGroup.category)
      : focusGroup.step || t('No step','无步骤');
    tag.replaceChildren(button('tag', title+' ×', () => showGroup(undefined)));
  }
  const rows = $('rows');
  rows.replaceChildren();
  if (!hits.length) rows.append(el('p','empty',t('No jobs match these filters.','没有符合条件的任务。')));
  for (const r of hits.slice(0,page)) {
    const row = el('details','job');
    const head = el('summary','grid');
    const name = el('div','jobname');
    name.append(el('b','',r.name));
    const f = r.after?.steps.find(s => engine.failed(s.state));
    if (f || r.runnerChanged) name.append(el('small','',r.runnerChanged ? t('Runner labels changed','运行器标签变化') : f.name));
    head.append(name,phase(r.before),phase(r.after),el('span','change '+tone(r.change),label(r.change)),el('span','arrow','›'));
    row.append(head);
    const current = detailID === r;
    if (current) {
      row.append(details(r));
      row.open = true;
    }
    row.addEventListener('toggle', () => {
      if (row.open && row.children.length === 1) row.append(details(r));
      if (!row.open && detailID === r) detailID = undefined;
    });
    rows.append(row);
  }
  detailID = undefined;
  $('more').hidden = hits.length <= page;
}

const fields = 'databaseId,number,attempt,workflowDatabaseId,workflowName,url,jobs';
function show(title, ...nodes) {
  $('panelTitle').textContent = title;
  $('content').replaceChildren(...nodes);
  if (!$('panel').open) $('panel').showModal();
}
function guide() {
  const how = el('details','guide');
  const command = 'gh run view BASE_ID --repo OWNER/REPO --json '+fields+' > base.json\n'+
    'gh run view CURRENT_ID --repo OWNER/REPO --json '+fields+' > current.json';
  how.append(el('summary','', t('Export from GitHub CLI','从 GitHub CLI 导出')),
    el('p','fine',t('Replace OWNER/REPO and both IDs with values from the workflow run URLs. Use a shell that writes UTF-8.', '将 OWNER/REPO、BASE_ID 和 CURRENT_ID 换成工作流链接中的值。请导出 UTF-8 文本。')),
    el('pre','',command),
    el('p','fine',t('You can also use the REST list-jobs response. For multiple pages pass every page as a JSON array.', '也可使用 REST 任务列表。分页结果请将全部页面合成一个 JSON 数组。')));
  return how;
}

function openRuns(help) {
  const fileForm = el('div','files');
  const info = el('p','fine',t('Choose or drop JSON files, or paste exports below. Your files stay in this tab. A single current run also works.',
    '选择、拖入或粘贴 JSON。数据留在本页，单独查看一次运行也可以。'));
  const error = el('p','error');
  error.setAttribute('role','alert');
  const inputs = [];
  const submit = button('primary',t('Inspect jobs','查看任务'), async () => {
    submit.disabled = true;
    try {
      const values = [];
      for (const box of inputs) {
        try {
          if (box.file && box.file.size > 32*1024*1024) throw new Error('size');
          const source = box.file ? await box.file.text() : box.text.value;
          if (!box.file && new Blob([source]).size > 32*1024*1024) throw new Error('size');
          values.push(!box.file && !source.trim() ? null : JSON.parse(source.replace(/^\uFEFF/,'')));
        } catch (e) {
          throw new Error(box.name + (e.message === 'size'
            ? t(': file exceeds 32 MiB.', '文件超过 32 MiB。') : t(': expected UTF-8 JSON.','需要 UTF-8 JSON。')));
        }
      }
      if (!values[1]) throw new Error(t('Add a current run to continue.','请先添加当前运行。'));
      if (!$('panel').open || !submit.isConnected) return;
      load({ base:values[0],current:values[1] });
      $('panel').close();
    } catch (e) {
      error.textContent = e.message;
    } finally {
      submit.disabled = false;
    }
  });
  for (const name of [t('Baseline (optional)','基准（可选）'),t('Current run','当前运行')]) {
    const group = el('section','field');
    const text = el('textarea','paste');
    text.setAttribute('aria-label',name);
    text.spellcheck = false;
    text.placeholder = t('Or paste JSON…', '或粘贴 JSON…');
    const box = {name,text,file:null};
    inputs.push(box);
    const input = el('input','file');
    input.type='file';
    input.accept='.json,application/json';
    input.hidden=true;
    const choose = button('drop', '', () => input.click());
    const clear = button('clear',t('Clear','清空'), () => {
      input.value = '';
      text.value = '';
      assign(null);
    });
    function assign(file) {
      box.file = file;
      choose.textContent = file?.name || t('Choose or drop file', '选择或拖入文件');
      if (file) text.value = '';
      text.disabled = !!file;
      clear.hidden = !file && !text.value;
      error.textContent = '';
    }
    assign(null);
    text.oninput = () => { clear.hidden = !text.value; };
    input.onchange = () => assign(input.files[0] ?? null);
    choose.ondragover = e => { e.preventDefault(); choose.classList.add('over'); };
    choose.ondragleave = () => choose.classList.remove('over');
    choose.ondrop = e => {
      e.preventDefault();
      choose.classList.remove('over');
      if (e.dataTransfer.files.length === 1) assign(e.dataTransfer.files[0]);
      else error.textContent = t('Drop one file per side.', '请在每栏单独放入一份文件。');
    };
    const title = el('div','field-title',name);
    title.append(clear);
    group.append(title,input,choose,text);
    fileForm.append(group);
  }
  const how = guide();
  how.open = help;
  show(t('Open workflow runs','导入工作流运行'),info,how,fileForm,error,submit);
}
function exportReport() {
  const preview = el('textarea','preview');
  preview.readOnly = true;
  preview.setAttribute('aria-label', 'Markdown');
  preview.value = engine.markdown(report, $('step').value);
  const actions = el('div','tools-end');
  const copy = button('primary', t('Copy Markdown','复制 Markdown'), async () => {
    try {
      await navigator.clipboard.writeText(preview.value);
      copy.textContent = t('Copied','已复制');
    } catch {
      preview.select();
      copy.textContent = t('Press Ctrl/Cmd + C','请按 Ctrl/Cmd + C');
    }
  });
  const download = button('secondary',t('Download .md','下载 .md'),() => {
    const a = el('a');
    const url = URL.createObjectURL(new Blob([preview.value], { type:'text/markdown;charset=utf-8' }));
    a.href=url;
    a.download='checkrift.md';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url),30000);
  });
  actions.append(copy,download);
  show(t('Export full report','导出完整报告'),
    el('p','fine', t('Totals cover all jobs regardless of filters. Details omit unchanged passes. Review names and links before sharing.',
      '统计包含全部任务，不受筛选影响。明细省略无变化的通过项。分享前请核对名称与链接。')),preview,actions);
}

$('swap').onclick = () => load({base:data.current,current:data.base},example);
$('language').onclick = () => { zh = !zh; render(); };
$('guides').onclick = () => openRuns(true);
$('samples').onchange = () => load($('samples').value === 'mixed' ? mixed : packaging, true);
$('reset').onclick = $('samples').onchange;
$('search').oninput = () => { page = 80; renderTable(); };
$('more').onclick = () => { page += 80; renderTable(); };
$('step').onchange = () => {
  if (focusGroup?.category) showGroup(undefined);
  renderAudit();
};
$('load').onclick = () => openRuns(false);
$('close').onclick = () => $('panel').close();
$('export').onclick = exportReport;
$('panel').addEventListener('close', () => {
  if (!$('panel').open) $('content').replaceChildren();
});
if (['#packaging', '#packaging-zh'].includes(location.hash)) $('samples').value = 'packaging';
$('samples').onchange();
