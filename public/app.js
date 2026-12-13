import {columns, createdAt, disposition, postId, reviewed, reviewCSV, reviewRecords, scoringCSV} from './export.js';
import {addRows, getView, onRowsChanged, patchRow, readRows, removeRow, resetRows, seedExample, setView} from './storage.js';

const $ = id => document.getElementById(id);
const node = (tag, text = '', className = '') => Object.assign(document.createElement(tag), {textContent: text, className});
const classes = ['negative', 'neutral', 'positive'];
const tierOrder = ['Review first', 'Monitor', 'Low priority'];
const percent = value => value == null ? '—' : (value * 100).toFixed(2) + '%';
const points = value => value == null ? '—' : (value * 100).toFixed(1) + ' pp';
const margin = value => {
  if (!value) return null;
  const [first, second] = Object.values(value.model_scores).sort((a, b) => b - a);
  return first - second;
};
const time = item => Date.parse(createdAt(item));
const dateFormat = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'});
function displayDate(row) {
  const date = createdAt(row);
  if (!date || date.length === 10 || !Number.isFinite(time(row))) return date;
  return dateFormat.format(new Date(time(row)));
}
const platformIcons = new Set(['instagram','tiktok','x','facebook','linkedin','youtube','reddit','snapchat']);
function platformLabel(platform) {
  const label = node('span', '', 'platform-label');
  label.dataset.platform = (platform || 'Other').toLowerCase();
  if (platformIcons.has(label.dataset.platform)) {
    const icon = Object.assign(document.createElement('img'), {src: '/platform-' + label.dataset.platform + '.svg', alt: '', width: 17, height: 17});
    label.append(icon);
  }
  label.append(document.createTextNode(platform || 'Other'));
  return label;
}
function sourceLink(row, text = 'Open source URL') {
  try {
    const url = new URL(row.url);
    if (!['https:', 'http:'].includes(url.protocol)) return null;
    return Object.assign(node('a', text), {href: url.href, target: '_blank', rel: 'noopener noreferrer'});
  } catch { return null; }
}
function cardAction(text, action) {
  const button = node('button', text);
  button.type = 'button';
  button.onclick = action;
  return button;
}
function pinPost(row) {
  pinned = row;
  current = undefined;
  analysisVersion++;
  $('compare-text').value = '';
  $('compare-status').textContent = 'First post selected. Choose a second post or enter a draft.';
  saveView('pinned', pinned);
  navigate('/compare');
}
function postText(target, text) {
  const mentions = /https?:\/\/[^\s]+|(?<![\p{L}\p{N}_.@])@[\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*/gu;
  const content = document.createDocumentFragment();
  let offset = 0;
  for (const match of text.matchAll(mentions)) {
    if (!match[0].startsWith('@')) continue;
    content.append(text.slice(offset, match.index), node('span', match[0], 'handle'));
    offset = match.index + match[0].length;
  }
  content.append(text.slice(offset));
  target.replaceChildren(content);
}
function haptic() {
  navigator.vibrate?.(10);
}

function openPostActions(row) {
  const dialog = $('post-actions-dialog');
  const copy = (label, value) => cardAction(label, async () => {
    try {
      await navigator.clipboard.writeText(value);
      dialog.close();
      announce(label === 'Copy text' ? 'Post text copied.' : 'Post ID copied.', true);
    } catch {
      $('post-actions-status').textContent = 'Clipboard unavailable. You can select and copy text in the inspector.';
    }
  });
  const source = sourceLink(row);
  const report = cardAction('Report issue', () => {
    dialog.close();
    if (selected !== row.id) selectMention(row.id);
    $('note').focus();
    const note = $('note');
    if (!note.value.startsWith('Issue:') && note.value.length < note.maxLength - 8) {
      note.value = 'Issue: ' + note.value;
      note.dispatchEvent(new Event('input'));
    }
    $('note-status').textContent = 'Describe the issue here, then save the review. This note stays local.';
  });
  const remove = cardAction('Remove from inbox', async () => {
    if (!confirm('Remove post ' + postId(row) + ' and its saved review from this inbox?')) return;
    remove.disabled = true;
    try {
      await removeRow(row.id);
      unsavedNotes.delete(row.id);
      mobileStatuses.delete(row.id);
      reviewBaselines.delete(row.id);
      if (pinned?.id === row.id) pinned = undefined;
      if (selected === row.id) {
        selected = undefined;
        updateLocation('/inbox');
      }
      dialog.close();
      await refreshRows();
      announce('Post removed from this inbox.', true);
    } catch {
      $('post-actions-status').textContent = 'Could not remove the post. Try again.';
      remove.disabled = false;
    }
  });
  remove.className = 'danger';
  const status = node('p');
  status.id = 'post-actions-status';
  status.setAttribute('role', 'status');
  $('mobile-post-actions').replaceChildren(copy('Copy post ID', postId(row)), copy('Copy text', row.text),
    ...(source ? [source] : []), report, remove, status);
  open('post-actions-dialog');
}

function attachCardGestures(card, row) {
  let start, longPress, ignoreClickUntil = 0;
  const stop = () => {
    clearTimeout(longPress);
    start = undefined;
    card.style.removeProperty('--swipe-x');
    delete card.dataset.swipe;
  };
  card.addEventListener('pointerdown', event => {
    if (!compact.matches || event.pointerType !== 'touch' || !event.isPrimary) return;
    start = {x: event.clientX, y: event.clientY, time: performance.now(), dragging: false};
    longPress = setTimeout(() => {
      if (!start) return;
      ignoreClickUntil = performance.now() + 750;
      stop();
      haptic();
      openPostActions(row);
    }, 500);
  });
  card.addEventListener('pointermove', event => {
    if (!start) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (Math.hypot(dx, dy) > 8) clearTimeout(longPress);
    if (!start.dragging && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 12) { stop(); return; }
    if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) start.dragging = true;
    if (!start.dragging) return;
    card.dataset.swipe = dx > 0 ? 'review' : 'actions';
    card.style.setProperty('--swipe-x', Math.max(-80, Math.min(dx, 80)) + 'px');
  });
  card.addEventListener('pointercancel', stop);
  card.addEventListener('pointerup', event => {
    if (!start) return;
    const dx = event.clientX - start.x;
    const fast = Math.abs(dx) >= 48 && Math.abs(dx) / Math.max(1, performance.now() - start.time) > .75;
    const committed = start.dragging && (Math.abs(dx) >= card.clientWidth * .25 || fast);
    if (start.dragging) ignoreClickUntil = performance.now() + 350;
    stop();
    if (!committed) return;
    if (dx < 0) { haptic(); openPostActions(row); }
    else if (!reviewed(row)) saveStatus(row.id, {status: 'reviewed', reviewed_at: new Date().toISOString()}, 'Post marked reviewed.');
  });
  card.addEventListener('click', event => {
    if (event.detail && performance.now() < ignoreClickUntil) event.stopImmediatePropagation();
  }, true);
}
function postCard(row, fixedHeight = false) {
  const article = node('article', '', 'post-card');
  const card = node('button', '', 'mention');
  card.type = 'button';
  card.dataset.id = row.id;
  card.setAttribute('aria-pressed', String(row.id === selected));
  const excerpt = node('span', '', 'excerpt');
  postText(excerpt, row.text);
  const label = row.prediction?.label || 'abstained';
  const sentiment = node('span', label[0].toUpperCase() + label.slice(1), 'sentiment badge');
  sentiment.dataset.tone = label;
  if (label === 'abstained') sentiment.title = 'The model withheld its prediction.';
  const byline = node('span', '', 'post-byline');
  const initials = (row.author || 'Post').trim().split(/\s+/).slice(0, 2).map(word => [...word][0]).join('').toUpperCase();
  const avatar = node('span', initials, 'initials');
  avatar.setAttribute('aria-hidden', 'true');
  byline.append(avatar, platformLabel(row.platform), node('strong', row.author || 'Post'), node('time', displayDate(row)));
  const meta = node('span', '', 'post-meta');
  const priority = node('span', row.tier, 'priority badge');
  priority.dataset.tier = row.tier;
  const status = statusText(row);
  meta.append(priority, sentiment, node('span', status[0].toUpperCase() + status.slice(1), 'review-status'));
  card.append(meta, byline, excerpt, node('span', row.reason, 'post-reason'));
  article.dataset.tier = row.tier;
  card.onclick = () => transitionIdentity(byline, () => selectMention(row.id), () => $('identity'));
  const actions = node('div', '', 'post-actions');
  const more = cardAction('Show more', () => {
    if (fixedHeight) { selectMention(row.id); return; }
    const expanded = card.dataset.expanded !== 'true';
    card.dataset.expanded = String(expanded);
    more.setAttribute('aria-expanded', String(expanded));
    more.textContent = expanded ? 'Show less' : 'Show more';
  });
  more.setAttribute('aria-expanded', 'false');
  more.className = 'desktop-action';
  more.hidden = true;
  if (row.text.length > 70) requestAnimationFrame(() => { more.hidden = excerpt.scrollHeight <= excerpt.clientHeight + 1; });
  const review = cardAction('Review', () => { selectMention(row.id); $('review-controls').querySelector('button').focus(); });
  review.className = 'review-action';
  const note = cardAction('Add note', () => { selectMention(row.id); $('note').focus(); });
  note.className = 'note-action';
  const compare = cardAction('Compare', () => pinPost(row));
  compare.className = 'compare-action';
  actions.append(review, note, compare, more);
  const mobileMore = cardAction('⋮', () => openPostActions(row));
  mobileMore.className = 'mobile-only card-overflow';
  mobileMore.setAttribute('aria-label', 'More actions for ' + postId(row));
  actions.append(mobileMore);
  attachCardGestures(card, row);
  const details = node('details', '', 'desktop-action');
  const summary = node('summary');
  const dots = node('span', '⋮');
  dots.setAttribute('aria-hidden', 'true');
  summary.append(dots);
  summary.setAttribute('aria-label', 'More actions for ' + postId(row));
  const menu = node('div', '', 'post-menu');
  menu.append(cardAction('Copy post ID', async () => {
    try {
      await navigator.clipboard.writeText(postId(row));
      details.open = false;
      announce('Post ID copied.', true);
    } catch {
      selectMention(row.id);
      announce('Clipboard unavailable. Select the post ID in the inspector to copy it.');
    }
  }));
  const source = sourceLink(row);
  if (source) menu.append(source);
  details.append(summary, menu);
  actions.append(details);
  article.append(card, actions);
  if (row.source_label) article.append(node('small', row.source_label, 'post-source'));
  return article;
}
let toastTimer;
function announce(message, success = false) {
  $('announcement').textContent = message;
  clearTimeout(toastTimer);
  const toast = $('toast');
  toast.hidden = !success;
  if (!success) return;
  toast.textContent = message;
  toast.classList.remove('leaving');
  toastTimer = setTimeout(() => {
    toast.classList.add('leaving');
    toastTimer = setTimeout(() => { toast.hidden = true; }, 180);
  }, 3500);
}
let session, items = [], selected, pinned, current, storageAvailable = false;
const compact = matchMedia("(max-width: 767px)");
let pendingImport, validCount = 0, stagedImport, importVersion = 0, analysisVersion = 0, pageIndex = 0;
let filter = 'All posts';
const statusText = row => disposition(row).replaceAll('_', ' ');
const active = () => items.find(item => item.id === selected);

async function request(path, body) {
  let response;
  try { response = await fetch(path, body === undefined ? undefined : {method: 'POST', body}); }
  catch { throw new Error('Prediction unavailable · Check your connection.'); }
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || 'The hosted request failed.');
  return payload;
}
function writeFailure() {
  announce('Browser storage could not save this change. The saved inbox is unchanged.');
}
async function saveView(key, value) {
  try { await setView(key, value); }
  catch { announce('Browser storage could not save this view.'); }
}
async function refreshRows() {
  items = await readRows();
  renderSummary();
  renderQueue();
  renderInspector(document.activeElement === $('note'));
  if ($('export-dialog').open) renderExport(items);
}
onRowsChanged(() => refreshRows().catch(writeFailure));
const closingPanels = new WeakSet();
function closePanel(dialog, offset = 0) {
  if (!compact.matches || reducedMotion.matches || !dialog.querySelector('.sheet-grip')) {
    dialog.close();
    return;
  }
  if (closingPanels.has(dialog)) return;
  closingPanels.add(dialog);
  const exit = dialog.animate([
    {transform: 'translateY(' + offset + 'px)', opacity: 1},
    {transform: 'translateY(100%)', opacity: .65},
  ], {duration: 220, easing: 'cubic-bezier(.2,0,0,1)'});
  exit.finished.catch(() => {}).finally(() => {
    if (dialog.open) dialog.close();
    closingPanels.delete(dialog);
  });
}
for (const grip of document.querySelectorAll('.sheet-grip')) {
  const dialog = grip.closest('dialog');
  let start;
  dialog.addEventListener('cancel', event => {
    if (compact.matches && !reducedMotion.matches) {
      event.preventDefault();
      closePanel(dialog);
    }
  });
  grip.addEventListener('pointerdown', event => {
    if (!compact.matches || !event.isPrimary) return;
    start = {y: event.clientY, time: performance.now()};
    grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener('pointermove', event => {
    if (!start || reducedMotion.matches) return;
    dialog.style.transform = 'translateY(' + Math.max(0, event.clientY - start.y) + 'px)';
  });
  grip.addEventListener('pointerup', event => {
    if (!start) return;
    const distance = event.clientY - start.y;
    const fast = distance > 24 && distance / Math.max(1, performance.now() - start.time) > .55;
    start = undefined;
    dialog.style.removeProperty('transform');
    if (distance > 76 || fast) closePanel(dialog, distance);
    else if (distance > 0 && !reducedMotion.matches) {
      dialog.animate([{transform: 'translateY(' + distance + 'px)'}, {transform: 'translateY(0)'}],
        {duration: 220, easing: 'cubic-bezier(.28,1.3,.64,1)'});
    }
  });
  grip.addEventListener('pointercancel', () => {
    start = undefined;
    dialog.style.removeProperty('transform');
  });
}
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
function transitionIdentity(from, update, destination) {
  if (!compact.matches || reducedMotion.matches || !document.startViewTransition || !from) {
    update();
    return;
  }
  const root = document.documentElement;
  if (root.classList.contains('identity-transition')) { update(); return; }
  root.classList.add('identity-transition');
  from.style.viewTransitionName = 'post-identity';
  let to;
  const transition = document.startViewTransition(() => {
    from.style.removeProperty('view-transition-name');
    update();
    to = destination();
    if (to) to.style.viewTransitionName = 'post-identity';
  });
  transition.finished.catch(() => {}).finally(() => {
    from.style.removeProperty('view-transition-name');
    to?.style.removeProperty('view-transition-name');
    root.classList.remove('identity-transition');
  });
}

function open(id) {
  const dialog = $(id);
  if (!dialog.open) dialog.showModal();
}
for (const button of document.querySelectorAll('[data-close]')) {
  button.onclick = () => closePanel(button.closest('dialog'));
}
function balance(rows) {
  const counts = {negative: 0, neutral: 0, positive: 0, abstained: 0};
  for (const row of rows) counts[row.prediction?.label || 'abstained']++;
  return counts;
}
const filters = {
  'All posts': () => true,
  'Review first': row => row.tier === 'Review first',
  Monitor: row => row.tier === 'Monitor',
  'Low priority': row => row.tier === 'Low priority',
  'Pinned post': row => row.id === pinned?.id,
};
for (const name of Object.keys(filters)) {
  const label = node('label');
  const input = Object.assign(document.createElement('input'), {type: 'radio', name: 'filter', value: name, checked: name === filter});
  input.onchange = () => { filter = name; updateQueue(); };
  label.append(input, document.createTextNode(name));
  $('filters').append(label);
}

function priorityText(row) {
  const chip = node('span', row.tier + ' · ' + row.reason, 'priority badge');
  chip.dataset.tier = row.tier;
  return chip;
}
const reviewFirstShortcut = $('review-first-shortcut');
const sentimentShortcuts = [...document.querySelectorAll('[data-queue-label]')];
function reviewingFirst() {
  return filter === 'Review first' && $('review-filter').value === 'unreviewed';
}
reviewFirstShortcut.onclick = () => {
  const selected = reviewingFirst();
  filter = selected ? 'All posts' : 'Review first';
  $('review-filter').value = selected ? '' : 'unreviewed';
  for (const control of $('filters').querySelectorAll('input')) control.checked = control.value === filter;
  updateQueue();
};
for (const button of sentimentShortcuts) {
  button.onclick = () => {
    const control = $('sentiment-filter');
    control.value = control.value === button.dataset.queueLabel ? '' : button.dataset.queueLabel;
    updateQueue();
  };
}

function renderQueue(animate = false) {
  const query = $('search').value.trim().toLowerCase();
  const platform = $('platform-filter').value, sentiment = $('sentiment-filter').value, review = $('review-filter').value;
  reviewFirstShortcut.setAttribute('aria-pressed', String(reviewingFirst()));
  for (const button of sentimentShortcuts) button.setAttribute('aria-pressed', String(button.dataset.queueLabel === sentiment));
  const matches = items.filter(row => filters[filter](row) &&
    (!platform || row.platform === platform) &&
    (!sentiment || (row.prediction?.label || 'abstained') === sentiment) &&
    (!review || disposition(row) === review) &&
    [row.text, row.author].some(value => (value || '').toLowerCase().includes(query)));
  const byDate = (a, b) => (time(b) || 0) - (time(a) || 0);
  const byPriority = (a, b) => tierOrder.indexOf(a.tier) - tierOrder.indexOf(b.tier) || byDate(a, b);
  matches.sort($('sort').value === 'newest' ? byDate : byPriority);
  $('result-count').textContent = matches.length + ' shown by filter';
  $('empty').hidden = items.length > 0;
  const pageSize = 100;
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  pageIndex = Math.min(pageIndex, pageCount - 1);
  const start = pageIndex * pageSize;
  const page = matches.slice(start, start + pageSize);
  const cards = matches.length > 1000 && page.length > 1 ? [virtualCards(page)] : page.map(row => postCard(row));
  if (items.length && !matches.length) {
    const empty = node('div', '', 'empty');
    const clear = node('button', 'Clear filters');
    clear.onclick = () => $('clear-filters').click();
    empty.append(node('strong', 'No matching posts.'), node('p', 'Clear filters or search for a different term.'), clear);
    cards.push(empty);
  }
  if (pageCount > 1) {
    const controls = node('div', '', 'queue-pages');
    const previous = node('button', 'Previous 100');
    const next = node('button', 'Next 100');
    previous.disabled = !pageIndex;
    next.disabled = pageIndex + 1 === pageCount;
    for (const [button, offset] of [[previous, -1], [next, 1]]) {
      button.onclick = () => { pageIndex += offset; renderQueue(); $('rows').querySelector('.mention')?.focus(); };
    }
    controls.append(previous, node('span', 'Page ' + (pageIndex + 1) + ' of ' + pageCount), next);
    cards.push(controls);
  }
  $('rows').classList.toggle('queue-arrival', animate);
  if (animate) cards.slice(0, 7).forEach((card, index) => card.style.setProperty('--card-delay', index * 40 + 'ms'));
  $('rows').replaceChildren(...cards);
}
function virtualCards(rows) {
  const view = node('div', '', 'virtual-posts');
  view.tabIndex = 0;
  view.setAttribute('role', 'region');
  view.setAttribute('aria-label', 'Posts window. Use arrow keys to move between posts.');
  const itemHeight = 290;
  let focused = 0;
  function renderWindow() {
    const top = Math.max(0, Math.floor(view.scrollTop / itemHeight) - 2);
    const end = Math.min(rows.length, top + 9);
    if (view.dataset.window === String(top)) return;
    view.dataset.window = String(top);
    const before = node('div'), after = node('div');
    before.style.height = top * itemHeight + 'px';
    after.style.height = (rows.length - end) * itemHeight + 'px';
    view.replaceChildren(before, ...rows.slice(top, end).map(row => postCard(row, true)), after);
  }
  view.onscroll = renderWindow;
  view.onfocusin = event => {
    const card = event.target.closest('.post-card')?.querySelector('.mention');
    const index = card && rows.findIndex(row => row.id === card.dataset.id);
    if (index >= 0) focused = index;
  };
  view.onkeydown = event => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    focused = Math.max(0, Math.min(rows.length - 1, focused + (event.key === 'ArrowDown' ? 1 : -1)));
    view.scrollTop = focused * itemHeight;
    renderWindow();
    view.querySelector('[data-id="' + rows[focused].id + '"]')?.focus({preventScroll: true});
  };
  renderWindow();
  return view;
}

function renderSummary() {
  const counts = balance(items);
  $('total').textContent = items.length.toLocaleString();
  $('review-first-count').textContent = items.filter(row =>
    row.tier === 'Review first' && disposition(row) === 'unreviewed').length.toLocaleString();
  for (const button of sentimentShortcuts) button.querySelector('strong').textContent =
    counts[button.dataset.queueLabel].toLocaleString();
  $('needs').textContent = items.filter(row => ['unreviewed', 'needs_reply', 'escalate'].includes(disposition(row))).length.toLocaleString();
  const scored = items.length - counts.abstained;
  $('negative').textContent = percent(scored ? counts.negative / scored : null);
  $('negative').title = 'Share of scored posts predicted negative. Abstentions are excluded.';
  $('abstained').textContent = counts.abstained.toLocaleString();
  const platforms = $('platform-filter'), previous = platforms.value;
  platforms.replaceChildren(new Option('All platforms', ''), ...[...new Set(items.map(row => row.platform).filter(Boolean))].sort().map(name => new Option(name, name)));
  platforms.value = [...platforms.options].some(option => option.value === previous) ? previous : '';
  $('export').disabled = !items.length;
  $('sort').options[1].disabled = !items.some(row => Number.isFinite(time(row)));
  if ($('sort').options[1].disabled) $('sort').value = 'priority';
}
function syncInspectorSheet() {
  const modal = compact.matches && Boolean(active());
  for (const element of document.querySelectorAll('.masthead, .workspace-nav, #floating-import, .skip, .intro, .filters, #filters-toggle, .queue, .site-foot')) element.inert = modal;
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
  const controls = [...$('inspector').querySelectorAll('button:not(:disabled), textarea, summary, a[href]')]
    .filter(control => control.getClientRects().length);
  if (event.shiftKey && [controls[0], $('inspector-title')].includes(document.activeElement)) {
    event.preventDefault();
    controls.at(-1).focus();
  } else if (!event.shiftKey && document.activeElement === controls.at(-1)) {
    event.preventDefault();
    controls[0].focus();
  }
});
const revealedScores = new Set();
function renderInspector(keepNote = false) {
  const row = active();
  $('inspector').hidden = !row;
  $('inspector').classList.toggle('open', Boolean(row));
  syncInspectorSheet();
  if (!row) return;
  $('identity').replaceChildren(platformLabel(row.platform),
    node('span', ' · ' + [row.author, displayDate(row), postId(row)].filter(Boolean).join(' · ')));
  $('identity').title = createdAt(row);
  postText($('original'), row.text);
  const url = $('post-url');
  url.hidden = true;
  url.removeAttribute('href');
  try {
    const original = new URL(row.url);
    if (['http:', 'https:'].includes(original.protocol)) { url.href = original.href; url.hidden = false; }
  } catch { /* Optional source link. */ }
  if (!keepNote) {
    $('note').value = unsavedNotes.get(row.id) ?? row.note;
    $('note-status').textContent = unsavedNotes.has(row.id) ? 'Unsaved note. Edit to retry.' : row.note ? 'Saved locally.' : 'Add a note to keep context with this decision.';
  }
  const evidence = [priorityText(row), node('p', row.features
    ? 'Prediction: ' + row.prediction.label + ' · Learned features present · Margin ' + points(row.margin)
    : 'Prediction withheld · No recognised vocabulary.')];
  if (row.prediction) {
    const scores = node('div', '', revealedScores.has(row.id) ? 'scores scores-static' : 'scores');
    revealedScores.add(row.id);
    for (const name of classes) {
      const line = node('div');
      line.dataset.tone = name;
      const bar = Object.assign(document.createElement('progress'), {max: 1, value: row.prediction.model_scores[name]});
      bar.setAttribute('aria-label', name + ' class score');
      line.append(node('span', name), bar, node('span', percent(bar.value)));
      scores.append(line);
    }
    evidence.push(scores);
  }
  if (row.modelId !== session?.model_id) evidence.push(node('p', 'Scored with an earlier checkpoint. Export retains its original model identifier.', 'warning'));
  const modelDetails = node('details', '', 'model-details');
  modelDetails.append(node('summary', 'Model details'),
    node('p', 'Checkpoint ID', 'muted'),
    node('code', row.modelId || 'Unavailable', 'mono'));
  evidence.push(node('p', 'Uncalibrated class scores'), modelDetails);
  $('evidence').replaceChildren(...evidence);
  $('retry-review').hidden = !failedReviews.has(row.id);
  $('save-note').disabled = !unsavedNotes.has(row.id);
  $('save-review').disabled = savingStatuses.has(row.id) || (!mobileStatuses.has(row.id) && !unsavedNotes.has(row.id));
  document.querySelectorAll('[data-review]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.review === (compact.matches ? mobileStatuses.get(row.id) ?? disposition(row) : disposition(row))));
    button.disabled = savingStatuses.has(row.id);
  });
}
function render() { renderSummary(); renderQueue(); renderInspector(); }
function selectMention(id) {
  selected = id;
  saveView('selected', id);
  renderQueue();
  renderInspector();
  $('inspector-title').focus({preventScroll: true});
  updateLocation('/post/' + encodeURIComponent(postId(active())));
}
$('close-inspector').onclick = async () => {
  const id = selected;
  await saveView('selected', undefined);
  if (selected !== id) return;
  const returnCard = () => $('rows').querySelector('[data-id="' + id + '"]');
  transitionIdentity($('identity'), () => {
    selected = undefined;
    updateLocation('/inbox');
    renderInspector();
    renderQueue();
    (returnCard() || $('queue')).focus();
  }, () => returnCard()?.querySelector('.post-byline'));
};
const filterInputs = {q: 'search', platform: 'platform-filter', sentiment: 'sentiment-filter', status: 'review-filter', sort: 'sort'};
function currentQuery() {
  const params = new URLSearchParams();
  for (const [key, id] of Object.entries(filterInputs)) {
    const value = $(id).value;
    if (value && !(key === 'sort' && value === 'priority')) params.set(key, value);
  }
  if (filter !== 'All posts') params.set('priority', filter);
  const result = params.toString();
  return result ? '?' + result : '';
}
function restoreQuery() {
  const params = new URLSearchParams(location.search);
  for (const [key, id] of Object.entries(filterInputs)) {
    const input = $(id), value = params.get(key) || (key === 'sort' ? 'priority' : '');
    if (!input.options || [...input.options].some(option => option.value === value && !option.disabled)) input.value = value;
    else input.selectedIndex = 0;
  }
  const priority = params.get('priority');
  filter = Object.hasOwn(filters, priority) ? priority : 'All posts';
  for (const control of $('filters').querySelectorAll('input')) control.checked = control.value === filter;
}
function updateQueue() {
  pageIndex = 0;
  history.replaceState({}, '', location.pathname + currentQuery());
  renderQueue(true);
}
let searchTimer;
$('search').oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(updateQueue, 200); };
for (const id of ['sort', 'platform-filter', 'sentiment-filter', 'review-filter']) $(id).onchange = updateQueue;
const drawerLayout = matchMedia('(max-width: 1100px)');
function moveFilters() {
  $(compact.matches ? 'filter-sort-home' : 'sort-home').append($('sort-field'));
  if (drawerLayout.matches) $('filters-drawer').append($('filters-panel'));
  else {
    $('filters-dialog').close();
    $('filters-home').after($('filters-panel'));
  }
}
drawerLayout.addEventListener('change', moveFilters);
compact.addEventListener('change', moveFilters);
moveFilters();
$('filters-toggle').onclick = () => {
  open('filters-dialog');
  $('filters-toggle').setAttribute('aria-expanded', 'true');
};
$('filters-dialog').addEventListener('close', () => $('filters-toggle').setAttribute('aria-expanded', 'false'));
$('rail-toggle').onclick = () => {
  const compact = document.documentElement.dataset.rail !== 'compact';
  document.documentElement.dataset.rail = compact ? 'compact' : 'expanded';
  $('rail-toggle').setAttribute('aria-expanded', String(!compact));
  $('rail-toggle').setAttribute('aria-label', compact ? 'Expand navigation' : 'Collapse navigation');
  $('rail-toggle').textContent = compact ? '›' : '‹';
};
$('clear-filters').onclick = () => {
  filter = 'All posts';
  $('filters').querySelector('input').checked = true;
  for (const id of ['search', 'platform-filter', 'sentiment-filter', 'review-filter']) $(id).value = '';
  updateQueue();
};
function setBusy(button, busy, label) {
  button.classList.toggle('busy', busy);
  button.setAttribute('aria-busy', String(busy));
  if (busy) {
    button.dataset.originalLabel = button.textContent;
    button.style.minWidth = button.getBoundingClientRect().width + 'px';
    button.textContent = label;
    button.disabled = true;
  } else if (button.dataset.originalLabel) {
    button.textContent = button.dataset.originalLabel;
    delete button.dataset.originalLabel;
    button.style.removeProperty('min-width');
    button.disabled = false;
  }
}
let noteWrite = 0;
const unsavedNotes = new Map();
const mobileStatuses = new Map();
const reviewBaselines = new Map();
function rememberReviewField(row, field) {
  const baseline = reviewBaselines.get(row.id) || {};
  if (!Object.hasOwn(baseline, field)) baseline[field] = row[field];
  reviewBaselines.set(row.id, baseline);
}

const failedReviews = new Map();
const savingStatuses = new Set();
window.addEventListener('beforeunload', event => {
  if (!unsavedNotes.size && !mobileStatuses.size) return;
  event.preventDefault();
  event.returnValue = '';
});
async function saveReview(id, patch, message, noteVersion) {
  try {
    const updated = await patchRow(id, patch);
    if (!updated) throw new Error('Missing post.');
    const existing = items.find(row => row.id === id);
    if (existing) Object.assign(existing, updated);
    if ('status' in patch) { failedReviews.delete(id); await refreshRows(); }
    if (noteVersion !== undefined && unsavedNotes.get(id) === patch.note) unsavedNotes.delete(id);
    if (noteVersion === noteWrite && selected === id) {
      $('note-status').textContent = 'Saved locally · ' + dateFormat.format(new Date());
      $('save-note').disabled = true;
    }
    if (noteVersion === undefined || noteVersion === noteWrite) announce(message, noteVersion === undefined);
    if (compact.matches && 'status' in patch) haptic();
  } catch {
    if ('status' in patch) {
      failedReviews.set(id, {patch, message});
      if (selected === id) $('retry-review').hidden = false;
    }
    if (noteVersion === noteWrite && selected === id) {
      $('note-status').textContent = 'Could not save. Use Save note to retry.';
      $('save-note').disabled = false;
    }
    writeFailure();
  }
}
async function saveStatus(id, patch, message) {
  if (savingStatuses.has(id)) return;
  savingStatuses.add(id);
  renderInspector(true);
  try { await saveReview(id, patch, message); }
  finally {
    savingStatuses.delete(id);
    renderInspector(true);
  }
}
for (const button of document.querySelectorAll('[data-review]')) {
  button.onclick = () => {
    const status = button.dataset.review;
    const row = active();
    if (!row) return;
    if (compact.matches) {
      if (disposition(row) === status) {
        mobileStatuses.delete(row.id);
        const baseline = reviewBaselines.get(row.id);
        if (baseline) { delete baseline.status; delete baseline.reviewed_at; }
      } else {
        rememberReviewField(row, 'status');
        rememberReviewField(row, 'reviewed_at');
        mobileStatuses.set(row.id, status);
      }
      renderInspector(true);
      $('note-status').textContent = 'Save review to apply your changes.';
    } else if (disposition(row) !== status) {
      saveStatus(selected, {status, reviewed_at: status === 'unreviewed' ? null : new Date().toISOString()},
        'Post marked ' + status.replaceAll('_', ' ') + '.');
    }
  };
}
$('retry-review').onclick = () => {
  const pending = failedReviews.get(selected);
  if (pending) saveStatus(selected, pending.patch, pending.message);
};
function saveNote() {
  if (!active()) return;
  $('note-status').textContent = 'Saving note…';
  $('save-note').disabled = true;
  saveReview(selected, {note: $('note').value}, 'Reviewer note saved locally.', ++noteWrite);
}
$('save-note').onclick = saveNote;
$('note').oninput = () => {
  if (!active()) return;
  unsavedNotes.set(selected, $('note').value);
  if (compact.matches) {
    rememberReviewField(active(), 'note');
    $('save-review').disabled = savingStatuses.has(selected);
    $('note-status').textContent = 'Save review to apply your changes.';
  } else saveNote();
};
$('mobile-inspector-back').onclick = () => $('close-inspector').click();
$('mobile-inspector-compare').onclick = () => { if (active()) pinPost(active()); };
$('mobile-inspector-more').onclick = () => { if (active()) openPostActions(active()); };
$('save-review').onclick = async () => {
  const row = active();
  if (!row || savingStatuses.has(row.id)) return;
  const status = mobileStatuses.get(row.id);
  const note = unsavedNotes.get(row.id);
  const patch = {};
  if (status !== undefined) Object.assign(patch, {status, reviewed_at: status === 'unreviewed' ? null : new Date().toISOString()});
  if (note !== undefined) patch.note = note;
  if (!Object.keys(patch).length) return;
  savingStatuses.add(row.id);
  renderInspector(true);
  $('note-status').textContent = 'Saving review…';
  try {
    const baseline = reviewBaselines.get(row.id) || {};
    const expected = Object.fromEntries(Object.keys(patch)
      .filter(key => Object.hasOwn(baseline, key)).map(key => [key, baseline[key]]));
    let updated = await patchRow(row.id, patch, expected);
    if (updated === null) {
      const latest = (await readRows()).find(post => post.id === row.id);
      if (!latest) throw new Error('Missing post.');
      const decisions = status === undefined ? '' : '\nSaved decision: ' + statusText(latest) + '\nYour decision: ' + status.replaceAll('_', ' ');
      const notes = note === undefined ? '' : '\nSaved note: ' + (latest.note || '(empty)') + '\nYour note: ' + (note || '(empty)');
      if (!confirm('This post changed in another tab. Apply your draft over the saved changes?' + decisions + notes)) {
        await refreshRows();
        if (selected === row.id) $('note-status').textContent = 'Another tab updated this review. Your draft is still here.';
        return;
      }
      updated = await patchRow(row.id, patch, Object.fromEntries(Object.keys(expected).map(key => [key, latest[key]])));
      if (updated === null) {
        if (selected === row.id) $('note-status').textContent = 'The review changed again. Your draft is still here.';
        return;
      }
    }
    if (!updated) throw new Error('Missing post.');
    if (mobileStatuses.get(row.id) === status) {
      mobileStatuses.delete(row.id);
      delete baseline.status;
      delete baseline.reviewed_at;
    }
    if (unsavedNotes.get(row.id) === note) {
      unsavedNotes.delete(row.id);
      delete baseline.note;
    } else if (note !== undefined) baseline.note = updated.note;
    if (!Object.keys(baseline).length) reviewBaselines.delete(row.id);
    await refreshRows();
    if (selected === row.id) $('note-status').textContent = 'Review saved locally.';
    haptic();
    announce('Review saved locally.', true);
  } catch {
    if (selected === row.id) $('note-status').textContent = 'Could not save. Try Save review again.';
    haptic();
  } finally {
    savingStatuses.delete(row.id);
    renderInspector(true);
  }
};
$('open-rule').onclick = () => open('rule-dialog');

async function preview(body) {
  const version = ++importVersion;
  pendingImport = body;
  validCount = 0;
  stagedImport = undefined;
  setBusy($('score-import'), false);
  $('preview').replaceChildren();
  $('error-details').hidden = true;
  $('class-preview').hidden = true;
  $('class-preview').classList.remove('is-scoring');
  $('score-import').disabled = $('add-import').disabled = true;
  $('import-status').textContent = 'Checking CSV…';
  try {
    const result = await request('/api/preview' + strictQuery(), body);
    if (version !== importVersion) return;
    validCount = result.valid;
    $('file').setAttribute('aria-invalid', String(!validCount && Boolean(result.errors.length)));
    const skipped = result.errors.filter(issue => issue.skipped).length;
    $('import-status').textContent = result.detected + ' rows · ' + result.valid + ' valid · ' + (result.errors.length - skipped) + ' invalid · ' + skipped + ' skipped.';
    if ($('strict').checked && result.errors.length) $('import-status').textContent += ' Strict mode blocked this batch.';
    $('row-errors').replaceChildren(...result.errors.map(issue => node('li', 'Row ' + issue.row + ' · ' + issue.reason)));
    $('error-details').hidden = !result.errors.length;
    $('preview').append(...result.posts.map(row => node('li', row.platform + ' · ' + row.author + ' · ' + row.text)));
    $('score-import').disabled = !result.valid;
    $('import-next').textContent = result.valid ? 'Score valid rows to enable Add to inbox.' : 'Choose a CSV with valid rows.';

  } catch (error) {
    if (version === importVersion) {
      $('file').setAttribute('aria-invalid', 'true');
      $('import-status').textContent = error.message;
    }
  }
}
const strictQuery = () => $('strict').checked ? '?strict=1' : '';
$('strict').onchange = () => { if (pendingImport) preview(pendingImport); };
$('open-import').onclick = $('floating-import').onclick = () => {
  open('import-dialog');
  $('file').click();
};
$('pick-file').onclick = () => $('file').click();
let sourceSelection = 0;
$('file').onchange = () => {
  const [file] = $('file').files;
  if (!file) return;
  sourceSelection++;
  if (!file.name.toLowerCase().endsWith('.csv')) {
    importVersion++;
    pendingImport = stagedImport = undefined;
    validCount = 0;
    setBusy($('score-import'), false);
    $('score-import').disabled = $('add-import').disabled = true;
    $('preview').replaceChildren();
    $('class-preview').hidden = $('error-details').hidden = true;
    $('file').setAttribute('aria-invalid', 'true');
    $('import-status').textContent = 'Choose a .csv file or preview the configured example.';
    return;
  }
  preview(file);
};
$('example').onclick = $('empty-example').onclick = async () => {
  const selection = ++sourceSelection;
  open('import-dialog');
  try {
    const response = await fetch('/posts.csv');
    if (!response.ok) throw new Error('Example CSV unavailable.');
    const body = await response.blob();
    if (selection !== sourceSelection) return;
    $('file').value = '';
    await preview(body);
  } catch (error) {
    if (selection === sourceSelection) $('import-status').textContent = error.message;
  }
};
$('score-import').onclick = async () => {
  if (!pendingImport || !validCount) return;
  const version = importVersion;
  setBusy($('score-import'), true, 'Scoring posts…');
  $('class-preview').hidden = false;
  $('class-preview').classList.add('is-scoring');
  $('class-preview').textContent = 'Scoring ' + validCount.toLocaleString() + ' valid posts on the server…';
  try {
    const prepared = await request('/api/prepare' + strictQuery(), pendingImport);
    if (version !== importVersion) return;
    const result = {posts: []};
    const covered = prepared.posts;
    for (let offset = 0; offset < covered.length; offset += 250) {
      const batch = covered.slice(offset, offset + 250);
      let scored;
      try { scored = await request('/api/import', scoringCSV(batch)); }
      catch (error) {
        throw new Error('Could not score posts ' + (offset + 1) + '–' + (offset + batch.length) +
          ' (' + batch[0].post_id + ' to ' + batch.at(-1).post_id + '). ' + error.message);
      }
      if (version !== importVersion) return;
      if (scored.posts.length !== batch.length || !scored.model_id || (result.model_id && result.model_id !== scored.model_id)) {
        throw new Error('The scoring batch changed or returned incomplete records.');
      }
      result.model_id = scored.model_id;
      result.benchmark_source = scored.benchmark_source;
      result.posts.push(...scored.posts);
      $('class-preview').textContent = result.posts.length.toLocaleString() + ' / ' + covered.length.toLocaleString() + ' posts scored.';
    }
    if (!result.posts.length) throw new Error('No valid posts are available to score.');
    $('import-next').textContent = 'Add the scored posts to the inbox. Existing IDs retain their reviews.';
    stagedImport = result;
    const c = balance(stagedImport.posts);
    $('class-preview').textContent = `Scored preview · ${c.negative} negative · ${c.neutral} neutral · ${c.positive} positive · ${c.abstained} abstained.`;
    const counts = tierOrder.map(tier => tier + ': ' + stagedImport.posts.filter(row => row.tier === tier).length);
    $('class-preview').textContent += ' ' + counts.join(' · ') + '. Checkpoint ' + result.model_id;
    $('add-import').disabled = !storageAvailable || !stagedImport.posts.length;
  } catch (error) {
    if (version !== importVersion) return;
    $('class-preview').textContent = error.message + ' Retry scoring when ready.';
  } finally {
    if (version === importVersion) {
      $('class-preview').classList.remove('is-scoring');
      setBusy($('score-import'), false);
    }
  }
};
$('add-import').onclick = async () => {
  if (!stagedImport || !storageAvailable) return;
  const batch = stagedImport;
  const version = importVersion;
  setBusy($('add-import'), true, 'Adding posts…');
  $('file').disabled = true;
  try {
    const added = await addRows(batch.posts.map(row => ({
      ...row, id: crypto.randomUUID(), status: 'unreviewed', note: '', reviewed_at: null, modelId: batch.model_id,
      source: batch.benchmark_source || '',
    })));
    if (version === importVersion) stagedImport = undefined;
    filter = 'All posts';
    $('filters').querySelector('input').checked = true;
    $('search').value = '';
    pageIndex = 0;
    await refreshRows();
    $('import-dialog').close();
    $('queue').focus();
    $('rows').classList.remove('importing');
    if (added) requestAnimationFrame(() => $('rows').classList.add('importing'));
    announce(`${added} posts imported · ${batch.posts.length - added} already in the inbox.`, true);
  } catch {
    $('class-preview').textContent = 'Browser storage could not commit this batch. The saved inbox was not overwritten.';
    if (version === importVersion) $('add-import').disabled = false;
  } finally {
    $('file').disabled = false;
    setBusy($('add-import'), false);
    $('add-import').disabled = !stagedImport;
  }
};
function renderExport(rows) {
  const count = rows.filter(reviewed).length;
  const unreviewed = rows.length - count;
  $('export-guidance').textContent = !rows.length ? 'Import posts from the inbox before exporting.' : !count && $('export-scope').value === 'reviewed' ? 'Review a post or export all posts.' : '';
  $('export-summary').textContent = count + ' reviewed · ' + unreviewed + ' unreviewed';
  $('export-warning').hidden = !unreviewed || $('export-scope').value === 'reviewed';
  $('export-warning').textContent = 'This download includes unreviewed posts.';
  const unavailable = !($('export-scope').value === 'reviewed' ? count : rows.length);
  for (const id of ['download', 'download-workbook']) $(id).disabled = unavailable || $(id).getAttribute('aria-busy') === 'true';
}
$('export-columns').textContent = columns.join(', ');
$('export-scope').onchange = () => renderExport(items);
$('export').onclick = () => navigate('/export');
async function downloadReviews(button, workbook) {
  if ($('download').getAttribute('aria-busy') === 'true' || $('download-workbook').getAttribute('aria-busy') === 'true') return;
  const scope = $('export-scope').value;
  setBusy(button, true, 'Exporting…');
  try {
    const snapshot = await readRows();
    const rows = scope === 'reviewed' ? snapshot.filter(reviewed) : snapshot;
    if (!rows.length) { renderExport(snapshot); return; }
    let data;
    if (workbook) {
      const response = await fetch('/api/review-workbook', {method: 'POST', body: JSON.stringify(reviewRecords(rows))});
      if (!response.ok) throw new Error((await response.json()).error);
      data = await response.blob();
    } else {
      data = new Blob([reviewCSV(rows)], {type: 'text/csv;charset=utf-8'});
    }
    const url = URL.createObjectURL(data);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'social-media-inbox-sorter-review.' + (workbook ? 'xlsx' : 'csv');
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('export-status').textContent = 'Downloaded ' + rows.length + ' rows · ' + anchor.download;
  } catch (error) { $('export-status').textContent = 'Download failed. ' + error.message; }
  finally { setBusy(button, false); renderExport(items); }
}
$('download').onclick = event => downloadReviews(event.currentTarget, false);
$('download-workbook').onclick = event => downloadReviews(event.currentTarget, true);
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
let comparisonReady = false;
function renderCompare() {
  postText($('pinned-text'), pinned?.text || 'Pin a post from the inspector.');
  $('pinned-label').textContent = pinned ? pinned.prediction?.label || 'Abstained · No recognised vocabulary' : '';
  $('unpin').disabled = !pinned;
  $('swap-posts').disabled = !pinned || !items.some(row => row.id === current?.rowId);
  $('use-selected').disabled = !active();
  const target = $('compare-results');
  target.replaceChildren();
  if (!current || compact.matches && !comparisonReady) return;
  target.append(node('p', 'Current prediction: ' + (current.prediction?.label || 'Abstained · No recognised vocabulary')));
  if (!pinned) return;
  if (pinned.modelId !== current.modelId) {
    target.append(node('p', 'The current text and pinned post use different checkpoints. Pin a post scored with the current checkpoint to compare.', 'warning'));
    return;
  }
  if (!pinned.prediction || !current.prediction) return;
  const before = pinned.prediction.model_scores, after = current.prediction.model_scores;
  const delta = value => (value > 0 ? '+' : '') + points(value);
  target.append(node('p', (pinned.prediction.label === current.prediction.label ? 'Label unchanged' : 'Label changed') +
    ' · Leading margin ' + points(margin(pinned.prediction)) + ' → ' + points(margin(current.prediction)) +
    ' (' + delta(margin(current.prediction) - margin(pinned.prediction)) + ')'),
    benchmarkTable(table(['Class', 'Pinned', 'Current', 'Change'], classes.map(name => [name, percent(before[name]), percent(after[name]), delta(after[name] - before[name])])), 'Class score comparison'));
}
function comparePostLabel(row) {
  const preview = row.text.trim().replace(/\s+/g, ' ');
  const characters = [...preview];
  const excerpt = characters.length > 48 ? characters.slice(0, 48).join('') + '…' : preview;
  return [row.platform, row.author === 'Dataset participant' ? '' : row.author, excerpt].filter(Boolean).join(' · ');
}
function openCompare() {
  $('compare-guidance').textContent = items.length < 2 ? 'Import two posts to compare saved scores, or analyse a draft below.' : 'Choose two saved posts or score a draft.';
  for (const id of ['first-post', 'second-post']) {
    $(id).replaceChildren(new Option('Choose a post', ''), ...items.map(row =>
      new Option(comparePostLabel(row), row.id)));
  }
  $('first-post').value = pinned?.id || '';
  $('second-post').value = current?.rowId || '';
  renderCompare();
  open('compare-dialog');
}
$('first-post').onchange = () => {
  comparisonReady = false;
  pinned = items.find(row => row.id === $('first-post').value);
  saveView('pinned', pinned);
  renderCompare();
};
$('second-post').onchange = () => {
  const row = items.find(item => item.id === $('second-post').value);
  analysisVersion++;
  comparisonReady = false;
  if (!row) { current = undefined; $('compare-status').textContent = ''; renderCompare(); return; }
  $('compare-text').value = row.text;
  $('compare-status').textContent = compact.matches ? 'Saved post selected. Tap Compare to see the result.' : 'Showing saved class scores.';
  current = {prediction: row.prediction, modelId: row.modelId, rowId: row.id};
  renderCompare();
};
$('pin').onclick = () => { if (active()) pinPost(active()); };
$('unpin').onclick = () => { pinned = undefined; $('first-post').value = ''; saveView('pinned', undefined); renderQueue(); renderCompare(); };
$('use-selected').onclick = () => {
  const row = active();
  if (!row) return;
  $('compare-text').value = row.text;
  $('compare-text').dispatchEvent(new Event('input'));
  $('compare-text').focus();
};
$('compare-text').oninput = () => { analysisVersion++; current = undefined; $('second-post').value = ''; $('compare-status').textContent = ''; renderCompare(); };
$('mobile-compare').onclick = () => {
  if (current?.rowId) {
    comparisonReady = true;
    $('compare-status').textContent = 'Showing saved class scores.';
    renderCompare();
    $('compare-results').scrollIntoView({block: 'nearest'});
    return;
  }
  $('compare-form').requestSubmit();
};
$('swap-posts').onclick = () => {
  const second = items.find(row => row.id === current?.rowId);
  if (!pinned || !second) return;
  const first = pinned;
  pinned = second;
  saveView('pinned', pinned);
  $('first-post').value = second.id;
  $('second-post').value = first.id;
  $('second-post').dispatchEvent(new Event('change'));
};
$('clear-comparison').onclick = () => {
  pinned = current = undefined;
  comparisonReady = false;
  analysisVersion++;
  saveView('pinned', undefined);
  for (const id of ['first-post', 'second-post', 'compare-text']) $(id).value = '';
  $('compare-status').textContent = 'Comparison cleared.';
  renderCompare();
};
$('compare-form').onsubmit = async event => {
  event.preventDefault();
  const text = $('compare-text').value;
  if (!text.trim()) { $('compare-status').textContent = 'Enter a post to analyse.'; return; }
  const version = ++analysisVersion;
  setBusy($('compare-submit'), true, 'Analysing…');
  setBusy($('mobile-compare'), true, 'Comparing…');
  $('compare-status').textContent = 'Analysing text…';
  try {
    const prediction = await request('/api/predict', text);
    if (version !== analysisVersion) return;
    if (!prediction.model_id) throw new Error('The prediction response is missing its checkpoint identifier.');
    current = {prediction, modelId: prediction.model_id};
    comparisonReady = true;
    $('compare-status').textContent = 'Analysis complete.';
  } catch (error) {
    if (version !== analysisVersion) return;
    current = undefined;
    $('compare-status').textContent = error.message.includes('training vocabulary') ? 'No recognised vocabulary.' : error.message;
  } finally {
    setBusy($('compare-submit'), false);
    setBusy($('mobile-compare'), false);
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
  const details = node('details', '', 'benchmark-disclosure');
  details.append(node('summary', 'Confusion matrix'),
    node('p', 'Rows are actual classes. Recall is the share of each class classified correctly.', 'muted'),
    benchmarkTable(matrix, 'Confusion matrix table'));
  target.append(benchmarkTable(ranking, 'Model metrics'), details);
}
function benchmarkTable(content, label) {
  const wrap = node('div', '', 'scroll');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', label);
  wrap.append(content);
  return wrap;
}
function drawTransfer(target, transfer, checkpoint) {
  const matched = transfer.checkpoint_sha256 === checkpoint;
  const summary = matched
    ? 'These cohorts were scored with the loaded checkpoint.'
    : 'These cohorts were scored with the archived rerun checkpoint. Its identifier differs from the current session.';
  const cohorts = table(['Cohort', 'Scored / eligible', 'Macro recall', 'Macro-F1'], transfer.cohorts.map(row => [
    row.name, row.scored.toLocaleString() + ' / ' + row.eligible.toLocaleString(),
    percent(row.macro_recall), percent(row.macro_f1),
  ]));
  const source = node('a', 'Full transfer results and input hashes');
  source.href = 'https://github.com/Khushx11/SocialMediaInboxSorter/blob/main/research/benchmark/transfer-rerun.json';
  target.append(node('p', summary),
    benchmarkTable(cohorts, 'External cohort metrics'),
    node('p', 'Metrics are calculated on scored posts. Each cohort uses its own publisher labels or label mapping. Independent human-adjudicated evaluation remains pending.'), source);
}
async function openBenchmark() {
  open('benchmark-dialog');
  const area = $('benchmark-content');
  area.replaceChildren(node('p', 'Loading evaluation…'));
  let committed;
  try { committed = await request('/benchmark.json'); }
  catch (error) { area.replaceChildren(node('p', error.message)); return; }
  try { session = await request('/api/session'); }
  catch { session = undefined; }
  const report = session?.evaluation;
  const loaded = node('section', '', 'benchmark-section');
  loaded.append(node('h3', 'Loaded checkpoint'), node('p', session?.checkpoint || 'Checkpoint unavailable'));
  if (session?.model_id || report?.source) {
    const provenance = node('details', '', 'benchmark-disclosure');
    provenance.append(node('summary', 'Checkpoint details'));
    if (session?.model_id) provenance.append(node('p', session.model_id, 'mono'));
    if (report?.source) {
      const source = node('a', 'Loaded evaluation source');
      source.href = report.source;
      provenance.append(source);
    }
    loaded.append(provenance);
  }
  if (report) drawReport(loaded, report);
  else loaded.append(node('p', 'No evaluation record attached.'));
  const archive = node('section', '', 'benchmark-section');
  archive.append(node('h3', 'Committed TweetEval benchmark'));
  const source = node('a', 'Committed TweetEval source');
  source.href = committed.source;
  archive.append(source);
  drawReport(archive, committed);
  const neutralIndex = committed.class_order.indexOf('neutral');
  const negativeIndex = committed.class_order.indexOf('negative');
  const historic = committed.logistic_regression;
  archive.append(node('p', `Published test split: ${committed.split_sizes.test.toLocaleString()} posts, including ${historic.class_metrics.neutral.support.toLocaleString()} neutral. Logistic regression classified ${historic.confusion_matrix[neutralIndex][negativeIndex].toLocaleString()} actual neutral posts as negative.`, 'muted'));
  area.replaceChildren(loaded);
  if (report?.dataset === committed.dataset && report.logistic_regression.macro_recall !== historic.macro_recall) {
    const difference = (Math.abs(report.logistic_regression.macro_recall - historic.macro_recall) * 100).toFixed(2);
    area.append(node('p', `Loaded and committed results differ · ${percent(report.logistic_regression.macro_recall)} versus ${percent(historic.macro_recall)} macro recall. Difference: ${difference} percentage points. The reason for this difference remains unverified.`, 'warning'));
  }
  area.append(archive);
  if (committed.external_transfer) {
    const external = node('section', '', 'benchmark-section');
    external.append(node('h3', 'External cohort evaluation'));
    drawTransfer(external, committed.external_transfer, session?.model_id);
    area.append(external);
  }
}
$('inspect-benchmark').onclick = () => navigate('/benchmark');
function moveTabIndicator() {
  if (!compact.matches) return;
  const nav = document.querySelector('.workspace-nav');
  const tab = nav.querySelector('[aria-current=page]') || nav.querySelector('a[href="/inbox"]');
  const bounds = tab.getBoundingClientRect();
  nav.style.setProperty('--tab-indicator-x', bounds.left + bounds.width / 2 - nav.getBoundingClientRect().left - 28 + 'px');
}
window.addEventListener('resize', moveTabIndicator);
function updateLocation(path, push = true) {
  if (push && location.pathname !== path) history.pushState({}, '', path + currentQuery());
  for (const link of document.querySelectorAll('.masthead nav a, .workspace-nav a')) {
    if (link.pathname === location.pathname && (link.id !== 'inspect-nav' || location.pathname.startsWith('/post/'))) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  moveTabIndicator();
}
function navigate(path, push = true) {
  for (const dialog of document.querySelectorAll('dialog[open]:not(#import-dialog):not(#rule-dialog)')) dialog.close();
  updateLocation(path, push);
  if (path === '/compare') openCompare();
  else if (path === '/benchmark') openBenchmark();
  else if (path === '/export') { renderExport(items); open('export-dialog'); }
  else if (path === '/limitations') open('limitations-dialog');
  else if (path.startsWith('/post/')) {
    const row = items.find(item => '/post/' + encodeURIComponent(postId(item)) === path);
    if (row) {
      selected = row.id;
      saveView('selected', selected);
      render();
      $('inspector-title').focus({preventScroll: true});
    } else {
      selected = undefined;
      updateLocation('/inbox');
      render();
      announce('Post unavailable in this browser. Choose another post from the inbox.');
      $('queue').focus();
    }
  } else if (selected) {
    selected = undefined;
    saveView('selected', undefined);
    render();
  }
}
document.addEventListener('click', event => {
  const link = event.target.closest('[data-route]');
  if (link?.getAttribute('aria-disabled') === 'true') { event.preventDefault(); return; }
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (compact.matches && link.closest('.workspace-nav')) haptic();
  navigate(link.pathname);
});
for (const [id, route] of [['compare-dialog','/compare'], ['benchmark-dialog','/benchmark'], ['export-dialog','/export'], ['limitations-dialog','/limitations']]) {
  $(id).addEventListener('close', () => {
    if (!$(id).open && location.pathname === route) updateLocation(active() ? '/post/' + encodeURIComponent(postId(active())) : '/inbox');
  });
}
window.addEventListener('popstate', () => {
  restoreQuery();
  pageIndex = 0;
  navigate(location.pathname, false);
  renderQueue();
});
$('reset').onclick = async () => {
  if (!confirm('Clear the local inbox, review notes and comparison pin for this browser?')) return;
  try {
    await resetRows();
    selected = pinned = current = undefined;
    unsavedNotes.clear();
    mobileStatuses.clear();
    reviewBaselines.clear();
    failedReviews.clear();
    await refreshRows();
    navigate('/inbox');
    announce('Local review data cleared.');
  } catch { writeFailure(); }
};
$('retry').onclick = () => location.reload();
async function loadDemo() {
  const exampleId = session.example_id;
  if (await getView('example-reset') || await getView(exampleId)) return;
  if (items.length) {
    await seedExample(exampleId, []);
    return;
  }
  const response = await fetch('/posts.csv');
  if (!response.ok) throw new Error('Could not load the example CSV.');
  const result = await request('/api/import', await response.blob());
  await seedExample(exampleId, result.posts.map(row => ({
    ...row, id: crypto.randomUUID(), status: 'unreviewed', note: '', reviewed_at: null,
    modelId: result.model_id, source: result.benchmark_source || '',
  })));
  items = await readRows();
}
(async function start() {
  try {
    [items, selected, pinned] = await Promise.all([readRows(), getView('selected'), getView('pinned')]);
    storageAvailable = true;
    if (stagedImport?.posts.length) $('add-import').disabled = false;
  } catch { announce('Browser storage is unavailable. The inbox cannot save imports or reviews.'); }
  try {
    session = await request('/api/session');
    $('example').hidden = $('empty-example').hidden = !session.example_available;
    if (storageAvailable && session.example_available) await loadDemo();
    if (items.some(row => row.modelId !== session.model_id)) {
      announce('Some posts were scored with an earlier checkpoint. Their original scores and identifiers are retained.');
    }
  } catch (error) {
    $('retry').hidden = false;
    announce(error.message + ' Open Limitations to retry.');
  }
  $('loading').hidden = true;
  renderSummary();
  restoreQuery();
  renderQueue(true);
  renderInspector();
  if (location.pathname !== '/inbox') navigate(location.pathname, false);
  else updateLocation('/inbox', false);
  if (compact.matches && active()) $('inspector-title').focus();
})();
