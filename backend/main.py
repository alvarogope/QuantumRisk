import logging
import os
from typing import Annotated

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator, model_validator

from classical_mc import price_european_call
from market_data import (
    MarketDataUnavailableError,
    TickerNotFoundError,
    get_market_inputs,
    normalize_ticker,
)
from quantum_mc import price_european_call_quantum
from risk_engine import calculate_portfolio_var, calculate_var_quantum

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("quantumrisk")

app = FastAPI(
    title="QuantumRisk API",
    description="Quantum vs Classical Monte Carlo for options pricing and VaR",
    version="1.1.0",
)

# Comma-separated list in ALLOWED_ORIGINS overrides the defaults.
DEFAULT_ORIGINS = [
    "https://quantum-risk-z9ez.vercel.app",
    "http://localhost:5173",
    "http://localhost:4173",
]
allowed_origins = [
    o.strip() for o in os.getenv("ALLOWED_ORIGINS", ",".join(DEFAULT_ORIGINS)).split(",") if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    # Vercel preview deployments of the frontend
    allow_origin_regex=os.getenv("ALLOWED_ORIGIN_REGEX", r"https://quantum-risk-z9ez-[a-z0-9-]+\.vercel\.app"),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


# ── Request models ────────────────────────────────────────────────────────────
# Bounds keep a single request from exhausting memory or the function's time limit.

Ticker  = Annotated[str, Field(min_length=1, max_length=12)]
Qubits  = Annotated[int, Field(ge=1, le=4, description="Price-register qubits; runtime grows quickly above 4")]
Sims    = Annotated[int, Field(ge=1_000, le=200_000)]
Seed    = Annotated[int | None, Field(default=None, ge=0, description="Fix for reproducible results")]


class OptionRequest(BaseModel):
    ticker: Ticker
    strike: float = Field(gt=0, le=1_000_000)
    time_horizon: float = Field(default=0.25, gt=0, le=10, description="Years to expiry")
    risk_free_rate: float = Field(default=0.05, ge=-0.05, le=0.25)
    n_simulations: Sims = 10_000
    n_qubits: Qubits = 3
    seed: Seed = None

    @field_validator("ticker")
    @classmethod
    def _ticker(cls, v: str) -> str:
        return normalize_ticker(v)


class PortfolioRequest(BaseModel):
    tickers: list[Ticker] = Field(min_length=1, max_length=10)
    weights: list[Annotated[float, Field(ge=0, le=1)]] = Field(min_length=1, max_length=10)
    portfolio_value: float = Field(default=100_000, gt=0, le=1e10)
    time_horizon: float = Field(default=1 / 252, gt=0, le=1, description="Years; 1/252 is one trading day")
    confidence_level: float = Field(default=0.95, ge=0.5, le=0.999)
    n_simulations: Sims = 10_000
    n_qubits: Qubits = 3
    seed: Seed = None

    @field_validator("tickers")
    @classmethod
    def _tickers(cls, v: list[str]) -> list[str]:
        return [normalize_ticker(t) for t in v]

    @model_validator(mode="after")
    def _weights(self):
        if len(self.tickers) != len(self.weights):
            raise ValueError(f"Got {len(self.tickers)} tickers but {len(self.weights)} weights; they must match.")
        if abs(sum(self.weights) - 1.0) > 1e-6:
            raise ValueError("Weights must sum to 1.0.")
        return self


class AnalyzeRequest(OptionRequest):
    portfolio_value: float = Field(default=100_000, gt=0, le=1e10)
    var_horizon: float = Field(default=1 / 252, gt=0, le=1, description="VaR horizon in years")
    confidence_level: float = Field(default=0.95, ge=0.5, le=0.999)


# ── Error handling ────────────────────────────────────────────────────────────

@app.exception_handler(TickerNotFoundError)
async def _ticker_not_found(_: Request, exc: TickerNotFoundError):
    return JSONResponse(status_code=404, content={"detail": str(exc)})


@app.exception_handler(MarketDataUnavailableError)
async def _market_unavailable(_: Request, exc: MarketDataUnavailableError):
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(ValueError)
async def _bad_input(_: Request, exc: ValueError):
    return JSONResponse(status_code=400, content={"detail": str(exc)})


@app.exception_handler(Exception)
async def _unexpected(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Something went wrong while running the analysis."})


# ── Endpoints ─────────────────────────────────────────────────────────────────

def _price_option(req: OptionRequest) -> dict:
    market = get_market_inputs(req.ticker)
    args = {
        "S0": market["current_price"],
        "strike": req.strike,
        "volatility": market["volatility"],
        "risk_free_rate": req.risk_free_rate,
        "time_horizon": req.time_horizon,
        "seed": req.seed,
    }
    return {
        "ticker": req.ticker,
        "current_price": market["current_price"],
        "volatility_pct": market["volatility_pct"],
        "classical": price_european_call(**args, n_simulations=req.n_simulations),
        "quantum": price_european_call_quantum(**args, n_qubits=req.n_qubits),
    }


def _portfolio_var(req: PortfolioRequest) -> dict:
    common = {
        "tickers": req.tickers,
        "weights": req.weights,
        "portfolio_value": req.portfolio_value,
        "time_horizon": req.time_horizon,
        "confidence_level": req.confidence_level,
        "seed": req.seed,
    }
    return {
        "classical": calculate_portfolio_var(**common, n_simulations=req.n_simulations),
        "quantum": calculate_var_quantum(**common, n_qubits=req.n_qubits),
    }


@app.get("/")
def root():
    return {"message": "QuantumRisk API is running"}


@app.get("/market-data/{ticker}")
def market_data(ticker: str):
    """Current price and annualized volatility for a ticker."""
    return get_market_inputs(ticker)


@app.post("/price-option")
def price_option(request: OptionRequest):
    """Prices a European call with classical Monte Carlo and quantum amplitude estimation."""
    return _price_option(request)


@app.post("/portfolio-var")
def portfolio_var(request: PortfolioRequest):
    """Value at Risk for a weighted portfolio, by both methods."""
    return _portfolio_var(request)


@app.post("/analyze")
def analyze(request: AnalyzeRequest):
    """
    Option price and single-stock VaR in one request, sharing one market-data lookup.
    Response: {"option": <price-option response>, "var": <portfolio-var response>}.
    """
    var_request = PortfolioRequest(
        tickers=[request.ticker],
        weights=[1.0],
        portfolio_value=request.portfolio_value,
        time_horizon=request.var_horizon,
        confidence_level=request.confidence_level,
        n_simulations=request.n_simulations,
        n_qubits=request.n_qubits,
        seed=request.seed,
    )
    return {"option": _price_option(request), "var": _portfolio_var(var_request)}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
