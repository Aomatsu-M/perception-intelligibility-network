import { useMemo, useState } from 'react'
import {
  ArrowRight,
  Download,
  Lock,
  Shield,
  Trash2,
  TriangleAlert,
  Users,
} from 'lucide-react'
import {
  BarChart,
  ConfusionTable,
  EmptyState,
  Head,
  Metric,
  Notice,
  StatusTag,
} from './ui.jsx'
import { EVENT, PHASES, PHASE_ORDER, phaseIndex } from '../lib/session.js'
import { assignmentBalance } from '../lib/assign.js'
import { retentionState } from '../lib/transfer.js'
import { formatClock, useElapsedSeconds } from '../lib/useElapsed.js'
import {
  MIN_CELL,
  buildReviewQueue,
  byCondition,
  calibration,
  confusionMatrix,
  downloadCsv,
  intelligibility,
  intelligibilityMatrix,
  perceptionSummary,
  toCsv,
} from '../lib/aggregate.js'

const CONTEXT_JA = {
  word_alone: '単語単独',
  short_sentence: '短文内',
  rich_context: '文脈付き文',
}
const NOISE_JA = { none: '雑音なし', low: '雑音あり（弱）', mid: '雑音あり（強）' }

export default function Teacher(props) {
  const { view } = props
  if (view === 'live') return <TeacherLive {...props} />
  if (view === 'map') return <TeacherMap {...props} />
  if (view === 'queue') return <TeacherQueue {...props} />
  if (view === 'privacy') return <TeacherPrivacy {...props} />
  return <TeacherHome {...props} />
}

/* ------------------------------------------------------------------ */
/* 1. 概要                                                             */
/* ------------------------------------------------------------------ */

function TeacherHome({ session, students, allAttempts, allJudgments, attemptById, stimById, contrasts, say }) {
  const summary = useMemo(() => perceptionSummary(allAttempts, stimById), [allAttempts, stimById])
  const intel = useMemo(
    () => intelligibility(allJudgments, attemptById),
    [allJudgments, attemptById],
  )

  /** 対立別の正答率。人数が MIN_CELL 未満なら値を出さない（§12） */
  const byContrast = useMemo(() => {
    const m = new Map()
    for (const a of allAttempts) {
      const s = stimById[a.stimulus_id]
      if (!s) continue
      if (!m.has(s.contrast_id))
        m.set(s.contrast_id, { total: 0, correct: 0, students: new Set() })
      const e = m.get(s.contrast_id)
      e.total += 1
      e.students.add(a.student_id)
      if (a.selected_key === s.correct_key) e.correct += 1
    }
    return contrasts.map((c) => {
      const e = m.get(c.id)
      return {
        id: c.id,
        label: c.label_ja,
        count: e ? Math.round((e.correct / e.total) * 100) : 0,
        suppressed: !e || e.students.size < MIN_CELL,
      }
    })
  }, [allAttempts, stimById, contrasts])

  return (
    <>
      <Head
        eyebrow={`${session.class_id} · ${session.title}`}
        title={
          <>
            発音の点ではなく、
            <br />
            届いた意味を見る。
          </>
        }
        text="表示はすべて 教材データ等/04 の実データ（同梱モック39人＋この端末の本人1人）から算出しています。AIによる発音採点は行いません（§7.3）。"
      />

      <div className="grid">
        <Metric
          n={String(students.length)}
          l="在籍"
          d={`知覚回答者 ${summary.studentCount}名`}
          hint="students.mock.json"
        />
        <Metric
          n={`${Math.round(summary.accuracy * 100)}%`}
          l="知覚正答率"
          d={`${summary.correct} / ${summary.total} 件`}
          hint={`未知刺激のみ ${Math.round(summary.unseenAccuracy * 100)}%`}
        />
        <Metric
          n={`${Math.round(intel.rate * 100)}%`}
          l="人間理解可能性"
          d={`${intel.matched} / ${intel.total} 件が意図と一致`}
          hint="ネイティブらしさ指標は算出しません（FR-04-009）"
        />
        <Metric
          n={String(summary.highConfWrong)}
          l="高確信誤答"
          d="確信度3以上での誤答"
          hint="確認キューの主対象"
        />

        <div className="card span7">
          <div className="card-head">
            <h2>対立別の知覚正答率（教室投影用・匿名）</h2>
            <span className="pill">{MIN_CELL}人未満は非表示</span>
          </div>
          <BarChart
            rows={byContrast}
            caption="音声対立ごとの知覚正答率"
            unit="%"
          />
          <p className="muted">
            個人別は「確認キュー」で教員のみ閲覧します。投影画面では{MIN_CELL}
            人未満のセルを常に伏せます（§12）。
          </p>
        </div>

        <div className="card span5">
          <div className="card-head">
            <h2>初回 → 再発話</h2>
            <StatusTag tone={intel.gain !== null && intel.gain > 0 ? 'ok' : 'muted'}>
              {intel.gain === null
                ? '再発話の集計待ち'
                : `${intel.gain >= 0 ? '+' : ''}${Math.round(intel.gain * 100)}pt`}
            </StatusTag>
          </div>
          <div className="list">
            <div className="row">
              <div>
                <div className="row-title">初回発話</div>
                <div className="row-sub">別の聞き手3名が回答</div>
              </div>
              <b>
                {intel.first.matched} / {intel.first.total}
              </b>
            </div>
            <div className="row">
              <div>
                <div className="row-title">再発話</div>
                <div className="row-sub">初回と重ならない聞き手3名</div>
              </div>
              <b>
                {intel.second.matched} / {intel.second.total}
              </b>
            </div>
          </div>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              downloadCsv(
                'pin04-contrast-accuracy.csv',
                toCsv(byContrast, [
                  { key: 'id', label: 'contrast_id' },
                  { key: 'label', label: 'label_ja' },
                  { key: 'count', label: 'accuracy_percent' },
                  { key: 'suppressed', label: 'suppressed' },
                ]),
              )
              say('CSVを書き出しました')
            }}
          >
            <Download size={15} aria-hidden="true" /> 対立別集計をCSVで出力
          </button>
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 2. 授業を進行                                                       */
/* ------------------------------------------------------------------ */

function TeacherLive({ session, students, state, attemptsData, append, say }) {
  const [confirming, setConfirming] = useState(false)
  const elapsed = useElapsedSeconds(state.phaseChangedAt)

  const counts = useMemo(() => {
    const m = new Map()
    for (const a of attemptsData) m.set(a.student_id, (m.get(a.student_id) || 0) + 1)
    return students.map((s) =>
      s.id === state.selfId
        ? session.stimulus_ids.filter((id) => state.perception[id]).length
        : m.get(s.id) || 0,
    )
  }, [attemptsData, students, state, session])

  const complete = counts.filter((c) => c >= session.stimulus_count).length
  const partial = counts.filter((c) => c > 0 && c < session.stimulus_count).length
  const none = counts.filter((c) => c === 0).length

  const balance = useMemo(() => assignmentBalance(students), [students])

  const setPhase = (id) => {
    append(EVENT.PHASE_SET, { phase: id, session_id: session.id })
    say(`「${PHASES.find((p) => p.id === id).label}」へ切り替えました`)
  }

  return (
    <>
      <Head
        eyebrow={`LIVE · ${session.class_id}`}
        title="聞ける音を、伝わる発話へ。"
        text="紙フェーズ中は生徒画面に刺激も選択肢も出しません。入力解禁は教員の操作でだけ起きます。"
      />

      <div className="card span12">
        <div className="card-head">
          <h2>授業フェーズ（標準50分）</h2>
          <span className="pill">現フェーズ経過 {formatClock(elapsed)}</span>
        </div>
        <div className="flow" role="group" aria-label="授業フェーズの切り替え">
          {PHASES.map((p, i) => {
            const cur = PHASE_ORDER.indexOf(state.phase)
            const cls = p.id === state.phase ? 'now' : i < cur ? 'done' : ''
            return (
              <button
                key={p.id}
                type="button"
                className={`flow-step ${cls}`}
                aria-pressed={p.id === state.phase}
                onClick={() => setPhase(p.id)}
              >
                <span className="flow-no" aria-hidden="true">
                  {i + 1}
                </span>
                {p.label}
                <span className="flow-now-mark">{p.minutes}分</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="grid" style={{ marginTop: 16 }}>
        <div className="card span8">
          <div className="card-head">
            <h2>知覚入力の状況</h2>
            <span className="pill">
              <Users size={12} aria-hidden="true" /> 匿名集計
            </span>
          </div>
          <div className="list">
            {[
              ['全問入力済み', complete, `${session.stimulus_count}件すべて確定`],
              ['一部のみ入力', partial, '途中で止まっている'],
              ['未入力', none, 'まだ1件も確定していない'],
            ].map(([label, n, sub]) => (
              <div className="row" key={label}>
                <div>
                  <div className="row-title">{label}</div>
                  <div className="row-sub">{sub}</div>
                </div>
                <b>
                  {n} / {students.length}
                </b>
              </div>
            ))}
          </div>
          <p className="muted">
            聞き手割当の負荷は 1人あたり {balance.min}〜{balance.max} 件（平均{' '}
            {balance.mean.toFixed(1)} 件）。同じ生徒に偏らないよう決定論的に配分しています（FR-04-006）。
          </p>
        </div>

        <div className="card span4">
          <div className="paper-box">
            <div className="paper-icon" aria-hidden="true">
              <Lock />
            </div>
            <b>紙フェーズを守る</b>
            <p className="muted">入力解禁までは、生徒画面に刺激も候補も出しません。</p>
          </div>

          {!confirming ? (
            <button
              type="button"
              className="primary full"
              disabled={phaseIndex(state.phase) >= phaseIndex('input')}
              onClick={() => setConfirming(true)}
            >
              入力を一括解禁 <ArrowRight size={16} aria-hidden="true" />
            </button>
          ) : (
            <div className="confirm-box" role="alertdialog" aria-label="一括解禁の確認">
              <p>
                <TriangleAlert size={15} aria-hidden="true" /> 学級全体の紙フェーズを終了します。
                <b>取り消せません。</b>全員が紙のワークシートを書き終えているか確認してください。
              </p>
              <div className="confirm-actions">
                <button type="button" className="ghost" onClick={() => setConfirming(false)}>
                  やめる
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    setConfirming(false)
                    setPhase('input')
                  }}
                >
                  解禁する
                </button>
              </div>
            </div>
          )}
          {phaseIndex(state.phase) >= phaseIndex('input') && (
            <p className="muted">すでに解禁済みです。</p>
          )}
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 3. 混同マップ                                                       */
/* ------------------------------------------------------------------ */

function TeacherMap({ contrasts, allAttempts, allJudgments, attemptById, stimById, say }) {
  const [contrastId, setContrastId] = useState(contrasts[0]?.id || '')

  const pm = useMemo(
    () => confusionMatrix(allAttempts, stimById, { contrastId }),
    [allAttempts, stimById, contrastId],
  )
  const im = useMemo(
    () => intelligibilityMatrix(allJudgments, attemptById, { contrastId }),
    [allJudgments, attemptById, contrastId],
  )
  const cal = useMemo(() => calibration(allAttempts, stimById), [allAttempts, stimById])
  const ctx = useMemo(
    () => byCondition(allAttempts, stimById, 'context_code'),
    [allAttempts, stimById],
  )
  const noise = useMemo(
    () => byCondition(allAttempts, stimById, 'noise_level'),
    [allAttempts, stimById],
  )
  const speaker = useMemo(
    () => byCondition(allAttempts, stimById, 'speaker_code'),
    [allAttempts, stimById],
  )

  return (
    <>
      <Head
        eyebrow="CONFUSION MAP"
        title="どの音が、どの音に化けたか。"
        text={`個人名は既定で表示しません。寄与した生徒が${MIN_CELL}人未満のセルは値を伏せます（§12）。`}
      />

      <div className="grid">
        <div className="card span12">
          <div className="filter-row">
            <div className="field">
              <label htmlFor="contrast-filter">対立で絞り込む</label>
              <select
                id="contrast-filter"
                value={contrastId}
                onChange={(e) => setContrastId(e.target.value)}
              >
                {contrasts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label_ja}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                const rows = []
                for (const r of pm.rows)
                  for (const c of r.cells)
                    rows.push({
                      correct_key: r.key,
                      selected_key: c.col,
                      count: c.suppressed ? '' : c.count,
                      students: c.suppressed ? '' : c.students,
                      suppressed: c.suppressed,
                    })
                downloadCsv(
                  `pin04-confusion-${contrastId}.csv`,
                  toCsv(rows, [
                    { key: 'correct_key', label: 'correct_key' },
                    { key: 'selected_key', label: 'selected_key' },
                    { key: 'count', label: 'count' },
                    { key: 'students', label: 'students' },
                    { key: 'suppressed', label: 'suppressed' },
                  ]),
                )
                say('混同行列をCSVで書き出しました（抑制セルは空欄）')
              }}
            >
              <Download size={15} aria-hidden="true" /> 混同行列をCSV
            </button>
          </div>

          <ConfusionTable
            matrix={pm}
            caption="知覚: 正答キー × 生徒が選んだキー"
            keyLabel="正答"
          />
        </div>

        <div className="card span12">
          <div className="card-head">
            <h2>産出: 意図キー × 聞き手が聞いたキー</h2>
            <span className="pill">人間の聞き手の回答のみ</span>
          </div>
          <ConfusionTable
            matrix={im}
            caption="産出: 話者の意図キー × 聞き手が聞いたキー"
            keyLabel="意図"
          />
        </div>

        <div className="card span6">
          <div className="card-head">
            <h2>確信度の校正</h2>
            <span className="pill">確信度は1〜4の整数</span>
          </div>
          <div className="table-scroll">
            <table className="table">
              <caption className="visually-hidden">確信度別の正答率</caption>
              <thead>
                <tr>
                  <th scope="col">確信度</th>
                  <th scope="col">件数</th>
                  <th scope="col">正答</th>
                  <th scope="col">正答率</th>
                </tr>
              </thead>
              <tbody>
                {cal.map((b) => (
                  <tr key={b.confidence}>
                    <th scope="row">{b.confidence}</th>
                    <td>{b.total}</td>
                    <td>{b.suppressed ? '—' : b.correct}</td>
                    <td>
                      {b.accuracy === null || b.suppressed
                        ? '—'
                        : `${Math.round(b.accuracy * 100)}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">
            「確信度4なのに誤答」が多いほど、聞き分けの手掛かり自体が誤っている可能性が高くなります。
          </p>
        </div>

        <div className="card span6">
          <div className="card-head">
            <h2>条件別の正答率</h2>
            <span className="pill">FR-04-005</span>
          </div>
          <div className="table-scroll">
            <table className="table">
              <caption className="visually-hidden">条件別の正答率</caption>
              <thead>
                <tr>
                  <th scope="col">条件</th>
                  <th scope="col">区分</th>
                  <th scope="col">件数</th>
                  <th scope="col">正答率</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['文脈', ctx, (k) => CONTEXT_JA[k] || k],
                  ['雑音', noise, (k) => NOISE_JA[k] || k],
                  ['話者', speaker, (k) => k],
                ].flatMap(([label, rows, fmt]) =>
                  rows.map((r, i) => (
                    <tr key={`${label}-${r.key}`}>
                      {i === 0 ? <th scope="row" rowSpan={rows.length}>{label}</th> : null}
                      <td>{fmt(r.key)}</td>
                      <td>{r.total}</td>
                      <td>{r.suppressed ? '—' : `${Math.round(r.accuracy * 100)}%`}</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 4. 確認キュー（FR-04-013 / 014 / §7.4）                             */
/* ------------------------------------------------------------------ */

const DECISIONS = [
  { id: 'approved', label: '承認する' },
  { id: 'modified', label: '修正する' },
  { id: 'unclassified', label: '未分類に戻す' },
]

function TeacherQueue({ state, students, allAttempts, allJudgments, attemptById, stimById, append, say }) {
  const queue = useMemo(
    () => buildReviewQueue(allAttempts, allJudgments, stimById, attemptById, students, 12),
    [allAttempts, allJudgments, stimById, attemptById, students],
  )

  return (
    <>
      <Head
        eyebrow="REVIEW QUEUE"
        title="見るべきものだけ、並べる。"
        text="AI候補は overall_confidence < 0.85 なら生徒結果へ反映せず、ここに留めます（受入基準4）。承認・修正・未分類化の履歴はすべて残ります（FR-04-014）。"
      />

      <div className="card span12">
        <div className="card-head">
          <h2>確認キュー</h2>
          <span className="pill">{queue.length} 件</span>
        </div>

        {queue.length === 0 ? (
          <EmptyState>確認すべき項目はありません。</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <caption className="visually-hidden">教員確認キュー</caption>
              <thead>
                <tr>
                  <th scope="col">匿名ID</th>
                  <th scope="col">検出</th>
                  <th scope="col">対象</th>
                  <th scope="col">内容</th>
                  <th scope="col">AI confidence</th>
                  <th scope="col">判定</th>
                </tr>
              </thead>
              <tbody>
                {queue.map((r) => {
                  const history = state.reviews[r.key] || []
                  const latest = history.length ? history[history.length - 1] : null
                  return (
                    <tr key={r.key}>
                      <th scope="row">{r.alias}</th>
                      <td>
                        <StatusTag tone={r.kind === '高確信誤答' ? 'bad' : 'muted'}>
                          {r.kind}
                        </StatusTag>
                      </td>
                      <td>{r.target}</td>
                      <td>{r.detail}</td>
                      <td>
                        {r.ai_json.overall_confidence.toFixed(2)}
                        {r.ai_json.requires_human_confirmation && (
                          <>
                            <br />
                            <span className="muted">要人間確認・生徒結果へ未反映</span>
                          </>
                        )}
                      </td>
                      <td>
                        <div className="choice-row">
                          {DECISIONS.map((d) => (
                            <button
                              key={d.id}
                              type="button"
                              className={`chip small ${latest && latest.decision === d.id ? 'on' : ''}`}
                              aria-pressed={!!latest && latest.decision === d.id}
                              onClick={() => {
                                append(EVENT.REVIEW_DECIDED, {
                                  key: r.key,
                                  target_type: r.kind,
                                  target_id: r.target,
                                  decision: d.id,
                                  ai_json: r.ai_json,
                                })
                                say(`「${d.label}」を記録しました（履歴は残ります）`)
                              }}
                            >
                              {d.label}
                            </button>
                          ))}
                        </div>
                        {history.length > 0 && (
                          <span className="muted">
                            変更履歴 {history.length} 件（最新{' '}
                            {new Date(latest.at).toLocaleTimeString('ja-JP')}）
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <Notice>
          候補抽出は決定論的な規則（高確信誤答・聞き手回答の分裂・欠測）だけで行っています。
          発音の採点・成績決定・能力推定は行いません（§7.3）。
        </Notice>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 5. 音声管理（FR-04-016）                                            */
/* ------------------------------------------------------------------ */

function TeacherPrivacy({ session, state, speakingData, students, today, append, say }) {
  const aliasOf = useMemo(
    () => Object.fromEntries(students.map((s) => [s.id, s.random_alias])),
    [students],
  )
  const rows = speakingData.map((sa) => ({
    sa,
    alias: aliasOf[sa.student_id] || sa.student_id,
    r: retentionState(sa.expires_at, today, state.deletedAudio.has(sa.id)),
  }))
  const stored = rows.filter((r) => r.r.state === 'stored').length
  const deleted = rows.filter((r) => r.r.state === 'deleted').length
  const within24 = rows.filter((r) => r.r.state === 'stored' && r.r.daysLeft >= 6).length

  return (
    <>
      <Head
        eyebrow="AUDIO RETENTION"
        title="残す音声を、最小限に。"
        text={`原音は${session.audio_retention_days}日で自動削除し、以後は匿名の一致率・条件・日時・削除証跡だけを残します（§12）。`}
      />

      <div className="grid">
        <Metric n={String(stored)} l="保存中" d="期限前の録音" hint="上限14日" />
        <Metric n={String(within24)} l="本日提出" d="残り6日以上" hint="expires_at から算出" />
        <Metric n={String(deleted)} l="削除済み" d="証跡のみ保持" hint="原音は取得不能" />
        <Metric
          n={`${session.audio_retention_days}日`}
          l="保持期間"
          d="管理者設定でも14日が上限"
          hint="§8 検証規則"
        />

        <div className="card span12">
          <div className="card-head">
            <h2>録音の一覧</h2>
            <span className="pill">
              <Shield size={12} aria-hidden="true" /> 個人名は保持しない（random_alias のみ）
            </span>
          </div>
          <div className="table-scroll">
            <table className="table">
              <caption className="visually-hidden">録音の保持状況</caption>
              <thead>
                <tr>
                  <th scope="col">匿名ID</th>
                  <th scope="col">発話</th>
                  <th scope="col">目的</th>
                  <th scope="col">削除予定</th>
                  <th scope="col">状態</th>
                  <th scope="col">操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 24).map(({ sa, alias, r }) => (
                  <tr key={sa.id}>
                    <th scope="row">{alias}</th>
                    <td>
                      {sa.attempt_no} 回目 ・ {sa.contrast_id}
                    </td>
                    <td>{sa.attempt_no === 1 ? '人間理解可能性' : '再発話差分'}</td>
                    <td>{sa.expires_at.slice(0, 10)}</td>
                    <td>
                      <StatusTag tone={r.state === 'deleted' ? 'ok' : 'muted'}>
                        {r.state === 'deleted' ? (
                          <>
                            <Trash2 size={12} aria-hidden="true" /> 削除済み
                          </>
                        ) : (
                          r.label
                        )}
                      </StatusTag>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="ghost small"
                        disabled={r.state === 'deleted'}
                        onClick={() => {
                          append(EVENT.AUDIO_DELETED, { speaking_attempt_id: sa.id })
                          say(`${alias} の録音を即時削除しました（証跡は残ります）`)
                        }}
                      >
                        即時削除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">
            表示は先頭24件。削除は取り消せません。削除後も匿名の一致率と削除証跡は保持されるため、集計はそのまま続けられます。
          </p>
        </div>
      </div>
    </>
  )
}
