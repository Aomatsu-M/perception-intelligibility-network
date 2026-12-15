import { useMemo, useState } from 'react'
import { FilePenLine, Lock, RotateCcw } from 'lucide-react'
import AudioPlayer from './AudioPlayer.jsx'
import { ConfidencePicker, EmptyState, Head, Notice, StatusTag } from './ui.jsx'
import { EVENT, phaseIndex } from '../lib/session.js'

const CONTEXT_JA = {
  word_alone: '単語単独',
  short_sentence: '短文内',
  rich_context: '文脈付き文',
}
const NOISE_JA = { none: '雑音なし', low: '雑音あり（弱）', mid: '雑音あり（強）' }

/**
 * 生徒・構造化入力（§9-2 / FR-04-003）。
 *
 * - 全文転記はさせない。選択・対立候補・確信度1〜4・手掛かりタグだけ。
 * - 既選択のプリセットを一切持たない（C1）。すべて未選択から始まる。
 * - 確定は不可逆。訂正は version を上げた別レコードとして append する（FR-04-004）。
 * - 正誤は「決定論的集計」フェーズに入るまで開示しない。
 */
export default function StudentPerception({
  session,
  state,
  stimById,
  stimulusIds,
  cueTags,
  phase,
  append,
  say,
}) {
  const revealed = phaseIndex(phase) >= phaseIndex('aggregate')
  const nextId = stimulusIds.find((id) => !state.perception[id]) || null
  const [current, setCurrent] = useState(nextId)
  const [revisingId, setRevisingId] = useState(null)

  const target = current && !state.perception[current] ? current : nextId
  const done = stimulusIds.filter((id) => state.perception[id]).length

  return (
    <>
      <Head
        eyebrow={`PERCEPTION · ${done} / ${stimulusIds.length} 件確定`}
        title={target ? '紙で聞いたあと、選ぶ。' : '初答をすべて固定しました。'}
        text={
          target
            ? '全文は書き写しません。「選んだ候補」「迷った対立候補」「確信度1〜4」「注目した手掛かり」だけを入力します。'
            : '確定した回答は上書きできません。考えが変わったときは、別の版として訂正を残します。'
        }
      />

      <div className="grid">
        {target ? (
          <div className="card span12">
            <PerceptionForm
              key={target}
              stimulus={stimById[target]}
              index={stimulusIds.indexOf(target) + 1}
              count={stimulusIds.length}
              cueTags={cueTags}
              onRate={(r) =>
                append(EVENT.PLAYBACK_RATE_USED, { stimulus_id: target, rate: r, context: 'perception' })
              }
              onLock={(payload) => {
                append(EVENT.PERCEPTION_LOCKED, {
                  ...payload,
                  session_id: session.id,
                  stimulus_id: target,
                  version: 1,
                  supersedes_id: null,
                })
                say('初答を固定しました。上書きはできません')
                setCurrent(null)
              }}
            />
          </div>
        ) : (
          <div className="card span12">
            <div className="paper-box">
              <div className="paper-icon" aria-hidden="true">
                <FilePenLine />
              </div>
              <b>次は紙です。</b>
              <p className="muted">
                最小対立例を聞き比べ、「なぜ違って聞こえるのか」の仮説を紙に書いてから、
                発話フェーズへ進みます。
              </p>
            </div>
          </div>
        )}

        <div className="card span12">
          <div className="card-head">
            <h2>確定済みの初答</h2>
            <StatusTag tone={done === stimulusIds.length ? 'ok' : 'muted'}>
              {done} / {stimulusIds.length} 件
            </StatusTag>
          </div>

          {done === 0 ? (
            <EmptyState>まだ確定した回答がありません。</EmptyState>
          ) : (
            <ul className="answer-list">
              {stimulusIds.map((id, i) => {
                const r = state.perception[id]
                const s = stimById[id]
                const revs = state.perceptionRevisions[id] || []
                const latest = revs.length ? revs[revs.length - 1] : r
                if (!r) return null
                return (
                  <li key={id}>
                    <span className="answer-no" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div>
                      <div className="row-title">
                        <span lang="en">{r.selected_key}</span>
                        {' ・確信度 '}
                        {r.confidence_1_4}
                        {' ・手掛かり '}
                        {cueTags.find((c) => c.id === r.cue_tag)?.label_ja || '—'}
                      </div>
                      <div className="row-sub">
                        {s.id}（{CONTEXT_JA[s.context_code]} / {NOISE_JA[s.noise_level]} / 話者{' '}
                        {s.speaker_code}）
                        {r.alternative_key ? ` ・迷った候補 ${r.alternative_key}` : ''}
                        {revs.length > 0 && (
                          <>
                            {' ／ '}
                            <b>
                              訂正 v{latest.version}: {latest.selected_key}（確信度{' '}
                              {latest.confidence_1_4}）
                            </b>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="answer-actions">
                      {revealed ? (
                        <span className={`verdict ${latest.selected_key === s.correct_key ? 'ok' : 'ng'}`}>
                          <span aria-hidden="true">
                            {latest.selected_key === s.correct_key ? '○' : '×'}
                          </span>
                          {latest.selected_key === s.correct_key ? '一致' : `正答 ${s.correct_key}`}
                        </span>
                      ) : (
                        <span className="pill">
                          <Lock size={11} aria-hidden="true" /> 集計後に開示
                        </span>
                      )}
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => setRevisingId(revisingId === id ? null : id)}
                        aria-expanded={revisingId === id}
                      >
                        <RotateCcw size={13} aria-hidden="true" /> 訂正を別版で残す
                      </button>
                    </div>

                    {revisingId === id && (
                      <div className="revise-box">
                        <Notice>
                          原記録は消えません。訂正は <b>version {(revs.length || 0) + 2}</b> の
                          別レコードとして追記されます（FR-04-004）。
                        </Notice>
                        <PerceptionForm
                          stimulus={s}
                          index={i + 1}
                          count={stimulusIds.length}
                          cueTags={cueTags}
                          compact
                          submitLabel="訂正を別版として保存"
                          onLock={(payload) => {
                            append(EVENT.PERCEPTION_REVISED, {
                              ...payload,
                              session_id: session.id,
                              stimulus_id: id,
                              version: (revs.length || 0) + 2,
                              supersedes_id: r.id || `${id}-v1`,
                            })
                            say(`訂正を version ${(revs.length || 0) + 2} として保存しました`)
                            setRevisingId(null)
                          }}
                        />
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </>
  )
}

/** 入力フォーム本体。初答にも訂正にも同じものを使う */
function PerceptionForm({
  stimulus,
  index,
  count,
  cueTags,
  onLock,
  onRate,
  compact,
  submitLabel = '初答を確定する（上書き不可）',
}) {
  const [selected, setSelected] = useState('')
  const [alternative, setAlternative] = useState('')
  const [confidence, setConfidence] = useState(null)
  const [cue, setCue] = useState('')

  const options = useMemo(
    () =>
      stimulus.options
        .map((o) => ({ ...o }))
        .sort((a, b) => a.key.localeCompare(b.key))
        .concat([{ key: 'undecided', gloss: 'どちらとも決められない' }]),
    [stimulus],
  )

  const ready = selected && confidence && cue

  return (
    <div className={compact ? 'perception-form compact' : 'perception-form'}>
      {!compact && (
        <div className="card-head">
          <h2>
            刺激 {index} / {count}
          </h2>
          <span className="pill">
            {CONTEXT_JA[stimulus.context_code]} · {NOISE_JA[stimulus.noise_level]} · 速度 ×
            {stimulus.speed}
          </span>
        </div>
      )}

      <AudioPlayer
        audioUri={stimulus.audio_uri}
        label={`刺激 ${index} を再生`}
        onRateChange={onRate}
      />

      <fieldset className="field">
        <legend>聞こえた語を1つ選ぶ</legend>
        <div className="option-grid">
          {options.map((o) => (
            <label key={o.key} className={`option ${selected === o.key ? 'selected' : ''}`}>
              <input
                type="radio"
                className="visually-hidden"
                name={`sel-${stimulus.id}-${compact ? 'rev' : 'init'}`}
                value={o.key}
                checked={selected === o.key}
                onChange={() => {
                  setSelected(o.key)
                  if (alternative === o.key) setAlternative('')
                }}
              />
              <span className="option-mark" aria-hidden="true">
                {selected === o.key ? '●' : '○'}
              </span>
              <span>
                <b lang={o.key === 'undecided' ? 'ja' : 'en'}>
                  {o.key === 'undecided' ? 'どちらとも決められない' : o.key}
                </b>
                {o.key !== 'undecided' && <span className="muted"> · {o.gloss}</span>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="field">
        <label htmlFor={`alt-${stimulus.id}-${compact ? 'rev' : 'init'}`}>
          迷った対立候補（無ければ「なし」）
        </label>
        <select
          id={`alt-${stimulus.id}-${compact ? 'rev' : 'init'}`}
          value={alternative}
          onChange={(e) => setAlternative(e.target.value)}
        >
          <option value="">選んでください</option>
          <option value="none">なし</option>
          {stimulus.options
            .filter((o) => o.key !== selected)
            .map((o) => (
              <option key={o.key} value={o.key}>
                {o.key} · {o.gloss}
              </option>
            ))}
        </select>
      </div>

      <ConfidencePicker
        value={confidence}
        onChange={setConfidence}
        name={`conf-${stimulus.id}-${compact ? 'rev' : 'init'}`}
      />

      <div className="field">
        <label htmlFor={`cue-${stimulus.id}-${compact ? 'rev' : 'init'}`}>注目した手掛かり</label>
        <select
          id={`cue-${stimulus.id}-${compact ? 'rev' : 'init'}`}
          value={cue}
          onChange={(e) => setCue(e.target.value)}
        >
          <option value="">選んでください</option>
          {cueTags.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label_ja}
            </option>
          ))}
        </select>
        <p className="muted">{cueTags.find((c) => c.id === cue)?.hint_ja || ' '}</p>
      </div>

      <button
        type="button"
        className="primary full"
        disabled={!ready}
        onClick={() =>
          onLock({
            selected_key: selected,
            alternative_key: alternative === 'none' || alternative === '' ? null : alternative,
            confidence_1_4: confidence,
            cue_tag: cue,
            locked_at: new Date().toISOString(),
          })
        }
      >
        <Lock size={15} aria-hidden="true" /> {submitLabel}
      </button>
      {!ready && (
        <p className="muted">
          選択・確信度（1〜4）・手掛かりの3つがそろうと確定できます。確信度の空欄は認められません（§8）。
        </p>
      )}
    </div>
  )
}
