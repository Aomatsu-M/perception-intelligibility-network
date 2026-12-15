/**
 * 音声ファイルの解決（04.md「音声はユーザーが後日録音して配置する」方針）。
 *
 * 教材データ等/04/audio/ に置かれた mp3 等をビルド時に列挙する。
 * **1本も置かれていなくてもビルドと実行は成功する**。その場合 urlFor() は null を返し、
 * 呼び出し側（AudioPlayer）が再生ボタンを disabled にして「音声ファイル未配置」と表示する。
 * 録音仕様は 教材データ等/04/audio/README.md を参照。
 */

const modules = import.meta.glob('../../../教材データ等/04/audio/*.{mp3,m4a,wav,ogg}', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** ファイル名（basename）→ 実 URL */
const BY_NAME = {}
for (const [path, url] of Object.entries(modules)) {
  BY_NAME[path.split('/').pop()] = url
}

export const AUDIO_FILE_COUNT = Object.keys(BY_NAME).length

/**
 * stimuli.json の audio_uri（例 "audio/stim-rl-01.mp3"）から実 URL を返す。
 * 未配置なら null。
 */
export function urlFor(audioUri) {
  if (!audioUri) return null
  return BY_NAME[audioUri.split('/').pop()] || null
}

/** 再生速度の選択肢（§11 アクセシビリティ: 0.75〜1.25倍） */
export const PLAYBACK_RATES = [0.75, 1.0, 1.25]

/* ------------------------------------------------------------------ */
/* 録音（getUserMedia + MediaRecorder）                                */
/* ------------------------------------------------------------------ */

export function recordingSupport() {
  if (typeof window === 'undefined') return { ok: false, reason: 'ブラウザ環境ではありません' }
  if (!window.isSecureContext)
    return {
      ok: false,
      reason: 'HTTPS または localhost でないため、ブラウザがマイクを許可しません',
    }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
    return { ok: false, reason: 'このブラウザは getUserMedia に対応していません' }
  if (typeof window.MediaRecorder === 'undefined')
    return { ok: false, reason: 'このブラウザは MediaRecorder に対応していません' }
  return { ok: true, reason: '' }
}

/**
 * 録音を開始する。失敗しても例外を投げず、理由つきで null を返す（授業を止めない）。
 * @returns {Promise<{recorder: MediaRecorder, stop: () => Promise<Blob>}|null>}
 */
export async function startRecording() {
  const support = recordingSupport()
  if (!support.ok) return { error: support.reason }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const recorder = new MediaRecorder(stream)
    const chunks = []
    recorder.addEventListener('dataavailable', (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data)
    })
    recorder.start()
    const stop = () =>
      new Promise((resolve) => {
        recorder.addEventListener(
          'stop',
          () => {
            stream.getTracks().forEach((t) => t.stop())
            resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }))
          },
          { once: true },
        )
        recorder.stop()
      })
    return { recorder, stop, error: null }
  } catch (err) {
    const name = err && err.name
    const reason =
      name === 'NotAllowedError'
        ? 'マイクの使用が許可されませんでした'
        : name === 'NotFoundError'
          ? 'マイクが見つかりませんでした'
          : `録音を開始できませんでした（${name || 'unknown'}）`
    return { error: reason }
  }
}
