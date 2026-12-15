/**
 * イベントログ → 画面状態への投影（projection）。
 * イベントは append-only なので、状態は常にログを畳み込んで作る。
 * これにより「初答は上書きできない／訂正は別版」（FR-04-004）が構造的に保証される。
 */

/** 操作中の生徒。同梱モック39人＋本人1人＝40人になるよう、この生徒のモック行は集計から除外する */
export const SELF_ID = 'stu-2d-040'

/** §4.1 の標準50分フロー */
export const PHASES = [
  { id: 'paper_predict', label: '紙・知覚予測', minutes: 5 },
  { id: 'listen_paper', label: '音声提示と紙メモ', minutes: 7 },
  { id: 'input', label: '構造化入力', minutes: 4 },
  { id: 'aggregate', label: '決定論的集計', minutes: 2 },
  { id: 'paper_contrast', label: '紙で弁別再考', minutes: 6 },
  { id: 'speak', label: '発話・人間聴取', minutes: 12 },
  { id: 'feedback', label: '結果返却と再発話', minutes: 7 },
  { id: 'paper_reintegrate', label: '紙で再統合', minutes: 5 },
  { id: 'closing', label: '終了処理', minutes: 2 },
]

export const PHASE_ORDER = PHASES.map((p) => p.id)
export const phaseIndex = (id) => PHASE_ORDER.indexOf(id)

export const EVENT = {
  PHASE_SET: 'session.phase_set',
  PERCEPTION_LOCKED: 'perception.locked',
  PERCEPTION_REVISED: 'perception.revised',
  INTENT_LOCKED: 'speaking.intent_locked',
  SPEAKING_SUBMITTED: 'speaking.submitted',
  STRATEGY_CHOSEN: 'speaking.strategy_chosen',
  LISTENER_JUDGED: 'listener.judged',
  REINTEGRATION: 'reintegration.saved',
  TRANSFER_RESULT: 'transfer.result',
  REVIEW_DECIDED: 'human_review.decided',
  AUDIO_DELETED: 'audio.deleted_by_teacher',
  PLAYBACK_RATE_USED: 'support.playback_rate_used',
}

/**
 * @param {object[]} events
 * @param {object} session sessions.json の1件
 */
export function project(events, session) {
  const state = {
    selfId: SELF_ID,
    phase: session.status || PHASE_ORDER[0],
    phaseChangedAt: session.paper_lock_at ? Date.parse(session.paper_lock_at) : null,

    /** 初答。stimulus_id → 記録（最初の1件のみ採用＝上書き不可） */
    perception: {},
    /** 訂正。stimulus_id → 記録[]（version 昇順で append） */
    perceptionRevisions: {},

    /** 発話。attempt_no → { intent_card_id, target_key, locked_at } */
    intent: {},
    /** 提出済み発話。attempt_no → 記録 */
    speaking: {},
    /** 再発話前に選んだ修正方略。attempt_no → strategy_tag */
    strategy: {},

    /** 聞き手としての回答。speaking_attempt_id → 記録 */
    judged: {},

    /** 紙で再統合の記録 */
    reintegration: null,
    /** 遅延転移。stimulus_id → 記録 */
    transfer: {},
    /** 教員の候補判定。key → { decision, at, note } の配列（履歴保持 FR-04-014） */
    reviews: {},
    /** 教員が即時削除した録音 */
    deletedAudio: new Set(),
    /** 支援操作（再生速度変更）の利用ログ */
    supportLog: [],
  }

  for (const e of events) {
    const p = e.payload || {}
    switch (e.type) {
      case EVENT.PHASE_SET:
        state.phase = p.phase
        state.phaseChangedAt = Date.parse(e.at)
        break
      case EVENT.PERCEPTION_LOCKED:
        // 先勝ち。二度目以降は無視する＝初答は上書きできない
        if (!state.perception[p.stimulus_id]) state.perception[p.stimulus_id] = p
        break
      case EVENT.PERCEPTION_REVISED:
        if (!state.perceptionRevisions[p.stimulus_id]) state.perceptionRevisions[p.stimulus_id] = []
        state.perceptionRevisions[p.stimulus_id].push(p)
        break
      case EVENT.INTENT_LOCKED:
        // 録音開始後は変更不可（FR-04-007）。先勝ちで固定する
        if (!state.intent[p.attempt_no]) state.intent[p.attempt_no] = p
        break
      case EVENT.SPEAKING_SUBMITTED:
        if (!state.speaking[p.attempt_no]) state.speaking[p.attempt_no] = p
        break
      case EVENT.STRATEGY_CHOSEN:
        state.strategy[p.attempt_no] = p.strategy_tag
        break
      case EVENT.LISTENER_JUDGED:
        if (!state.judged[p.speaking_attempt_id]) state.judged[p.speaking_attempt_id] = p
        break
      case EVENT.REINTEGRATION:
        state.reintegration = p
        break
      case EVENT.TRANSFER_RESULT:
        state.transfer[p.stimulus_id] = p
        break
      case EVENT.REVIEW_DECIDED:
        if (!state.reviews[p.key]) state.reviews[p.key] = []
        state.reviews[p.key].push({ ...p, at: e.at })
        break
      case EVENT.AUDIO_DELETED:
        state.deletedAudio.add(p.speaking_attempt_id)
        break
      case EVENT.PLAYBACK_RATE_USED:
        state.supportLog.push({ ...p, at: e.at })
        break
      default:
        break
    }
  }

  return state
}

export function lockedCount(state, stimulusIds) {
  return stimulusIds.filter((id) => state.perception[id]).length
}

export function allLocked(state, stimulusIds) {
  return stimulusIds.every((id) => state.perception[id])
}

/**
 * フェーズゲート（C3）。「今このビューを開いてよいか」と「開けない理由」を1か所で決める。
 * サイドナビ・ボトムタブ・本文の3か所が同じ判定を使う。
 */
export function viewGate(viewId, { role, phase, state, stimulusIds, assignedCount }) {
  if (role === 'teacher') return { allowed: true, reason: '' }
  const pi = phaseIndex(phase)

  switch (viewId) {
    case 'perception':
      if (pi < phaseIndex('input'))
        return {
          allowed: false,
          reason: '紙で予測と聞き取りメモを終えるまで開きません。先生が「構造化入力」に切り替えると開きます',
        }
      return { allowed: true, reason: '' }

    case 'speak':
      if (!allLocked(state, stimulusIds))
        return {
          allowed: false,
          reason: `${stimulusIds.length}件すべての初答を確定すると開きます（現在 ${lockedCount(state, stimulusIds)}件）`,
        }
      if (pi < phaseIndex('speak'))
        return { allowed: false, reason: '先生が「発話・人間聴取」に切り替えると開きます' }
      return { allowed: true, reason: '' }

    case 'listen':
      if (pi < phaseIndex('speak'))
        return { allowed: false, reason: '先生が「発話・人間聴取」に切り替えると開きます' }
      if (!assignedCount)
        return { allowed: false, reason: 'あなたに割り当てられた発話がありません' }
      return { allowed: true, reason: '' }

    case 'result':
      if (!state.speaking[1])
        return { allowed: false, reason: '1回目の発話を提出すると開きます' }
      if (pi < phaseIndex('feedback'))
        return { allowed: false, reason: '先生が「結果返却」に切り替えると開きます' }
      return { allowed: true, reason: '' }

    case 'reintegrate':
      if (pi < phaseIndex('paper_reintegrate'))
        return { allowed: false, reason: '先生が「紙で再統合」に切り替えると開きます' }
      return { allowed: true, reason: '' }

    case 'privacy':
    case 'record':
      return { allowed: true, reason: '' }

    default:
      return { allowed: true, reason: '' }
  }
}
