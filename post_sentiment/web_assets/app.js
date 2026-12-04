const $ = id => document.getElementById(id);
const node = (tag, text = '', className = '') => Object.assign(document.createElement(tag), {textContent: text, className});
const classes = ['negative', 'neutral', 'positive'];
const tierOrder = ['Review first', 'Monitor', 'Low priority'];
const storageKey = 'signaldesk-mentions-v1';
const percent = value => value == null ? '—' : (value * 100).toFixed(2) + '%';
const points = value => value == null ? '—' : (value * 100).toFixed(1) + ' pp';
const margin = value => {
  if (!value) return null;
  const [first, second] = Object.values(value.model_scores).sort((a, b) => b - a);
  return first - second;
};
const time = item => Date.parse(item.timestamp);
const announce = message => { $('announcement').textContent = message; };
let session, items = [], selected, pinned, current, storageAvailable = true;
const compact = matchMedia("(max-width: 720px)");
let pendingImport, stagedImport, importVersion = 0, analysisVersion = 0, displayLimit = 100;
let filter = 'All mentions';
const active = () => items.find(item => item.id === selected);

async function request(path, body) {
  let response;
  try { response = await fetch(path, body === undefined ? undefined : {method: 'POST', body}); }
  catch { throw new Error('Prediction unavailable · Check the local server.'); }
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || 'The local request failed.');
  return payload;
}
function persist() {
  try { localStorage.setItem(storageKey, JSON.stringify({items, selected, pinned, modelId: session?.model_id})); }
  catch {
    storageAvailable = false;
    announce('Browser storage is unavailable or full. Export this session before closing the page.');
  }
}
function open(id) {
  const dialog = $(id);
  if (!dialog.open) dialog.showModal();
}
for (const button of document.querySelectorAll('[data-close]')) {
  button.onclick = () => button.closest('dialog').close();
}
function saveMessage(message) {
  persist();
  if (storageAvailable) announce(message);
}
function balance(rows) {
  const counts = {negative: 0, neutral: 0, positive: 0, abstained: 0};
  for (const row of rows) counts[row.prediction?.label || 'abstained']++;
  return counts;
}
const filters = {
  'All mentions': () => true,
  'Review first': row => row.tier === 'Review first',
  Negative: row => row.prediction?.label === 'negative',
  Neutral: row => row.prediction?.label === 'neutral',
  Positive: row => row.prediction?.label === 'positive',
  'No recognised features': row => !row.features,
  Reviewed: row => row.status !== 'New',
  'Not reviewed': row => row.status === 'New',
  'Pinned comparison': row => row.id === pinned?.id,
};
for (const name of Object.keys(filters)) {
  const label = node('label');
  const input = Object.assign(document.createElement('input'), {type: 'radio', name: 'filter', value: name, checked: name === filter});
  input.onchange = () => { filter = name; displayLimit = 100; renderQueue(); };
  label.append(input, document.createTextNode(name));
  $('filters').append(label);
}

function priorityText(row) {
  const chip = node('span', row.tier + ' · ' + row.reason, 'priority');
  chip.dataset.tier = row.tier;
  return chip;
}
function renderQueue() {
  const query = $('search').value.trim().toLowerCase();
  const matches = items.filter(row => filters[filter](row) && [row.text, row.handle].some(value => value.toLowerCase().includes(query)));
  const byPriority = (a, b) => tierOrder.indexOf(a.tier) - tierOrder.indexOf(b.tier) ||
    (b.prediction?.model_scores.negative ?? -1) - (a.prediction?.model_scores.negative ?? -1) ||
    (a.margin ?? 1) - (b.margin ?? 1);
  matches.sort($('sort').value === 'newest'
    ? (a, b) => (Number.isFinite(time(b)) ? time(b) : -Infinity) - (Number.isFinite(time(a)) ? time(a) : -Infinity) || byPriority(a, b)
    : byPriority);
  $('result-count').textContent = matches.length + ' shown by filter';
  $('empty').hidden = items.length > 0;
  const cards = matches.slice(0, displayLimit).map(row => {
    const card = node('button', '', 'mention');
    card.type = 'button';
    card.dataset.id = row.id;
    card.setAttribute('aria-pressed', String(row.id === selected));
    card.append(node('strong', [row.author, row.handle].filter(Boolean).join(' · ') || 'Mention'),
      node('span', row.text, 'excerpt'),
      node('span', `${row.prediction?.label || 'Abstained'} · Negative ${percent(row.prediction?.model_scores.negative)} · Margin ${points(row.margin)}`, 'metadata'),
      priorityText(row), node('span', row.status, 'metadata'));
    card.onclick = () => selectMention(row.id);
    return card;
  });
  if (items.length && !matches.length) cards.push(node('p', 'No mentions match these filters.'));
  if (matches.length > displayLimit) {
    const more = node('button', 'Show 100 more');
    more.onclick = () => {
      const previousLimit = displayLimit;
      displayLimit += 100;
      renderQueue();
      $('rows').querySelectorAll('.mention')[previousLimit]?.focus();
    };
    cards.push(more);
  }
  $('rows').replaceChildren(...cards);
}
function renderSummary() {
  const counts = balance(items);
  $('total').textContent = items.length.toLocaleString();
  $('needs').textContent = items.filter(row => ['New', 'Needs reply'].includes(row.status)).length.toLocaleString();
  const scored = items.length - counts.abstained;
  $('negative').textContent = percent(scored ? counts.negative / scored : null);
  $('negative').title = 'Share of scored mentions predicted negative. Abstentions are excluded.';
  $('abstained').textContent = counts.abstained.toLocaleString();
  $('export').disabled = !items.length;
  $('sort').options[1].disabled = !items.some(row => Number.isFinite(time(row)));
  if ($('sort').options[1].disabled) $('sort').value = 'priority';
}
function syncInspectorSheet() {
  const modal = compact.matches && Boolean(active());
  for (const element of document.querySelectorAll('.masthead, .skip, .intro, .filters, .queue, .site-foot')) element.inert = modal;
  if (modal) {
    $('inspector').setAttribute('role', 'dialog');
    $('inspector').setAttribute('aria-modal', 'true');
  } else {
    $('inspector').removeAttribute('role');
    $('inspector').removeAttribute('aria-modal');
  }
}
compact.addEventListener('change', () => {
  syncInspectorSheet();
  if (compact.matches && active()) $('inspector-title').focus();
});
$('inspector').addEventListener('keydown', event => {
  if (!compact.matches) return;
  if (event.key === 'Escape') $('close-inspector').click();
  if (event.key !== 'Tab') return;
  const controls = [...$('inspector').querySelectorAll('button:not(:disabled), textarea')];
  if (event.shiftKey && [controls[0], $('inspector-title')].includes(document.activeElement)) {
    event.preventDefault();
    controls.at(-1).focus();
  } else if (!event.shiftKey && document.activeElement === controls.at(-1)) {
    event.preventDefault();
    controls[0].focus();
  }
});
function renderInspector() {
  const row = active();
  $('inspector').hidden = !row;
  $('inspector').classList.toggle('open', Boolean(row));
  syncInspectorSheet();
  if (!row) return;
  $('identity').textContent = [row.author, row.handle, row.timestamp, row.platform].filter(Boolean).join(' · ');
  $('original').textContent = row.text;
  $('note').value = row.note;
  const evidence = [priorityText(row), node('p', row.features
    ? 'Prediction: ' + row.prediction.label + ' · Learned features present · Margin ' + points(row.margin)
    : 'Prediction withheld · No recognised vocabulary.')];
  if (row.prediction) {
    const scores = node('div', '', 'scores');
    for (const name of classes) {
      const line = node('div');
      line.dataset.tone = name;
      const bar = Object.assign(document.createElement('progress'), {max: 1, value: row.prediction.model_scores[name]});
      bar.setAttribute('aria-label', name + ' model score');
      line.append(node('span', name), bar, node('span', percent(bar.value)));
      scores.append(line);
    }
    evidence.push(scores);
  }
  if (row.modelId !== session?.model_id) evidence.push(node('p', 'Scored with an earlier checkpoint. Export retains its original model identifier.', 'warning'));
  $('evidence').replaceChildren(...evidence);
  document.querySelectorAll('[data-review]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.review === row.status)));
}
function render() { renderSummary(); renderQueue(); renderInspector(); }
function selectMention(id) {
  selected = id;
  persist();
  renderQueue();
  renderInspector();
  $('inspector-title').focus({preventScroll: true});
}
$('close-inspector').onclick = () => {
  const id = selected;
  selected = undefined;
  persist();
  renderInspector();
  renderQueue();
  ($('rows').querySelector('[data-id="' + id + '"]') || $('queue')).focus();
};
$('search').oninput = $('sort').onchange = () => { displayLimit = 100; renderQueue(); };
for (const button of document.querySelectorAll('[data-review]')) {
  button.onclick = () => {
    const row = active();
    if (!row) return;
    row.status = button.dataset.review;
    renderSummary();
    renderQueue();
    renderInspector();
    saveMessage('Mention marked ' + row.status.toLowerCase() + '.');
  };
}
$('note').oninput = () => {
  const row = active();
  if (!row) return;
  row.note = $('note').value;
  saveMessage('Reviewer note saved locally.');
};
$('open-rule').onclick = () => open('rule-dialog');

async function preview(body) {
  const version = ++importVersion;
  pendingImport = stagedImport = undefined;
  $('preview').replaceChildren();
  $('class-preview').hidden = true;
  $('score-import').disabled = $('add-import').disabled = true;
  $('import-status').textContent = 'Checking CSV…';
  try {
    const result = await request('/api/preview', body);
    if (version !== importVersion) return;
    pendingImport = body;
    const c = result.counts;
    $('import-status').textContent = `${c.detected} rows detected · ${c.empty} empty skipped · ${c.duplicate} duplicates collapsed · ${c.over_limit} over 1,000 characters skipped.`;
    $('preview').append(...result.mentions.map(row => node('li', row.text)));
    $('score-import').disabled = !result.mentions.length;
  } catch (error) {
    if (version === importVersion) $('import-status').textContent = error.message;
  }
}
$('open-import').onclick = () => open('import-dialog');
$('file').onchange = () => {
  const [file] = $('file').files;
  if (file) preview(file);
};
$('example').onclick = async () => {
  open('import-dialog');
  try {
    const response = await fetch('/mentions.csv');
    if (!response.ok) throw new Error('Example CSV unavailable.');
    await preview(await response.blob());
  } catch (error) { $('import-status').textContent = error.message; }
};
$('score-import').onclick = async () => {
  if (!pendingImport) return;
  const version = importVersion;
  $('score-import').disabled = true;
  $('class-preview').hidden = false;
  $('class-preview').textContent = 'Scoring valid rows locally…';
  try {
    const result = await request('/api/import', pendingImport);
    if (version !== importVersion) return;
    stagedImport = result.mentions;
    const c = balance(stagedImport);
    $('class-preview').textContent = `Scored preview · ${c.negative} negative · ${c.neutral} neutral · ${c.positive} positive · ${c.abstained} abstained.`;
    $('add-import').disabled = !session?.model_id || !stagedImport.length;
  } catch (error) {
    if (version !== importVersion) return;
    $('class-preview').textContent = error.message;
    $('score-import').disabled = false;
  }
};
$('add-import').onclick = () => {
  if (!stagedImport || !session?.model_id) return;
  const seen = new Set(items.map(row => row.text.trim()));
  const additions = stagedImport.filter(row => !seen.has(row.text.trim())).map(row => ({
    ...row, id: crypto.randomUUID(), status: 'New', note: '', modelId: session.model_id,
    source: session.evaluation?.source || '',
  }));
  const duplicates = stagedImport.length - additions.length;
  items.push(...additions);
  stagedImport = undefined;
  $('add-import').disabled = true;
  filter = 'All mentions';
  $('filters').querySelector('input').checked = true;
  $('search').value = '';
  displayLimit = 100;
  render();
  $('import-dialog').close();
  $('queue').focus();
  $('rows').classList.remove('importing');
  if (additions.length) requestAnimationFrame(() => $('rows').classList.add('importing'));
  saveMessage(`${additions.length} mentions imported · ${duplicates} already in the inbox.`);
};
function csvCell(value, protect = false) {
  const text = String(value ?? '');
  const safe = protect && /^(?:\s*[=+@-]|[\t\r\n])/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}
$('export').onclick = () => {
  const header = ['mention_id','text','author','handle','timestamp','platform','url','predicted_label','positive_score','neutral_score',
    'negative_score','leading_margin','priority_tier','priority_reason','review_status','reviewer_note','model_identifier','benchmark_source','export_timestamp'];
  const now = new Date().toISOString();
  const lines = items.map(row => [
    row.id, row.text, row.author, row.handle, row.timestamp, row.platform, row.url, row.prediction?.label,
    row.prediction?.model_scores.positive, row.prediction?.model_scores.neutral, row.prediction?.model_scores.negative,
    row.margin, row.tier, row.reason, row.status, row.note, row.modelId, row.source, now,
  ].map((value, index) => csvCell(value, (index >= 1 && index <= 6) || index === 15)).join(','));
  const url = URL.createObjectURL(new Blob([[header.join(','), ...lines].join('\r\n') + '\r\n'], {type: 'text/csv;charset=utf-8'}));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'signalsdesk-triage-' + now.slice(0, 10) + '.csv';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  announce('Exported ' + items.length + ' mentions.');
};
function table(headers, rows) {
  const result = node('table'), head = node('thead'), body = node('tbody'), header = node('tr');
  for (const name of headers) header.append(Object.assign(node('th', name), {scope: 'col'}));
  head.append(header);
  for (const values of rows) {
    const row = node('tr');
    values.forEach((value, index) => row.append(index ? node('td', value) : Object.assign(node('th', value), {scope: 'row'})));
    body.append(row);
  }
  result.append(head, body);
  return result;
}
function renderCompare() {
  $('pinned-text').textContent = pinned?.text || 'Pin a mention from the inspector.';
  $('pinned-label').textContent = pinned ? pinned.prediction?.label || 'Abstained · No recognised vocabulary' : '';
  $('unpin').disabled = !pinned;
  $('use-selected').disabled = !active();
  const target = $('compare-results');
  target.replaceChildren();
  if (!current) return;
  target.append(node('p', 'Current prediction: ' + (current.prediction?.label || 'Abstained · No recognised vocabulary')));
  if (!pinned) return;
  if (pinned.modelId !== current.modelId) {
    target.append(node('p', 'The current text and pinned mention use different checkpoints. Pin a mention scored with the current checkpoint to compare.', 'warning'));
    return;
  }
  if (!pinned.prediction || !current.prediction) return;
  const before = pinned.prediction.model_scores, after = current.prediction.model_scores;
  const delta = value => (value > 0 ? '+' : '') + points(value);
  target.append(node('p', (pinned.prediction.label === current.prediction.label ? 'Label unchanged' : 'Label changed') +
    ' · Leading margin ' + points(margin(pinned.prediction)) + ' → ' + points(margin(current.prediction)) +
    ' (' + delta(margin(current.prediction) - margin(pinned.prediction)) + ')'),
    table(['Class', 'Pinned', 'Current', 'Change'], classes.map(name => [name, percent(before[name]), percent(after[name]), delta(after[name] - before[name])])));
}
function openCompare() { renderCompare(); open('compare-dialog'); }
$('open-compare').onclick = openCompare;
$('pin').onclick = () => {
  pinned = active();
  current = undefined;
  analysisVersion++;
  $('compare-text').value = '';
  $('compare-status').textContent = 'Pinned the selected mention.';
  persist();
  renderQueue();
  openCompare();
};
$('unpin').onclick = () => { pinned = undefined; persist(); renderQueue(); renderCompare(); };
$('use-selected').onclick = () => {
  const row = active();
  if (!row) return;
  $('compare-text').value = row.text;
  $('compare-text').dispatchEvent(new Event('input'));
  $('compare-text').focus();
};
$('compare-text').oninput = () => { analysisVersion++; current = undefined; $('compare-status').textContent = ''; renderCompare(); };
$('compare-form').onsubmit = async event => {
  event.preventDefault();
  const text = $('compare-text').value;
  if (!text.trim()) { $('compare-status').textContent = 'Enter a post to analyse.'; return; }
  const version = ++analysisVersion;
  $('compare-submit').disabled = true;
  $('compare-status').textContent = 'Analysing text…';
  try {
    const prediction = await request('/api/predict', text);
    if (version !== analysisVersion) return;
    current = {prediction, modelId: session?.model_id};
    $('compare-status').textContent = 'Analysis complete.';
  } catch (error) {
    if (version !== analysisVersion) return;
    current = undefined;
    $('compare-status').textContent = error.message.includes('training vocabulary') ? 'No recognised vocabulary.' : error.message;
  } finally {
    $('compare-submit').disabled = false;
    renderCompare();
  }
};

function drawReport(target, report) {
  const names = report.class_order;
  const lr = report.logistic_regression;
  const models = [['Logistic regression', lr], ['Linear SVM', report.linear_svm], ['Majority baseline', report.majority_baseline]];
  const ranking = table(['Model', 'Macro recall', 'Macro-F1', 'Accuracy'], models.filter(([, value]) => value)
    .map(([name, value]) => [name, percent(value.macro_recall), percent(value.macro_f1), percent(value.accuracy)]));
  const matrix = table(['Actual / predicted', ...names, 'Recall', 'Support'], names.map((name, i) => [
    name, ...lr.confusion_matrix[i].map(value => value.toLocaleString()), percent(lr.class_metrics[name].recall), lr.class_metrics[name].support.toLocaleString(),
  ]));
  const wrap = node('div', '', 'scroll');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', 'Confusion matrix');
  wrap.append(matrix);
  target.append(ranking, node('p', 'Confusion matrix. Rows are actual classes. Recall is the share of each class classified correctly.'), wrap);
}
async function openBenchmark() {
  open('benchmark-dialog');
  const area = $('benchmark-content');
  area.replaceChildren(node('p', 'Loading evaluation…'));
  let committed;
  try { committed = await request('/benchmark.json'); }
  catch (error) { area.replaceChildren(node('p', error.message)); return; }
  const report = session?.evaluation;
  area.replaceChildren(node('h3', 'Loaded checkpoint'), node('p', session?.checkpoint || 'Checkpoint unavailable'),
    node('p', session?.model_id || '', 'mono'));
  if (report?.source) {
    const source = node('a', 'Loaded evaluation source');
    source.href = report.source;
    area.append(source);
  }
  if (report) drawReport(area, report);
  else area.append(node('p', 'No evaluation record attached.'));
  if (report?.dataset === committed.dataset && report.logistic_regression.macro_recall !== committed.logistic_regression.macro_recall) {
    area.append(node('p', `Loaded and committed results differ · ${percent(report.logistic_regression.macro_recall)} versus ${percent(committed.logistic_regression.macro_recall)} macro recall. The reason for this difference is unverified.`, 'warning'));
  }
  const source = node('a', 'Committed TweetEval source');
  source.href = committed.source;
  area.append(node('h3', 'Committed TweetEval benchmark'), source);
  drawReport(area, committed);
  area.append(node('p', 'Published test split: 12,284 posts, including 5,937 neutral. Logistic regression classified 1,799 actual neutral posts as negative.'));
}
$('open-benchmark').onclick = $('inspect-benchmark').onclick = openBenchmark;
(async function start() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    items = Array.isArray(saved.items) ? saved.items : [];
    selected = saved.selected;
    pinned = saved.pinned;
  } catch { storageAvailable = false; }
  try {
    session = await request('/api/session');
    $('mode').textContent = session.mode;
    if (stagedImport?.length) $('add-import').disabled = false;
    modelChanged = items.some(row => row.modelId !== session.model_id);
    if (modelChanged) announce('Some mentions were scored with an earlier checkpoint. Their original scores and identifiers are retained.');
    $('add-import').disabled = !stagedImport?.length;
  } catch (error) {
    $('mode').textContent = 'Model unavailable';
    announce(error.message);
  }
  render();
  if (compact.matches && active()) $('inspector-title').focus();
})();
