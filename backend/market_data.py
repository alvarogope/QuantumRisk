import logging
import re
import threading
import time

import numpy as np
import yfinance as yf

logger = logging.getLogger(__name__)

CACHE_TTL_SECONDS = 600
MIN_OBSERVATIONS = 20
TICKER_PATTERN = re.compile(r"^[A-Z0-9][A-Z0-9.\-^=]{0,11}$")


class TickerNotFoundError(ValueError):
    """
    The symbol is malformed or Yahoo Finance has no price history for it.
    Subclasses ValueError so request validation reports a malformed symbol as a 422.
    """


class MarketDataUnavailableError(Exception):
    """Yahoo Finance could not be reached or returned an error."""


_cache: dict[str, tuple[float, dict]] = {}
_cache_lock = threading.Lock()


def normalize_ticker(ticker: str) -> str:
    symbol = ticker.strip().upper()
    if not TICKER_PATTERN.match(symbol):
        raise TickerNotFoundError(f"'{ticker}' is not a valid ticker symbol.")
    return symbol


def _download_market_inputs(ticker: str) -> dict:
    try:
        hist = yf.Ticker(ticker).history(period="1y")
    except Exception as exc:
        logger.exception("Yahoo Finance request failed for %s", ticker)
        raise MarketDataUnavailableError("Market data is temporarily unavailable.") from exc

    prices = hist["Close"].dropna() if "Close" in hist else []
    if len(prices) < MIN_OBSERVATIONS:
        raise TickerNotFoundError(f"No price history found for '{ticker}'. Check the symbol is valid.")

    log_returns = np.log(prices / prices.shift(1)).dropna()
    vol = float(log_returns.std() * np.sqrt(252))
    return {
        "ticker": ticker,
        "current_price": float(prices.iloc[-1]),
        "volatility": vol,
        "volatility_pct": round(vol * 100, 2),
    }


def get_market_inputs(ticker: str) -> dict:
    """
    Latest close and annualized volatility (std of daily log returns × √252) over one year.
    Results are cached per ticker for CACHE_TTL_SECONDS, so one analysis touches Yahoo once.
    """
    symbol = normalize_ticker(ticker)
    now = time.monotonic()

    with _cache_lock:
        hit = _cache.get(symbol)
        if hit and now - hit[0] < CACHE_TTL_SECONDS:
            return dict(hit[1])

    data = _download_market_inputs(symbol)

    with _cache_lock:
        _cache[symbol] = (now, data)
    return dict(data)
