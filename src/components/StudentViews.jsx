import { useMemo, useState } from 'react'
import { CalendarClock, FilePenLine, RotateCcw, Shield, Trash2 } from 'lucide-react'
import { BarChart, EmptyState, Head, Notice, StatusTag } from './ui.jsx'
import { EVENT, SELF_ID } from '../lib/session.js'
import { reproduceJudgments } from '../lib/assign.js'
import {
  DELAY_LABEL,
  RESULT_CHOICES,
  applyCarryOver,
  buildTransferQueue,
  formatJa,
  retentionState,
} from '../lib/transfer.js'

const HEARD_JA = (k) => (k === 'unclear' ? '聞き取れなかった' : k)

/* ================================================================== */
/* 6. 生徒・結果（受入基準2）                                          */
/*    「正解率」ではなく「3人中何人に何と伝わったか」だけを出す。       */
/*    AI発音点・ネイティブらしさは一切表示しない（FR-04-009 / §7.3）。 */
/* ================================================================== */

export function StudentResult({ state, listenersByAttempt, intentCards, strategyTags, setView }) {
  const rows = [1, 2]
    .filter((n) => state.speaking[n])
    .map((n) => {
      const sa = state.speaking[n]
      const card = intentCards.find((c) => c.id === sa.intent_card_id)
      const judgments = reproduceJudgments({
        listenerIds: listenersByAttempt[n] || [],
        attemptKey: `${SELF_ID}-${n}`,
        targetKey: sa.target_key,
        distractorKey: (card && card.distractor_keys[0]) || sa.target_key,
        attemptNo: n,
      })
      const matched = judgments.filter((j) => j.heard_key === sa.target_key).length
      return { n, sa, card, judgments, matched }
    })

  const first = rows.find((r) => r.n === 1)
  const second = rows.find((r) => r.n === 2)

  return (
    <>
      <Head
        eyebrow="INTELLIGIBILITY"
        title="何人に、何として届いたか。"
        text="発音の点数は出しません。匿名の聞き手が実際に受け取った意味と、再発話での差だけを見ます（FR-04-009）。"
      />

      <div className="grid">
        {rows.length === 0 ? (
          <div className="card span12">
            <EmptyState>まだ発話を提出していません。</EmptyState>
          </div>
        ) : (
          rows.map(({ n, sa, judgments, matched }) => {
            const dist = new Map()
            for (const j of judgments) dist.set(j.heard_key, (dist.get(j.heard_key) || 0) + 1)
            return (
              <div className="card span6" key={n}>
                <div className="card-head">
                  <h2>{n} 回目の発話</h2>
                  <StatusTag tone={matched === judgments.length ? 'ok' : 'muted'}>
                    {judgments.length} 人中 {matched} 人に一致
                  </StatusTag>
                </div>
                <p className="muted">
                  あなたの意図: <b lang="en">{sa.target_key}</b>
                  {sa.strategy_tag
                    ? ` ／ 使った方略: ${strategyTags.find((t) => t.id === sa.strategy_tag)?.label_ja}`
                    : ''}
                </p>
                <BarChart
                  rows={[...dist.entries()].map(([k, c]) => ({
                    id: k,
                    label: HEARD_JA(k),
                    count: c,
                    alt: k !== sa.target_key,
                  }))}
                  caption={`${n}回目の発話に対する聞き手${judgments.length}人の回答分布`}
                  unit="人"
                />
                <div className="list">
                  {judgments.map((j, i) => (
                    <div className="row" key={j.listener_id}>
                      <div>
                        <div className="row-title">聞き手 {i + 1}（匿名）</div>
                        <div className="row-sub">確信度 {j.confidence_1_4}</div>
                      </div>
                      <b lang={j.heard_key === 'unclear' ? 'ja' : 'en'}>{HEARD_JA(j.heard_key)}</b>
                    </div>
                  ))}
                </div>
              </div>
            )
          })
        )}

        {first && (
          <div className="card span12">
            <div className="card-head">
              <h2>再発話との差（FR-04-011）</h2>
              <span className="pill">初回と再発話は別の聞き手</span>
            </div>
            {second ? (
              <p className="big-label">
                {first.matched} 人 → {second.matched} 人（
                {second.matched - first.matched >= 0 ? '+' : ''}
                {second.matched - first.matched} 人）
              </p>
            ) : (
              <p className="muted">
                2回目の発話がまだです。紙で修正方略を決めてから「発話する」へ進んでください。
              </p>
            )}
            <p className="muted">
              初回の聞き手と再発話の聞き手は重ならないよう決定論的に割り当てています。
              同じ人が「さっきより良くなった」と思い込んで答える効果を避けるためです。
            </p>
            {!second && (
              <button type="button" className="ghost" onClick={() => setView('speak')}>
                発話する画面へ
              </button>
            )}
          </div>
        )}
      </div>
    </>
  )
}

/* ================================================================== */
/* 紙で再統合（§4.1 最終フェーズ）                                     */
/* ================================================================== */

export function StudentReintegrate({ state, cueTags, strategyTags, contrasts, focusContrastId, append, say }) {
  const saved = state.reintegration
  const [cue, setCue] = useState('')
  const [strategy, setStrategy] = useState('')
  const [note, setNote] = useState('')
  const contrast = contrasts.find((c) => c.id === focusContrastId)

  return (
    <>
      <Head
        eyebrow="RE-INTEGRATION"
        title="紙に、自分の言葉で戻す。"
        text="ここで入力するのは紙に書き終えたことの要約だけです。アプリは仮説も改善案も先に出しません（§7.3）。"
      />

      <div className="grid">
        <div className="card span12">
          <div className="paper-box">
            <div className="paper-icon" aria-hidden="true">
              <FilePenLine />
            </div>
            <b>先に紙で書くこと</b>
            <ol className="paper-todo">
              <li>
                <b>聞き分けの手掛かり</b>
                <span className="row-sub">
                  {contrast ? contrast.listen_cue_ja : ''} — 自分が実際に頼った手掛かりを書く
                </span>
              </li>
              <li>
                <b>伝わらなかったときの原因の仮説</b>
                <span className="row-sub">口の形の説明ではなく、聞き手の回答から考える</span>
              </li>
              <li>
                <b>次に同じ語を言うときの一手</b>
                <span className="row-sub">具体的に1つだけ</span>
              </li>
            </ol>
          </div>
        </div>

        <div className="card span12">
          <div className="card-head">
            <h2>紙の要約を記録する</h2>
            <StatusTag tone={saved ? 'ok' : 'muted'}>{saved ? '記録済み' : '未記録'}</StatusTag>
          </div>

          {saved ? (
            <div className="list">
              <div className="row">
                <div className="row-title">頼った手掛かり</div>
                <b>{cueTags.find((c) => c.id === saved.cue_tag)?.label_ja || '—'}</b>
              </div>
              <div className="row">
                <div className="row-title">次に使う一手</div>
                <b>{strategyTags.find((t) => t.id === saved.strategy_tag)?.label_ja || '—'}</b>
              </div>
              {saved.note && (
                <div className="row">
                  <div className="row-title">紙のメモ</div>
                  <span className="row-sub">{saved.note}</span>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="field">
                <label htmlFor="reint-cue">結局いちばん頼った手掛かり</label>
                <select id="reint-cue" value={cue} onChange={(e) => setCue(e.target.value)}>
                  <option value="">選んでください</option>
                  {cueTags.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label_ja}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="reint-strategy">次に同じ語を言うときの一手</label>
                <select
                  id="reint-strategy"
                  value={strategy}
                  onChange={(e) => setStrategy(e.target.value)}
                >
                  <option value="">選んでください</option>
                  {strategyTags.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label_ja}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="reint-note">紙に書いたことの要約（任意）</label>
                <textarea
                  id="reint-note"
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="紙に書いた自分の言葉をそのまま短く写す"
                />
              </div>
              <button
                type="button"
                className="primary full"
                disabled={!cue || !strategy}
                onClick={() => {
                  append(EVENT.REINTEGRATION, {
                    student_id: SELF_ID,
                    contrast_id: focusContrastId,
                    cue_tag: cue,
                    strategy_tag: strategy,
                    note: note.trim() || null,
                    saved_at: new Date().toISOString(),
                  })
                  say('紙の要約を記録しました')
                }}
              >
                記録する
              </button>
            </>
          )}
        </div>
      </div>
    </>
  )
}

/* ================================================================== */
/* 学びの記録・遅延転移（C8 / FR-04-012 / §15）                        */
/* ================================================================== */

export function StudentRecord({
  state,
  stimuli,
  baseDate,
  today,
  focusContrastId,
  dayOffset,
  setDayOffset,
  resetAll,
  append,
  say,
}) {
  const queue = useMemo(() => {
    const base = buildTransferQueue(stimuli, baseDate, focusContrastId).map((q) => {
      const saved = state.transfer[q.stimulus_id]
      return saved ? { ...q, ...saved } : q
    })
    return applyCarryOver(base, today)
  }, [state.transfer, today, focusContrastId, stimuli, baseDate])

  return (
    <>
      <Head
        eyebrow="MY RECORD"
        title="あとで、未知の声でも聞けたか。"
        text={`3・14・28日後に、授業で一度も聞いていない話者・語・文脈で確かめます（§15）。基準日 ${formatJa(today)}。`}
      />

      <div className="grid">
        <div className="card span12">
          <div className="card-head">
            <h2>遅延・未知転移の課題</h2>
            <span className="pill">
              <CalendarClock size={12} aria-hidden="true" /> 授業日 {formatJa(baseDate)}
            </span>
          </div>
          {queue.length === 0 ? (
            <EmptyState>この対立に割り当てられた未知刺激がありません。</EmptyState>
          ) : (
            <div className="list">
              {queue.map((q) => {
                const isDue = q.completion_state === 'due' || q.completion_state === 'carried_over'
                const saved = state.transfer[q.stimulus_id]
                const chosen = saved
                  ? RESULT_CHOICES.find(
                      (c) => c.result === saved.result && c.support_level === saved.support_level,
                    )
                  : null
                return (
                  <div className="transfer-row" key={q.stimulus_id}>
                    <div>
                      <div className="row-title">
                        {DELAY_LABEL[q.delay_days]} ・ 期限 {formatJa(q.due_date)} ・ 未知話者{' '}
                        {q.speaker_code}
                      </div>
                      <div className="row-sub">
                        {q.completion_state === 'carried_over'
                          ? '期限を過ぎたため次授業日へ繰り越しました（失敗ではありません）'
                          : isDue
                            ? '紙で回答してから、結果だけをここに入力します'
                            : '期限が来ると入力できます'}
                      </div>
                    </div>
                    <fieldset
                      className="choice-row"
                      disabled={!isDue}
                      aria-label={`${DELAY_LABEL[q.delay_days]} の結果`}
                    >
                      {RESULT_CHOICES.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`chip ${chosen && chosen.id === c.id ? 'on' : ''}`}
                          aria-pressed={!!chosen && chosen.id === c.id}
                          onClick={() => {
                            append(EVENT.TRANSFER_RESULT, {
                              student_id: SELF_ID,
                              stimulus_id: q.stimulus_id,
                              skill_key: q.contrast_id,
                              delay_days: q.delay_days,
                              due_date: q.due_date,
                              unseen_condition: `${q.speaker_code} / ${q.context_code}`,
                              support_level: c.support_level,
                              result: c.result,
                              completion_state: 'done',
                            })
                            say(`${DELAY_LABEL[q.delay_days]}: ${c.label} を記録しました`)
                          }}
                        >
                          <span aria-hidden="true">
                            {chosen && chosen.id === c.id ? '●' : '○'}
                          </span>
                          {c.label}
                        </button>
                      ))}
                    </fieldset>
                  </div>
                )
              })}
            </div>
          )}
          <p className="muted">
            欠席・未実施は失敗にせず「繰越」として次授業日へ送ります。都合のよい完了者だけで判断しません（§15）。
          </p>
        </div>

        <div className="card span12">
          <div className="card-head">
            <h2>動作確認用スイッチ</h2>
            <span className="pill">教材データ等/README.md §2.1</span>
          </div>
          <div className="field">
            <label htmlFor="day-offset">日付を進めて期限到来を確認する（+日）</label>
            <div className="range-row">
              <input
                id="day-offset"
                type="range"
                min="0"
                max="40"
                step="1"
                value={dayOffset}
                onChange={(e) => setDayOffset(Number(e.target.value))}
                aria-describedby="day-offset-out"
              />
              <output id="day-offset-out" htmlFor="day-offset">
                +{dayOffset}日
              </output>
            </div>
          </div>
          <button type="button" className="ghost" onClick={resetAll}>
            <RotateCcw size={15} aria-hidden="true" /> この端末の記録を消去する
          </button>
        </div>
      </div>
    </>
  )
}

/* ================================================================== */
/* プライバシー（FR-04-016 / §12）                                     */
/* ================================================================== */

export function StudentPrivacy({ state, session, today }) {
  const rows = [1, 2]
    .filter((n) => state.speaking[n])
    .map((n) => {
      const sa = state.speaking[n]
      const r = retentionState(sa.expires_at, today, state.deletedAudio.has(`sa-self-${n}`))
      return { n, sa, r }
    })

  return (
    <>
      <Head
        eyebrow="YOUR AUDIO DATA"
        title={`録音は、${session.audio_retention_days}日で消えます。`}
        text="保存の目的・削除予定日・現在の状態をいつでも確認できます。削除後に残るのは匿名の一致率と削除証跡だけです（§12）。"
      />

      <div className="grid">
        <div className="card span12">
          <div className="card-head">
            <h2>あなたの録音</h2>
            <span className="pill">
              <Shield size={12} aria-hidden="true" /> 上限14日（管理者設定でも超えられない）
            </span>
          </div>
          {rows.length === 0 ? (
            <EmptyState>まだ録音を提出していません。</EmptyState>
          ) : (
            <div className="list">
              {rows.map(({ n, sa, r }) => (
                <div className="row" key={n}>
                  <div>
                    <div className="row-title">
                      {n} 回目の発話 ・ 目的「人間の聞き手による理解可能性の測定」
                    </div>
                    <div className="row-sub">
                      録音 {new Date(sa.recorded_at).toLocaleString('ja-JP')} ／ 削除予定{' '}
                      {sa.expires_at.slice(0, 10)}
                      {!sa.has_audio && ' ／ この提出には録音がありません'}
                    </div>
                  </div>
                  <StatusTag tone={r.state === 'deleted' ? 'ok' : 'muted'}>
                    {r.state === 'deleted' ? (
                      <>
                        <Trash2 size={12} aria-hidden="true" /> {r.label}
                      </>
                    ) : (
                      r.label
                    )}
                  </StatusTag>
                </div>
              ))}
            </div>
          )}
          <Notice>
            録音そのものはこの端末のメモリにしか置かれず、リポジトリにも保存されません。
            教員は期限前でも即時削除を実行できます（FR-04-016）。
          </Notice>
        </div>
      </div>
    </>
  )
}
