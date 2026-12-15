/** 画面をまたいで使う小さな部品。状態を持たない。 */

export function Head({ eyebrow, title, text, actions }) {
  return (
    <div className="hero">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      {actions}
    </div>
  )
}

export function Metric({ n, l, d, hint }) {
  return (
    <div className="card span3 metric">
      <div className="label">{l}</div>
      <div className="value">{n}</div>
      {d && <div className="delta">{d}</div>}
      {hint && <div className="muted metric-hint">{hint}</div>}
    </div>
  )
}

export function StatusTag({ tone = 'muted', children }) {
  const cls = tone === 'ok' ? 'status ok' : tone === 'bad' ? 'status' : 'status neutral'
  return <span className={cls}>{children}</span>
}

export function EmptyState({ children }) {
  return <div className="empty">{children}</div>
}

export function Notice({ children, tone = 'info' }) {
  return <div className={`notice ${tone === 'warn' ? 'warn' : ''}`}>{children}</div>
}

/**
 * 確信度 1〜4 の整数入力（FR-04-003 / §8「確信度は1〜4の整数、空欄不可」）。
 * 0〜100% のスライダーは要件違反なので置かない。未選択は null のまま。
 */
export const CONFIDENCE_LABELS = {
  1: '1 まったく自信がない',
  2: '2 あまり自信がない',
  3: '3 だいたい自信がある',
  4: '4 はっきり自信がある',
}

export function ConfidencePicker({ value, onChange, name, disabled, legend = '確信度（1〜4）' }) {
  return (
    <fieldset className="field" disabled={disabled}>
      <legend>{legend}</legend>
      <div className="choice-row">
        {[1, 2, 3, 4].map((c) => (
          <label key={c} className={`chip ${value === c ? 'on' : ''}`}>
            <input
              type="radio"
              className="visually-hidden"
              name={name}
              value={c}
              checked={value === c}
              onChange={() => onChange(c)}
            />
            <span aria-hidden="true">{value === c ? '●' : '○'}</span>
            {CONFIDENCE_LABELS[c]}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/**
 * 横棒グラフ。色だけに頼らず必ず数値を併記し、読み上げ用の表も持つ（C9 / §11）。
 */
export function BarChart({ rows, caption, unit = '件' }) {
  const max = Math.max(1, ...rows.map((r) => r.count))
  return (
    <div className="bar-chart" role="img" aria-label={caption}>
      {rows.map((r) => (
        <div className="bar-wrap" key={r.id}>
          <span className="bar-value">{r.suppressed ? '—' : r.count}</span>
          <div
            className={`bar ${r.alt ? 'alt' : ''}`}
            style={{ height: `${(r.count / max) * 100}%` }}
          />
          <span className="bar-label">{r.label}</span>
        </div>
      ))}
      <table className="visually-hidden">
        <caption>{caption}</caption>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th scope="row">{r.label}</th>
              <td>
                {r.suppressed ? '5人未満のため非表示' : `${r.count}${unit}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * 混同マップ。5人未満のセルは値を出さず「—」と理由を示す（§12）。
 * 色の濃さに加えて必ず数値／記号を併記する。
 */
export function ConfusionTable({ matrix, caption, keyLabel = '意図' }) {
  if (!matrix.rows.length) return <EmptyState>集計対象のデータがありません。</EmptyState>
  return (
    <div className="table-scroll">
      <table className="table confusion">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{keyLabel} \ 回答</th>
            {matrix.cols.map((c) => (
              <th scope="col" key={c} lang={c === 'undecided' || c === 'unclear' ? 'ja' : 'en'}>
                {c === 'undecided' ? '決められない' : c === 'unclear' ? '聞き取れず' : c}
              </th>
            ))}
            <th scope="col">計</th>
          </tr>
        </thead>
        <tbody>
          {matrix.rows.map((r) => (
            <tr key={r.key}>
              <th scope="row" lang="en">
                {r.key}
              </th>
              {r.cells.map((c) => {
                const pct = r.total ? Math.round((c.count / r.total) * 100) : 0
                return (
                  <td
                    key={c.col}
                    className={`cm ${c.isDiagonal ? 'diag' : ''} ${c.suppressed ? 'sup' : ''}`}
                    title={
                      c.suppressed
                        ? '寄与人数が5人未満のため非表示（§12 匿名化）'
                        : `${c.count}件 / ${c.students}人`
                    }
                  >
                    {c.count === 0 ? (
                      <span className="muted">0</span>
                    ) : c.suppressed ? (
                      <span className="muted">—</span>
                    ) : (
                      <>
                        <b>{c.count}</b>
                        <span className="cm-sub">{pct}%</span>
                      </>
                    )}
                  </td>
                )
              })}
              <td>{r.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        セル内は「回答件数」と行内比率。<b>寄与した生徒が5人未満のセルは「—」</b>にして
        個人が推定できないようにしています（§12）。
      </p>
    </div>
  )
}
