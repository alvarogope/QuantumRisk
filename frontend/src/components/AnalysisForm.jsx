import { useRef, useState } from 'react'
import { fetchMarketData } from '../api/quantumRisk'
import { usd } from '../format'

const SUGGESTIONS = ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'JPM', 'SPY']

const STRIKE_MIN = 1
const STRIKE_MAX = 10_000
const MONTHS_MIN = 1
const MONTHS_MAX = 60
const DEFAULT_STRIKE = 185
const DEFAULT_MONTHS = 3

const clampInt = (s, min, max, fallback) => {
  const n = parseInt(s, 10)
  return Number.isNaN(n) ? fallback : Math.max(min, Math.min(max, n))
}

export default function AnalysisForm({ onSubmit, loading }) {
  const [ticker, setTicker] = useState('AAPL')
  const [strike, setStrike] = useState(String(DEFAULT_STRIKE))
  const [months, setMonths] = useState(String(DEFAULT_MONTHS))
  const [spot, setSpot]     = useState(null) // { ticker, price }
  const [fetchingSpot, setFetchingSpot] = useState(false)

  const lastFetched = useRef(null)
  const requestId   = useRef(0)

  const normalizedTicker = ticker.trim().toUpperCase()

  // Look up the spot price and default the strike to 5% above it.
  // Only the most recent request is allowed to update state.
  const loadSpot = async (raw) => {
    const t = raw.trim().toUpperCase()
    if (!t || t === lastFetched.current) return
    lastFetched.current = t
    const id = ++requestId.current
    setFetchingSpot(true)
    try {
      const { current_price: price } = await fetchMarketData(t)
      if (id !== requestId.current) return
      if (price > 0) {
        setSpot({ ticker: t, price })
        setStrike(String(Math.round(price * 1.05)))
      } else {
        setSpot(null)
      }
    } catch {
      if (id === requestId.current) setSpot(null)
    } finally {
      if (id === requestId.current) setFetchingSpot(false)
    }
  }

  const pickTicker = (t) => {
    setTicker(t)
    loadSpot(t)
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!normalizedTicker) return
    const s = clampInt(strike, STRIKE_MIN, STRIKE_MAX, DEFAULT_STRIKE)
    const m = clampInt(months, MONTHS_MIN, MONTHS_MAX, DEFAULT_MONTHS)
    setStrike(String(s))
    setMonths(String(m))
    onSubmit({ ticker: normalizedTicker, strike: s, months: m })
  }

  // Strike hint: show moneyness against the spot price for the current ticker
  const strikeNum  = clampInt(strike, STRIKE_MIN, STRIKE_MAX, DEFAULT_STRIKE)
  const knownSpot  = spot && spot.ticker === normalizedTicker ? spot.price : null
  const moneyness  = knownSpot ? (strikeNum / knownSpot - 1) * 100 : null
  const farAbove   = knownSpot != null && strikeNum > knownSpot * 3

  let strikeHint
  if (fetchingSpot) {
    strikeHint = 'Fetching spot price…'
  } else if (knownSpot != null) {
    const rel = Math.abs(moneyness) < 0.05
      ? 'at spot'
      : `${Math.abs(moneyness).toFixed(1)}% ${moneyness > 0 ? 'above' : 'below'} spot`
    strikeHint = `Spot ${usd(knownSpot)} · ${rel}`
  } else {
    strikeHint = 'Defaults to 5% above spot'
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <div className="field field--ticker">
        <label className="label" htmlFor="ticker">Ticker</label>
        <input
          id="ticker"
          className="input input--ticker"
          type="text"
          value={ticker}
          onChange={e => setTicker(e.target.value.toUpperCase())}
          onBlur={() => loadSpot(ticker)}
          placeholder="e.g. AAPL"
          maxLength={10}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="characters"
          required
        />
        <div className="chips" role="group" aria-label="Suggested tickers">
          {SUGGESTIONS.map(t => (
            <button
              key={t}
              type="button"
              className="chip"
              aria-pressed={normalizedTicker === t}
              onClick={() => pickTicker(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label className="label" htmlFor="strike">Strike price</label>
        <div className="affix">
          <span className="affix-text" aria-hidden="true">$</span>
          <input
            id="strike"
            className="input input--num"
            type="number"
            inputMode="numeric"
            value={strike}
            onChange={e => setStrike(e.target.value)}
            onBlur={() => setStrike(String(clampInt(strike, STRIKE_MIN, STRIKE_MAX, DEFAULT_STRIKE)))}
            min={STRIKE_MIN}
            max={STRIKE_MAX}
            step={1}
            readOnly={fetchingSpot}
            aria-describedby="strike-hint"
          />
        </div>
        <p id="strike-hint" className={`hint${farAbove ? ' hint--warn' : ''}`} aria-live="polite">
          {farAbove ? 'Far above spot. The option is likely worthless.' : strikeHint}
        </p>
      </div>

      <div className="field">
        <label className="label" htmlFor="months">Time to expiry</label>
        <div className="affix">
          <input
            id="months"
            className="input input--num"
            type="number"
            inputMode="numeric"
            value={months}
            onChange={e => setMonths(e.target.value)}
            onBlur={() => setMonths(String(clampInt(months, MONTHS_MIN, MONTHS_MAX, DEFAULT_MONTHS)))}
            min={MONTHS_MIN}
            max={MONTHS_MAX}
            step={1}
            aria-describedby="months-hint"
          />
          <span className="affix-text affix-text--end" aria-hidden="true">months</span>
        </div>
        <p id="months-hint" className="hint">1 to 60 months</p>
      </div>

      <div className="field field--submit">
        <button className="button" type="submit" disabled={loading || !normalizedTicker}>
          {loading ? 'Running…' : 'Run analysis'}
        </button>
      </div>
    </form>
  )
}
