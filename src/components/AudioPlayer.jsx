import { useEffect, useRef, useState } from 'react'
import { Volume2, VolumeX, Pause } from 'lucide-react'
import { PLAYBACK_RATES, urlFor } from '../lib/audio.js'

/**
 * 刺激音声の再生（§11「再生速度0.75〜1.25倍に対応する」）。
 *
 * 音声ファイルは後日ユーザーが 教材データ等/04/audio/ へ配置する運用のため、
 * **ファイルが無い場合も機能を止めない**。再生ボタンを disabled にし、
 * 「音声ファイル未配置」と理由・置き場所・想定ファイル名を明示する。
 */
export default function AudioPlayer({ audioUri, label, onRateChange, disabled, missingNote }) {
  const url = urlFor(audioUri)
  const ref = useRef(null)
  const [rate, setRate] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (ref.current) ref.current.playbackRate = rate
  }, [rate, url])

  const missing = !url
  const fileName = (audioUri || '').split('/').pop()

  const toggle = () => {
    const el = ref.current
    if (!el) return
    if (playing) {
      el.pause()
      return
    }
    el.currentTime = 0
    el.playbackRate = rate
    el.play().catch((e) => setError(`再生できませんでした（${e.name || 'error'}）`))
  }

  return (
    <div className="audio-box">
      <div className="audio-row">
        <button
          type="button"
          className="secondary"
          onClick={toggle}
          disabled={missing || disabled}
          aria-describedby={missing ? `missing-${fileName}` : undefined}
        >
          {missing ? (
            <VolumeX size={17} aria-hidden="true" />
          ) : playing ? (
            <Pause size={17} aria-hidden="true" />
          ) : (
            <Volume2 size={17} aria-hidden="true" />
          )}
          {missing ? '再生できません' : playing ? '停止' : (label || '音声を再生')}
        </button>

        <fieldset className="rate-row" disabled={missing || disabled}>
          <legend className="visually-hidden">再生速度</legend>
          {PLAYBACK_RATES.map((r) => (
            <label key={r} className={`chip small ${rate === r ? 'on' : ''}`}>
              <input
                type="radio"
                className="visually-hidden"
                name={`rate-${fileName || 'none'}`}
                checked={rate === r}
                onChange={() => {
                  setRate(r)
                  if (r !== 1 && onRateChange) onRateChange(r)
                }}
              />
              ×{r.toFixed(2).replace(/0$/, '')}
            </label>
          ))}
        </fieldset>
      </div>

      {!missing && (
        <audio
          ref={ref}
          src={url}
          preload="none"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => setError('音声の読み込みに失敗しました')}
        >
          <track kind="captions" />
        </audio>
      )}

      {missing && (
        <p className="audio-missing" id={`missing-${fileName}`}>
          {missingNote || (
            <>
              <b>音声ファイル未配置</b>
              {' — '}
              <code>教材データ等/04/audio/{fileName}</code> がまだ置かれていません。
              録音仕様は <code>教材データ等/04/audio/README.md</code> にあります。
              <br />
              音声が無くても入力・集計・提出は通常どおり行えます（紙で聞いた内容を入力してください）。
            </>
          )}
        </p>
      )}
      {error && <p className="audio-missing">{error}</p>}
      {rate !== 1 && !missing && (
        <p className="muted">
          再生速度 ×{rate} を使用中。速度変更は「支援」として利用ログに記録されます（§11）。
        </p>
      )}
    </div>
  )
}
