import axios from 'axios'

const BASE_URL = 'https://quantum-risk.vercel.app'

export const fetchMarketData = async (ticker) => {
    const response = await axios.get(`${BASE_URL}/market-data/${encodeURIComponent(ticker)}`)
    return response.data
}

export const priceOption = async (params) => {
    const response = await axios.post(`${BASE_URL}/price-option`, params)
    return response.data
}

export const portfolioVar = async (params) => {
    const response = await axios.post(`${BASE_URL}/portfolio-var`, params)
    return response.data
}

// Option price and VaR in one request. Falls back to the two older endpoints
// when the deployed backend predates /analyze (its 404 says "Not Found").
export const analyze = async (params) => {
    try {
        const response = await axios.post(`${BASE_URL}/analyze`, params)
        return response.data
    } catch (err) {
        if (err.response?.status !== 404 || err.response?.data?.detail !== 'Not Found') throw err
        const { portfolio_value, var_horizon, confidence_level, ...option } = params
        const [optionData, varData] = await Promise.all([
            priceOption(option),
            portfolioVar({
                tickers: [params.ticker],
                weights: [1.0],
                portfolio_value,
                time_horizon: var_horizon,
                confidence_level,
                n_simulations: params.n_simulations,
                n_qubits: params.n_qubits,
            }),
        ])
        return { option: optionData, var: varData }
    }
}

// FastAPI returns a string for handled errors and a list of issues for validation errors.
export const errorMessage = (err) => {
    const detail = err.response?.data?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail) && detail.length) {
        return detail.map(d => d.msg?.replace(/^Value error, /, '')).filter(Boolean).join(' ')
    }
    return 'Could not reach the analysis service. Try again in a moment.'
}
