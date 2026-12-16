import { PORTFOLIO_VALUE, CONFIDENCE } from '../config'
import { usd, pct } from '../format'

export default function ValueAtRisk({ classicalVar, quantumVar }) {
  const c = classicalVar ?? 0
  const q = quantumVar ?? 0
  const cPct = (c / PORTFOLIO_VALUE) * 100
  // The 8-bin quantum estimate can overshoot the position value; cap the displayed share.
  const qPct = Math.min((q / PORTFOLIO_VALUE) * 100, 100)
  const overshoot = q > PORTFOLIO_VALUE

  return (
    <section className="card" aria-labelledby="var-title">
      <header className="card-head">
        <h2 id="var-title" className="card-title">Value at risk</h2>
        <span className="card-meta">1 day · {Math.round(CONFIDENCE * 100)}% · {usd(PORTFOLIO_VALUE, 0)} position</span>
      </header>

      <table className="table">
        <thead>
          <tr>
            <th scope="col"><span className="visually-hidden">Method</span></th>
            <th scope="col">Loss</th>
            <th scope="col">Share</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">
              Classical Monte Carlo
              <span className="table-sub">Simulated return distribution</span>
            </th>
            <td>{usd(c, 0)}</td>
            <td className="muted">{pct(cPct)}</td>
          </tr>
          <tr>
            <th scope="row">
              Quantum amplitude estimation
              <span className="table-sub">Proxy via IQAE pricing</span>
            </th>
            <td>
              {usd(q, 0)}
              {overshoot && <sup className="footnote-ref" aria-label="see note">*</sup>}
            </td>
            <td className="muted">{pct(qPct)}</td>
          </tr>
        </tbody>
      </table>

      {overshoot && (
        <p className="card-note">
          * Exceeds the position value. The 8-bin quantum model is a coarse approximation here.
        </p>
      )}
    </section>
  )
}
