/**
 * 聞き手割当（FR-04-006 / FR-04-011 / §8 検証規則）。
 *
 * 本来はサーバが 40台の端末をまたいで割り当てる。ここでは同梱モック40人を母集団として
 * **決定論的に**同じ結果を再現する（教材データ等/README.md §2.1）。
 * アルゴリズムは純関数なので、サーバ移行時にそのまま移せる。
 *
 * 保証すること:
 * - 発話者と聞き手は同一人物にしない
 * - 同一発話に同一聞き手が重複しない
 * - 初回（attempt_no=1）と再発話（attempt_no=2）で聞き手集合が交わらない
 */

export const LISTENERS_PER_ATTEMPT = 3

/**
 * @param {number} speakerIndex students 配列内の話者の位置
 * @param {number} attemptNo 1 or 2
 * @param {number} total 生徒数
 * @param {number} n 割り当てる人数
 * @returns {number[]} 聞き手の index 配列
 */
export function listenerIndexes(speakerIndex, attemptNo, total, n = LISTENERS_PER_ATTEMPT) {
  const out = []
  const offsetBase = attemptNo === 1 ? 1 : 17
  let k = 0
  while (out.length < n && k < total * 2) {
    const idx = (speakerIndex + offsetBase + k * 3) % total
    if (idx !== speakerIndex && !out.includes(idx)) out.push(idx)
    k += 1
  }
  return out
}

/** 話者 student_id → 聞き手 student_id[] */
export function listenersFor(students, speakerId, attemptNo, n = LISTENERS_PER_ATTEMPT) {
  const si = students.findIndex((s) => s.id === speakerId)
  if (si < 0) return []
  return listenerIndexes(si, attemptNo, students.length, n).map((i) => students[i].id)
}

/** 自分が聞き手として割り当てられた発話（話者index）を逆引きする */
export function attemptsAssignedTo(students, listenerId, attemptNo) {
  const li = students.findIndex((s) => s.id === listenerId)
  if (li < 0) return []
  const out = []
  for (let si = 0; si < students.length; si += 1) {
    if (si === li) continue
    if (listenerIndexes(si, attemptNo, students.length).includes(li)) out.push(students[si].id)
  }
  return out
}

/** 割当の偏り検査（§10 毎週ジョブ）。聞き手ごとの担当数分布 */
export function assignmentBalance(students) {
  const load = new Map(students.map((s) => [s.id, 0]))
  for (const attemptNo of [1, 2]) {
    for (let si = 0; si < students.length; si += 1) {
      for (const li of listenerIndexes(si, attemptNo, students.length)) {
        load.set(students[li].id, load.get(students[li].id) + 1)
      }
    }
  }
  const values = [...load.values()]
  return {
    min: Math.min(...values),
    max: Math.max(...values),
    mean: values.reduce((a, b) => a + b, 0) / values.length,
    perStudent: students.map((s) => ({ id: s.id, alias: s.random_alias, count: load.get(s.id) })),
  }
}

/* ------------------------------------------------------------------ */
/* 本人の発話に対する聞き手回答の再現                                   */
/* ------------------------------------------------------------------ */

function hash(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0) / 4294967296
}

/**
 * 本人（この端末の生徒）が提出した発話に対する、割り当て3人の回答を決定論的に生成する。
 *
 * サーバがあれば実際の3人の入力が返る。単独端末では再現できないため、
 * 「聞き手ID・発話ID・意図キー」から決まる決定論的な結果で代替する。
 * 同じ発話を何度開いても結果は変わらない。**AIによる発音採点ではない**。
 *
 * @returns {{listener_id, heard_key, confidence_1_4}[]}
 */
export function reproduceJudgments({ listenerIds, attemptKey, targetKey, distractorKey, attemptNo }) {
  return listenerIds.map((listenerId) => {
    const r = hash(`${listenerId}|${attemptKey}|${targetKey}`)
    // 再発話は修正方略の効果を見込んで一致しやすくする（授業の観察と同じ向き）
    const threshold = attemptNo === 2 ? 0.28 : 0.45
    const heard = r > threshold ? targetKey : distractorKey
    const c = hash(`c|${listenerId}|${attemptKey}`)
    const confidence = c < 0.15 ? 1 : c < 0.45 ? 2 : c < 0.82 ? 3 : 4
    return { listener_id: listenerId, heard_key: heard, confidence_1_4: confidence }
  })
}
