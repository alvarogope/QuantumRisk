import { PORTFOLIO_VALUE, N_QUBITS, CONFIDENCE, N_BINS } from './config'
import { usd, pct } from './format'

// Plain-language read-outs of the results. tone: 'positive' | 'caution' | 'negative'
export function buildAssessment({ optionData, varData, strike }) {
  const items        = []
  const ticker       = optionData.ticker
  const vol          = parseFloat(optionData.volatility_pct)
  const spot         = optionData.current_price
  const classicalOpt = optionData.classical?.option_price
  const quantumOpt   = optionData.quantum?.option_price
  const classicalVar = varData.classical?.var ?? 0
  const varPct       = (classicalVar / PORTFOLIO_VALUE) * 100
  const confidence   = `${Math.round(CONFIDENCE * 100)}%`

  // Volatility
  if (vol < 15) {
    items.push({ label: 'Volatility', status: 'Low', tone: 'positive',
      text: `${ticker} has been historically stable, so option premiums are relatively cheap.` })
  } else if (vol <= 30) {
    items.push({ label: 'Volatility', status: 'Moderate', tone: 'caution',
      text: `Option pricing reflects normal market uncertainty for ${ticker}.` })
  } else {
    items.push({ label: 'Volatility', status: 'High', tone: 'negative',
      text: `At ${pct(vol, 1)} annualized, premiums are elevated and the price is highly uncertain.` })
  }

  // Daily risk
  if (varPct < 1) {
    items.push({ label: 'Daily risk', status: 'Low', tone: 'positive',
      text: `A ${usd(PORTFOLIO_VALUE, 0)} position has a ${confidence} chance of losing less than ${usd(classicalVar, 0)} in one trading day.` })
  } else if (varPct <= 2) {
    items.push({ label: 'Daily risk', status: 'Moderate', tone: 'caution',
      text: `A one-day loss of ${usd(classicalVar, 0)} (${pct(varPct)}) is plausible. Check that this position size fits your risk tolerance.` })
  } else {
    items.push({ label: 'Daily risk', status: 'High', tone: 'negative',
      text: `A one-day loss of ${pct(varPct)} is plausible. Consider a smaller position or hedging with puts.` })
  }

  // Method agreement
  if (classicalOpt != null && quantumOpt != null) {
    if (classicalOpt === 0 && quantumOpt === 0) {
      items.push({ label: 'Method agreement', status: 'High', tone: 'positive',
        text: 'Both methods value this out-of-the-money option at roughly zero.' })
    } else if (classicalOpt > 0) {
      // With 3 qubits, typical gaps are 0–13%, mostly from the bin that straddles the strike.
      const diff = (Math.abs(classicalOpt - quantumOpt) / classicalOpt) * 100
      if (diff < 5) {
        items.push({ label: 'Method agreement', status: 'High', tone: 'positive',
          text: `Quantum and classical prices are within ${pct(diff, 1)} of each other.` })
      } else if (diff <= 15) {
        items.push({ label: 'Method agreement', status: 'Moderate', tone: 'caution',
          text: `Prices differ by ${pct(diff, 1)}, which is expected with ${N_QUBITS}-qubit (${N_BINS}-bin) discretization.` })
      } else {
        items.push({ label: 'Method agreement', status: 'Low', tone: 'negative',
          text: `Prices differ by ${pct(diff, 1)}. The ${N_QUBITS}-qubit model is too coarse for this asset; more qubits would close the gap.` })
      }
    }
  }

  // Moneyness
  if (strike != null && spot != null && strike > spot * 1.3) {
    items.push({ label: 'Moneyness', status: 'Deep OTM', tone: 'caution',
      text: 'The strike is well above the current price: low probability of profit, with the loss limited to the premium paid.' })
  }

  return items
}
