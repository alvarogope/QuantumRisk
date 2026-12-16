export const usd = (v, digits = 2) =>
  v == null || Number.isNaN(Number(v))
    ? '—'
    : Number(v).toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })

export const pct = (v, digits = 2) =>
  v == null || Number.isNaN(Number(v)) ? '—' : `${Number(v).toFixed(digits)}%`

export const signedPct = (v, digits = 1) =>
  v == null || !Number.isFinite(v) ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}%`
