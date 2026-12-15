/**
 * append-only なイベントログ（C5 永続化）。
 * 「上書きしない・消さない」ことで初答ロックの不可逆性（FR-04-004 / §14-1）を構造的に担保する。
 * UI から直接 localStorage を触らない。サーバ移行時はこのモジュールだけ差し替える。
 */

const KEY = 'pin04.eventlog.v1'
const CLOCK_KEY = 'pin04.simclock.v1'

function readRaw() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeRaw(events) {
  try {
    localStorage.setItem(KEY, JSON.stringify(events))
  } catch {
    /* 容量超過・プライベートモード等。UI は落とさない */
  }
}

export function loadEvents() {
  return readRaw()
}

/**
 * イベントを1件追記する。既存要素は決して書き換えない。
 * @returns {object[]} 追記後の全イベント
 */
export function appendEvent(type, payload) {
  const events = readRaw()
  const next = events.concat({
    seq: events.length + 1,
    type,
    at: new Date().toISOString(),
    payload,
  })
  writeRaw(next)
  return next
}

export function resetEvents() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* noop */
  }
  return []
}

/* ------------------------------------------------------------------ */
/* 日付シミュレーション（教材データ等/README.md §2.1）                 */
/* 遅延課題（3/14/28日）と音声7日削除の到来を手元で確認するための開発用 */
/* ------------------------------------------------------------------ */

export function loadDayOffset() {
  try {
    return Number(localStorage.getItem(CLOCK_KEY) || 0) || 0
  } catch {
    return 0
  }
}

export function saveDayOffset(days) {
  try {
    localStorage.setItem(CLOCK_KEY, String(days))
  } catch {
    /* noop */
  }
  return days
}
