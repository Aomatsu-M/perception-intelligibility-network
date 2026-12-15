/**
 * 遅延・未知転移（C8 / FR-04-012 / §15）。
 * 3日後・14日後・28日後に、未知話者・未知語・別文脈の刺激を提示する。
 */

export const RESULT_CHOICES = [
  { id: 'ok_unsupported', label: '支援なしで正答', result: 'correct', support_level: 'none' },
  { id: 'ok_supported', label: '支援ありで正答', result: 'correct', support_level: 'supported' },
  { id: 'relapse', label: '同じ混同が再発', result: 'incorrect', support_level: 'none' },
  { id: 'hold', label: '保留（判断できない）', result: 'pending', support_level: 'none' },
]

export const DELAY_LABEL = { 3: '3日後', 14: '14日後', 28: '28日後' }

export function todayIso(dayOffset = 0) {
  const d = new Date()
  d.setDate(d.getDate() + dayOffset)
  return d.toISOString().slice(0, 10)
}

export function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function formatJa(iso) {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-')
  return `${Number(y)}年${Number(m)}月${Number(d)}日`
}

/**
 * 未知刺激から遅延課題キューを作る。
 * @param {object[]} stimuli stimuli.json
 * @param {string} baseDate 授業日（YYYY-MM-DD）
 * @param {string} contrastId 本人が最も混同した対立（そこに絞って出題する）
 */
export function buildTransferQueue(stimuli, baseDate, contrastId) {
  return stimuli
    .filter((s) => s.is_unseen && (!contrastId || s.contrast_id === contrastId))
    .map((s) => ({
      stimulus_id: s.id,
      contrast_id: s.contrast_id,
      delay_days: s.unseen_delay_days,
      due_date: addDays(baseDate, s.unseen_delay_days),
      speaker_code: s.speaker_code,
      context_code: s.context_code,
      completion_state: 'scheduled',
    }))
    .sort((a, b) => a.delay_days - b.delay_days || a.stimulus_id.localeCompare(b.stimulus_id))
}

/**
 * 期限を過ぎた未実施は失敗にせず「繰越」にする（欠席繰越）。
 * 元の due_date を残したまま carried_over フラグを立てる。
 */
export function applyCarryOver(queue, today) {
  return queue.map((q) => {
    if (q.result) return q
    if (q.due_date < today) return { ...q, completion_state: 'carried_over' }
    if (q.due_date <= today) return { ...q, completion_state: 'due' }
    return { ...q, completion_state: 'scheduled' }
  })
}

export function transferSummary(queue) {
  const byDelay = new Map()
  for (const q of queue) {
    if (!byDelay.has(q.delay_days))
      byDelay.set(q.delay_days, {
        delay_days: q.delay_days,
        total: 0,
        okUnsupported: 0,
        okSupported: 0,
        relapse: 0,
        pending: 0,
        carried: 0,
      })
    const e = byDelay.get(q.delay_days)
    e.total += 1
    if (q.result === 'correct' && q.support_level === 'none') e.okUnsupported += 1
    else if (q.result === 'correct') e.okSupported += 1
    else if (q.result === 'incorrect') e.relapse += 1
    else if (q.completion_state === 'carried_over') e.carried += 1
    else e.pending += 1
  }
  return [...byDelay.values()].sort((a, b) => a.delay_days - b.delay_days)
}

/* ------------------------------------------------------------------ */
/* 音声の保持期限（§8 / FR-04-016）                                    */
/* ------------------------------------------------------------------ */

export const RETENTION_MAX_DAYS = 14

/** 録音時刻 + retention 日。管理者設定でも14日を上限とする */
export function expiresAt(recordedIso, retentionDays) {
  const days = Math.min(retentionDays, RETENTION_MAX_DAYS)
  const d = new Date(recordedIso)
  d.setDate(d.getDate() + days)
  return d.toISOString()
}

export function retentionState(expiresIso, todayIsoDate, deleted) {
  if (deleted) return { state: 'deleted', label: '削除済み（証跡のみ）', daysLeft: 0 }
  if (!expiresIso) return { state: 'none', label: '録音なし', daysLeft: null }
  const due = expiresIso.slice(0, 10)
  if (due <= todayIsoDate) return { state: 'deleted', label: '削除済み（証跡のみ）', daysLeft: 0 }
  const ms = Date.parse(`${due}T00:00:00Z`) - Date.parse(`${todayIsoDate}T00:00:00Z`)
  const daysLeft = Math.ceil(ms / 86400000)
  return { state: 'stored', label: `あと${daysLeft}日で自動削除`, daysLeft }
}
