import axios from 'axios'

const BASE_URL = import.meta.env.VITE_API_URL || 'https://quantum-risk.vercel.app'

export const fetchMarketData = async (ticker) => {
    const response = await axios.get(`${BASE_URL}/market-data/${encodeURIComponent(ticker)}`)
    return response.data
}

export const analyze = async (params) => {
    const response = await axios.post(`${BASE_URL}/analyze`, params)
    return response.data
}

export const errorMessage = (err) => {
    const detail = err.response?.data?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail) && detail.length) {
        return detail.map(d => d.msg?.replace(/^Value error, /, '')).filter(Boolean).join(' ')
    }
    return 'Could not reach the analysis service. Try again in a moment.'
}
