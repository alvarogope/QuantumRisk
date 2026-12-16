import { useState } from 'react'
import AnalysisForm from './components/AnalysisForm'
import RiskDashboard from './components/RiskDashboard'
import { analyze, errorMessage } from './api/quantumRisk'
import { PORTFOLIO_VALUE, N_SIMULATIONS, N_QUBITS, RISK_FREE_RATE, CONFIDENCE } from './config'
import './App.css'

export default function App() {
  const [results, setResults] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState(null)

  const runAnalysis = async ({ ticker, strike, months }) => {
    setLoading(true)
    setError(null)
    try {
      const { option, var: varData } = await analyze({
        ticker,
        strike,
        time_horizon:     months / 12,
        risk_free_rate:   RISK_FREE_RATE,
        n_simulations:    N_SIMULATIONS,
        n_qubits:         N_QUBITS,
        portfolio_value:  PORTFOLIO_VALUE,
        var_horizon:      1 / 252,
        confidence_level: CONFIDENCE,
      })
      setResults({ optionData: option, varData, strike, months })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page">
      <header className="masthead">
        <h1 className="wordmark">QuantumRisk</h1>
        <p className="tagline">
          Price a call option and estimate one-day value at risk using classical Monte Carlo
          and quantum amplitude estimation.
        </p>
      </header>

      <main>
        <AnalysisForm onSubmit={runAnalysis} loading={loading} />

        {error && <div className="alert" role="alert">{error}</div>}

        <div className="progress" role="status" aria-live="polite">
          {loading && (
            <>
              <span className="spinner" aria-hidden="true" />
              Running simulations. This can take a few seconds.
            </>
          )}
        </div>

        {results ? (
          <RiskDashboard results={results} stale={loading} />
        ) : (
          !loading && !error && (
            <p className="empty">Choose a ticker and run the analysis to see results.</p>
          )
        )}
      </main>
    </div>
  )
}
