import { N_SIMULATIONS, N_QUBITS, N_BINS } from '../config'
import { usd, signedPct } from '../format'

const num = (v) => (v != null && !Number.isNaN(Number(v)) ? Number(v) : null)

export default function OptionPrice({ classical, quantum, stdError, months }) {
  const c = num(classical)
  const q = num(quantum)
  const diff = c != null && q != null && c > 0 ? ((q - c) / c) * 100 : null

  return (
    <section className="card" aria-labelledby="option-title">
      <header className="card-head">
        <h2 id="option-title" className="card-title">Call option price</h2>
        <span className="card-meta">European · {months} {months === 1 ? 'month' : 'months'}</span>
      </header>

      <table className="table">
        <tbody>
          <tr>
            <th scope="row">
              Classical Monte Carlo
              <span className="table-sub">
                {N_SIMULATIONS.toLocaleString('en-US')} paths
                {stdError != null && <> · ±{usd(stdError)} std. error</>}
              </span>
            </th>
            <td>{usd(c)}</td>
          </tr>
          <tr>
            <th scope="row">
              Quantum amplitude estimation
              <span className="table-sub">{N_QUBITS} qubits · {N_BINS} price bins</span>
            </th>
            <td>{usd(q)}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Quantum vs classical</th>
            <td>{signedPct(diff)}</td>
          </tr>
        </tfoot>
      </table>
    </section>
  )
}
