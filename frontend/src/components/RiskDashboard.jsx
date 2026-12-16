import OptionPrice from './OptionPrice'
import ValueAtRisk from './ValueAtRisk'
import { buildAssessment } from '../assessment'
import { PORTFOLIO_VALUE, N_SIMULATIONS, N_QUBITS, N_BINS, RISK_FREE_RATE, CONFIDENCE } from '../config'
import { usd } from '../format'

export default function RiskDashboard({ results, stale }) {
  const { optionData, varData, strike, months } = results
  const assessment = buildAssessment(results)

  return (
    <div className={`results${stale ? ' results--stale' : ''}`} aria-busy={stale}>
      <section className="summary" aria-label="Market data">
        <h2 className="summary-ticker">{optionData.ticker}</h2>
        <dl className="summary-stats">
          <div>
            <dt>Spot price</dt>
            <dd>{usd(optionData.current_price)}</dd>
          </div>
          <div>
            <dt>Volatility</dt>
            <dd>{optionData.volatility_pct}%<span className="dd-sub">1Y, annualized</span></dd>
          </div>
          <div>
            <dt>Strike</dt>
            <dd>{usd(strike, 0)}</dd>
          </div>
          <div>
            <dt>Expiry</dt>
            <dd>{months} mo</dd>
          </div>
        </dl>
      </section>

      <div className="grid-2">
        <OptionPrice
          classical={optionData.classical?.option_price}
          quantum={optionData.quantum?.option_price}
          stdError={optionData.classical?.std_error}
          months={months}
        />
        <ValueAtRisk
          classicalVar={varData.classical?.var}
          quantumVar={varData.quantum?.var}
        />
      </div>

      <section className="card" aria-labelledby="assessment-title">
        <header className="card-head">
          <h2 id="assessment-title" className="card-title">Assessment</h2>
        </header>
        <ul className="assessment">
          {assessment.map(item => (
            <li key={item.label} className="assessment-item">
              <div className="assessment-label">
                {item.label}
                <span className={`status status--${item.tone}`}>{item.status}</span>
              </div>
              <p className="assessment-text">{item.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <details className="method">
        <summary>How these numbers are calculated</summary>
        <dl className="method-list">
          <dt>Market data</dt>
          <dd>
            One year of daily closes from Yahoo Finance. Volatility is the standard deviation of
            daily log returns × √252.
          </dd>
          <dt>Call option</dt>
          <dd>
            A European call gives the right to buy at the strike on expiry. It is priced as the
            discounted expected payoff under geometric Brownian motion with a {RISK_FREE_RATE * 100}%
            risk-free rate.
          </dd>
          <dt>Classical Monte Carlo</dt>
          <dd>
            {N_SIMULATIONS.toLocaleString('en-US')} simulated prices at expiry. Error shrinks as
            O(1/√N); the standard error is shown next to the price.
          </dd>
          <dt>Quantum amplitude estimation</dt>
          <dd>
            The price distribution is split into {N_BINS} bins ({N_QUBITS} qubits), evenly spaced in
            log-price, with the outer bins covering the tails. Iterative amplitude estimation (IQAE)
            then estimates the expected payoff, with error shrinking as O(1/N) in the number of
            queries, a quadratic speedup. Differences from the classical result come mostly from
            the bin that contains the strike; more qubits bring them closer.
          </dd>
          <dt>Value at risk</dt>
          <dd>
            The loss that a {usd(PORTFOLIO_VALUE, 0)} position should not exceed over one trading
            day, {Math.round(CONFIDENCE * 100)}% of the time, assuming zero expected return over
            the day. The quantum figure is derived from an at-the-money call priced with IQAE,
            whose value is proportional to the spread of returns.
          </dd>
        </dl>
      </details>
    </div>
  )
}
