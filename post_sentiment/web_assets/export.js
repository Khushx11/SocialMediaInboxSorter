export const columns = ['post_id', 'platform', 'author', 'text', 'created_at', 'sentiment_label',
  'score_negative', 'score_neutral', 'score_positive', 'leading_margin', 'priority', 'priority_reasons',
  'review_status', 'notes', 'reviewed_at', 'checkpoint_id'];
export const reviewed = row => !['New', 'unreviewed'].includes(row.status);
export const postId = row => row.post_id || row.id;
export const createdAt = row => row.created_at || row.timestamp || '';
export const disposition = row => ({New: 'unreviewed', Reviewed: 'reviewed', 'Needs reply': 'needs_reply', 'No action': 'no_action'}[row.status] || row.status);
const tier = {'Review first': 'high', Monitor: 'medium', 'Low priority': 'low'};

function escape(value) {
  const original = String(value ?? '');
  const guarded = typeof value === 'string' && /^(?:[\s\uFEFF]*[=+@\-＝＋＠－]|[\t\r\n])/.test(original)
    ? "'" + original : original;
  return '"' + guarded.replaceAll('"', '""') + '"';
}
export function reviewRecords(rows) {
  const sorted = [...rows].sort((a, b) => postId(a) < postId(b) ? -1 : postId(a) > postId(b) ? 1 : 0);
  return sorted.map(row => [
    postId(row), row.platform, row.author, row.text, createdAt(row), row.prediction?.label,
    row.prediction?.model_scores.negative, row.prediction?.model_scores.neutral, row.prediction?.model_scores.positive,
    row.margin, tier[row.tier], row.reason, disposition(row), row.note, row.reviewed_at, row.modelId,
  ]);
}
export function reviewCSV(rows) {
  return '\uFEFF' + [columns.join(','), ...reviewRecords(rows).map(row => row.map(escape).join(','))].join('\r\n') + '\r\n';
}

const inputs = ['post_id', 'platform', 'author', 'text', 'created_at', 'url', 'language', 'source_label'];
export function scoringCSV(rows) {
  const raw = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
  return [inputs.join(','), ...rows.map(row => inputs.map(key => raw(row[key])).join(','))].join('\r\n');
}
