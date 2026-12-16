import axios from 'axios'

// Set VITE_API_URL (e.g. in a Vercel preview environment) to point at another backend.
const BASE_URL = import.meta.env.VITE_API_URL || 'https://quantum-risk.vercel.app'

export const fetchMarketData = async (ticker) => {
    const response = await axios.get(`${BASE_URL}/market-data/${encodeURIComponent(ticker)}`)
    return response.data
}

// Option price and VaR in one request: { option, var }
export const analyze = async (params) => {
    const response = await axios.post(`${BASE_URL}/analyze`, params)
    return response.data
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
