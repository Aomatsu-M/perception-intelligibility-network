import { useEffect, useMemo, useRef, useState } from 'react'
import { Lock, Mic2, Square, Upload } from 'lucide-react'
import { EmptyState, Head, Notice, StatusTag } from './ui.jsx'
import { EVENT } from '../lib/session.js'
import { recordingSupport, startRecording } from '../lib/audio.js'
import { expiresAt } from '../lib/transfer.js'
import { formatClock, useElapsedSeconds } from '../lib/useElapsed.js'

/**
 * 生徒・発話（§9-4 / FR-04-007 / FR-04-010）。
 *
 * - 録音を開始する前に意図語を1枚だけ選ぶ。確定後は変更できない（先勝ちで append する）。
 * - 再発話（attempt_no=2）は、紙で決めた修正方略タグを1つ選ぶまで開始できない。
 * - マイクが使えない環境（権限拒否・非対応・非セキュアコンテキスト）でも授業を止めない。
 *   理由を明示したうえで「録音なしで提出」を許し、聞き手フェーズへ進める。
 */
export default function StudentSpeak({
  session,
  state,
  intentCards,
  contrasts,
  strategyTags,
  focusContrastId,
  append,
  say,
}) {
  const done1 = !!state.speaking[1]
  const attemptNo = done1 ? 2 : 1
  const finished = !!state.speaking[1] && !!state.speaking[2]
  const maxRetakes = session.max_retakes

  const cards = useMemo(
    () => intentCards.filter((c) => c.contrast_id === focusContrastId),
    [intentCards, focusContrastId],
  )
  const contrast = contrasts.find((c) => c.id === focusContrastId)

  const locked = state.intent[attemptNo] || null
  const strategy = state.strategy[2] || ''
  const needsStrategy = attemptNo === 2 && !strategy

  return (
    <>
      <Head
        eyebrow={`SPEAK · ${attemptNo} 回目 / 最大 ${maxRetakes} 回`}
        title={finished ? '2回の発話を提出しました。' : '意図した語を、ひとつ届ける。'}
        text={
          finished
            ? '結果は「結果を見る」で確認します。表示されるのは人間の聞き手が受け取った意味だけで、発音の点数は出しません。'
            : `対象の対立は ${contrast ? contrast.label_ja : focusContrastId}。録音は端末内に留め、匿名の聞き手 ${session.listeners_per_attempt} 名へ割り当てます。`
        }
      />

      <div className="grid">
        {finished ? (
          <div className="card span12">
            <EmptyState>
              1回目・2回目とも提出済みです。録り直し上限は教員設定で {maxRetakes} 回です。
            </EmptyState>
          </div>
        ) : (
          <>
            {attemptNo === 2 && (
              <div className="card span12">
                <div className="card-head">
                  <h2>再発話の前に、修正方略を1つ選ぶ</h2>
                  <StatusTag tone={strategy ? 'ok' : 'muted'}>
                    {strategy ? '選択済み' : '未選択'}
                  </StatusTag>
                </div>
                <p className="muted">
                  紙で決めた方略をタグから選びます（FR-04-010）。アプリは方略を提案しません。
                </p>
                <fieldset className="choice-row" disabled={!!locked}>
                  <legend className="visually-hidden">修正方略</legend>
                  {strategyTags.map((t) => (
                    <label key={t.id} className={`chip ${strategy === t.id ? 'on' : ''}`}>
                      <input
                        type="radio"
                        className="visually-hidden"
                        name="strategy"
                        value={t.id}
                        checked={strategy === t.id}
                        onChange={() => {
                          append(EVENT.STRATEGY_CHOSEN, { attempt_no: 2, strategy_tag: t.id })
                          say(`修正方略「${t.label_ja}」を記録しました`)
                        }}
                      />
                      <span aria-hidden="true">{strategy === t.id ? '●' : '○'}</span>
                      {t.label_ja}
                    </label>
                  ))}
                </fieldset>
                {strategy && (
                  <p className="muted">
                    {strategyTags.find((t) => t.id === strategy)?.detail_ja}
                  </p>
                )}
              </div>
            )}

            <div className="card span5">
              <div className="card-head">
                <h2>意図する語</h2>
                <StatusTag tone={locked ? 'ok' : 'muted'}>
                  {locked ? '固定済み（変更不可）' : '未固定'}
                </StatusTag>
              </div>

              {locked ? (
                <>
                  <div className="big-number" style={{ fontSize: 42, marginTop: 14 }} lang="en">
                    {locked.target_key}
                  </div>
                  <p className="muted">
                    {cards.find((c) => c.id === locked.intent_card_id)?.gloss} ・ 候補{' '}
                    {(cards.find((c) => c.id === locked.intent_card_id)?.distractor_keys || []).join(
                      ' / ',
                    )}
                  </p>
                  <Notice>
                    録音開始後は意図語を変更できません（FR-04-007）。固定時刻{' '}
                    {new Date(locked.locked_at).toLocaleTimeString('ja-JP')}。
                  </Notice>
                </>
              ) : (
                <IntentPicker
                  cards={cards}
                  disabled={needsStrategy}
                  disabledReason="先に修正方略を選んでください。"
                  onLock={(card) => {
                    append(EVENT.INTENT_LOCKED, {
                      attempt_no: attemptNo,
                      intent_card_id: card.id,
                      target_key: card.target_key,
                      contrast_id: card.contrast_id,
                      locked_at: new Date().toISOString(),
                    })
                    say('意図語を固定しました。ここから変更はできません')
                  }}
                />
              )}
            </div>

            <div className="card span7">
              <div className="card-head">
                <h2>録音して提出</h2>
                <span className="pill">聞き手 {session.listeners_per_attempt} 名へ匿名配信</span>
              </div>
              {locked ? (
                <Recorder
                  attemptNo={attemptNo}
                  card={cards.find((c) => c.id === locked.intent_card_id)}
                  onSubmit={(payload) => {
                    const now = new Date().toISOString()
                    append(EVENT.SPEAKING_SUBMITTED, {
                      ...payload,
                      session_id: session.id,
                      attempt_no: attemptNo,
                      contrast_id: locked.contrast_id,
                      intent_card_id: locked.intent_card_id,
                      target_key: locked.target_key,
                      strategy_tag: attemptNo === 2 ? strategy : null,
                      intent_locked_at: locked.locked_at,
                      recorded_at: now,
                      expires_at: expiresAt(now, session.audio_retention_days),
                    })
                    say(
                      `${attemptNo}回目の発話を、${session.listeners_per_attempt}人の聞き手へ匿名で提出しました`,
                    )
                  }}
                />
              ) : (
                <EmptyState>意図語を固定すると録音できます。</EmptyState>
              )}
            </div>
          </>
        )}

        <div className="card span12">
          <div className="card-head">
            <h2>提出した発話</h2>
            <span className="pill">
              {Object.keys(state.speaking).length} / {maxRetakes} 回
            </span>
          </div>
          {Object.keys(state.speaking).length === 0 ? (
            <EmptyState>まだ提出した発話がありません。</EmptyState>
          ) : (
            <div className="list">
              {[1, 2]
                .filter((n) => state.speaking[n])
                .map((n) => {
                  const s = state.speaking[n]
                  return (
                    <div className="row" key={n}>
                      <div>
                        <div className="row-title">
                          {n} 回目 ・ 意図 <span lang="en">{s.target_key}</span>
                        </div>
                        <div className="row-sub">
                          {s.has_audio ? '録音あり' : `録音なし（${s.no_audio_reason || '—'}）`} ・
                          提出 {new Date(s.recorded_at).toLocaleTimeString('ja-JP')} ・ 自動削除{' '}
                          {s.expires_at.slice(0, 10)}
                          {s.strategy_tag
                            ? ` ・ 方略 ${strategyTags.find((t) => t.id === s.strategy_tag)?.label_ja}`
                            : ''}
                        </div>
                      </div>
                      <StatusTag tone="ok">提出済み</StatusTag>
                    </div>
                  )
                })}
            </div>
          )}
        </div>
      </div>
    </>
  )
}

/** 意図カード選択。既選択のプリセットを持たない（C1）。 */
function IntentPicker({ cards, onLock, disabled, disabledReason }) {
  const [chosen, setChosen] = useState('')
  const card = cards.find((c) => c.id === chosen)

  return (
    <>
      <p className="muted">
        録音を始める前に、これから言う語を1枚だけ選びます。選んだあとは変更できません。
      </p>
      <fieldset className="intent-grid" disabled={disabled}>
        <legend className="visually-hidden">意図する語</legend>
        {cards.map((c) => (
          <label key={c.id} className={`intent-card ${chosen === c.id ? 'on' : ''}`}>
            <input
              type="radio"
              className="visually-hidden"
              name="intent-card"
              value={c.id}
              checked={chosen === c.id}
              onChange={() => setChosen(c.id)}
            />
            <span className="key" lang="en">
              {c.target_key}
            </span>
            <span className="gloss">{c.gloss}</span>
            <span className="gloss" lang="en">
              {c.carrier_sentence_en}
            </span>
          </label>
        ))}
      </fieldset>
      <button
        type="button"
        className="primary full"
        disabled={!card || disabled}
        onClick={() => onLock(card)}
      >
        <Lock size={15} aria-hidden="true" /> 意図語を固定して録音へ
      </button>
      {disabled && <p className="muted">{disabledReason}</p>}
    </>
  )
}

/**
 * 録音（getUserMedia + MediaRecorder）。
 * 対応していない・許可されない場合も理由を明示して「録音なしで提出」を許す。
 */
function Recorder({ attemptNo, card, onSubmit }) {
  const support = recordingSupport()
  const [startedAt, setStartedAt] = useState(null)
  const [blobUrl, setBlobUrl] = useState('')
  const [error, setError] = useState(support.ok ? '' : support.reason)
  const handleRef = useRef(null)
  const elapsed = useElapsedSeconds(startedAt)

  useEffect(() => () => { if (blobUrl) URL.revokeObjectURL(blobUrl) }, [blobUrl])

  const begin = async () => {
    setError('')
    const h = await startRecording()
    if (h.error) {
      setError(h.error)
      return
    }
    handleRef.current = h
    setStartedAt(Date.now())
  }

  const end = async () => {
    const h = handleRef.current
    setStartedAt(null)
    if (!h) return
    const blob = await h.stop()
    handleRef.current = null
    setBlobUrl(URL.createObjectURL(blob))
  }

  const recording = !!startedAt

  return (
    <>
      <p className="muted">
        意図語 <b lang="en">{card ? card.target_key : ''}</b> を、キャリア文のまま自然に1回言います。
        単語だけを強調しないでください。
      </p>

      <div className="timer">
        <button
          type="button"
          className={`record-btn ${recording ? 'on' : ''}`}
          disabled={!support.ok}
          aria-pressed={recording}
          aria-label={recording ? '録音を停止' : '録音を開始'}
          onClick={() => (recording ? end() : begin())}
        >
          {recording ? <Square size={26} aria-hidden="true" /> : <Mic2 size={26} aria-hidden="true" />}
        </button>
        {/* C11: 「00:」固定ではなく開始時刻からの実経過。60秒以上も正しく表示する */}
        <div className="clock">{formatClock(elapsed)}</div>
        <p className="muted">
          {recording ? '録音中…' : support.ok ? 'ボタンを押して録音' : '録音は使えません'}
        </p>
      </div>

      {error && (
        <Notice tone="warn">
          <b>録音できません</b> — {error}
          <br />
          授業は止めません。紙で発話練習をしたうえで「録音なしで提出」を押すと、
          聞き手フェーズと集計はそのまま進みます。
        </Notice>
      )}

      {blobUrl && (
        <div className="audio-box">
          <p className="muted">提出前に自分で聞き返せます（この端末の中だけに保持されます）。</p>
          <audio src={blobUrl} controls>
            <track kind="captions" />
          </audio>
        </div>
      )}

      <div className="choice-row" style={{ marginTop: 14 }}>
        <button
          type="button"
          className="primary"
          disabled={recording || !blobUrl}
          onClick={() => onSubmit({ has_audio: true, no_audio_reason: null, audio_state: 'stored' })}
        >
          <Upload size={15} aria-hidden="true" /> この録音を提出（{attemptNo}回目）
        </button>
        <button
          type="button"
          className="ghost"
          disabled={recording}
          onClick={() =>
            onSubmit({
              has_audio: false,
              no_audio_reason: error || '録音を使わずに提出',
              audio_state: 'not_recorded',
            })
          }
        >
          録音なしで提出
        </button>
      </div>
    </>
  )
}
