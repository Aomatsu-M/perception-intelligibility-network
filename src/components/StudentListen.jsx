import { useMemo, useState } from 'react'
import { EyeOff, Send } from 'lucide-react'
import AudioPlayer from './AudioPlayer.jsx'
import { ConfidencePicker, EmptyState, Head, Notice, StatusTag } from './ui.jsx'
import { EVENT } from '../lib/session.js'

/**
 * 生徒・聞き取り（§9-5 / FR-04-008）。
 *
 * ★この画面の最重要要件★
 * 話者の意図語（正解）を **一切表示しない**。
 * 旧実装は候補 `light · 光` に selected を付けており、それが話者の意図語と同一だった。
 * それでは「人間の聞き手にどう伝わったか」を測れず、この案の中核が原理的に成立しない。
 *
 * ここで表示してよいのは次だけ:
 * - 匿名の発話コード（誰の発話かは出さない。§9-5「話者情報を最小化」）
 * - 候補語（キー昇順で並べる。並び順から意図語を推測できないようにする）
 * - 「聞き取れなかった」の逃げ道
 * - 確信度 1〜4
 */
export default function StudentListen({ assignments, intentCards, state, append, say }) {
  const open = assignments.filter((a) => !state.judged[a.speaking_attempt_id])
  const done = assignments.filter((a) => state.judged[a.speaking_attempt_id])

  return (
    <>
      <Head
        eyebrow={`LISTENER · 未回答 ${open.length} 件 / 割当 ${assignments.length} 件`}
        title="何と聞こえましたか？"
        text="話者が意図した語（正解）はこの画面に一切表示されません。聞こえたとおりの候補と、確信度だけを答えます。"
      />

      <div className="grid">
        <div className="card span12">
          <p className="blind-note">
            <EyeOff size={13} aria-hidden="true" /> <b>正解は表示しません（FR-04-008）</b> —
            あなたの回答が「その発話が実際にどう伝わったか」の測定値そのものです。
            分からなければ「聞き取れなかった」を選んでかまいません。当てにいく必要はありません。
          </p>

          {open.length === 0 ? (
            <EmptyState>
              割り当てられた発話にはすべて回答済みです（{done.length} 件）。
            </EmptyState>
          ) : (
            open.map((a, i) => (
              <ListenCard
                key={a.speaking_attempt_id}
                index={i + 1}
                assignment={a}
                intentCards={intentCards}
                onSubmit={(payload) => {
                  append(EVENT.LISTENER_JUDGED, {
                    ...payload,
                    speaking_attempt_id: a.speaking_attempt_id,
                    submitted_at: new Date().toISOString(),
                  })
                  say('聞き取り結果を提出しました')
                }}
              />
            ))
          )}
        </div>

        {done.length > 0 && (
          <div className="card span12">
            <div className="card-head">
              <h2>提出済みの回答</h2>
              <StatusTag tone="ok">{done.length} 件</StatusTag>
            </div>
            <div className="list">
              {done.map((a) => {
                const j = state.judged[a.speaking_attempt_id]
                return (
                  <div className="row" key={a.speaking_attempt_id}>
                    <div>
                      <div className="row-title">{a.display_code}</div>
                      <div className="row-sub">
                        あなたの回答:{' '}
                        {j.heard_key === 'unclear' ? '聞き取れなかった' : j.heard_key} ・確信度{' '}
                        {j.confidence_1_4}
                      </div>
                    </div>
                    <span className="pill">送信済み</span>
                  </div>
                )
              })}
            </div>
            <p className="muted">
              提出後も話者の意図語は表示しません。集計は教員側で匿名のまま行われます。
            </p>
          </div>
        )}
      </div>
    </>
  )
}

function ListenCard({ index, assignment, intentCards, onSubmit }) {
  const [heard, setHeard] = useState('')
  const [confidence, setConfidence] = useState(null)

  /**
   * 候補語は「意図語＋対立候補」をキー昇順に並べたもの。
   * 意図語がどれかは並び順・強調・初期選択のいずれからも分からないようにする。
   */
  const options = useMemo(() => {
    const card = intentCards.find((c) => c.id === assignment.intent_card_id)
    const keys = card ? [card.target_key, ...card.distractor_keys] : []
    const glossOf = (k) =>
      intentCards.find((c) => c.contrast_id === assignment.contrast_id && c.target_key === k)
        ?.gloss || ''
    return [...new Set(keys)].sort().map((k) => ({ key: k, gloss: glossOf(k) }))
  }, [assignment, intentCards])

  const ready = heard && confidence

  return (
    <div className="listen-card">
      <div className="card-head">
        <h2>
          {index}. {assignment.display_code}
        </h2>
        <span className="pill">話者は匿名</span>
      </div>

      <AudioPlayer
        audioUri={assignment.audio_uri}
        label="この発話を再生"
        missingNote={
          <>
            <b>この端末では再生できません</b> —
            他の生徒の録音はそれぞれの端末内に留まるため、単独動作のこのビルドでは音が出ません。
            教室では紙のワークシートに従い、実際に聞こえた語を選んでください。
          </>
        }
      />

      <fieldset className="field">
        <legend>聞こえた語を1つ選ぶ</legend>
        <div className="option-grid">
          {options.map((o) => (
            <label key={o.key} className={`option ${heard === o.key ? 'selected' : ''}`}>
              <input
                type="radio"
                className="visually-hidden"
                name={`heard-${assignment.speaking_attempt_id}`}
                value={o.key}
                checked={heard === o.key}
                onChange={() => setHeard(o.key)}
              />
              <span className="option-mark" aria-hidden="true">
                {heard === o.key ? '●' : '○'}
              </span>
              <span>
                <b lang="en">{o.key}</b>
                <span className="muted"> · {o.gloss}</span>
              </span>
            </label>
          ))}
          <label className={`option ${heard === 'unclear' ? 'selected' : ''}`}>
            <input
              type="radio"
              className="visually-hidden"
              name={`heard-${assignment.speaking_attempt_id}`}
              value="unclear"
              checked={heard === 'unclear'}
              onChange={() => setHeard('unclear')}
            />
            <span className="option-mark" aria-hidden="true">
              {heard === 'unclear' ? '●' : '○'}
            </span>
            <span>
              <b>聞き取れなかった</b>
            </span>
          </label>
        </div>
      </fieldset>

      <ConfidencePicker
        value={confidence}
        onChange={setConfidence}
        name={`lconf-${assignment.speaking_attempt_id}`}
        legend="その聞き取りへの確信度（1〜4）"
      />

      <button type="button" className="primary full" disabled={!ready} onClick={() => onSubmit({ heard_key: heard, confidence_1_4: confidence })}>
        <Send size={15} aria-hidden="true" /> 回答を確定する
      </button>
      {!ready && (
        <Notice>候補の選択と確信度（1〜4）の両方がそろうと提出できます。</Notice>
      )}
    </div>
  )
}
