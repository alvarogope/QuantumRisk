import numpy as np
from scipy.stats import norm

from classical_mc import sample_terminal_prices
from market_data import get_market_inputs
from quantum_mc import price_european_call_quantum

# Expected return used for VaR. Over a one-day horizon the drift is negligible next to
# volatility, and the usual convention is to assume zero rather than the risk-free rate
# (which is a pricing assumption, not a forecast).
VAR_DRIFT = 0.0


def _validate(tickers: list[str], weights: list[float]) -> None:
    if len(tickers) != len(weights):
        raise ValueError(f"Got {len(tickers)} tickers but {len(weights)} weights; they must match.")
    if abs(sum(weights) - 1.0) > 1e-6:
        raise ValueError("Weights must sum to 1.0.")


def calculate_portfolio_var(
    tickers: list[str],
    weights: list[float],
    portfolio_value: float,
    time_horizon: float = 1 / 252,
    confidence_level: float = 0.95,
    n_simulations: int = 10_000,
    seed: int | None = None,
) -> dict:
    """
    Value at Risk by Monte Carlo: simulate each stock's return over the horizon,
    weight them into a portfolio return, and read off the loss at the
    (1 - confidence) percentile.

    Stocks are simulated independently, which ignores correlation between them.
    That is exact for a single stock; for several it understates or overstates risk
    depending on how correlated they are. A production system would use a covariance matrix.
    """
    _validate(tickers, weights)
    rng = np.random.default_rng(seed)
    portfolio_returns = np.zeros(n_simulations)

    for ticker, weight in zip(tickers, weights):
        market = get_market_inputs(ticker)
        S0 = market["current_price"]
        final_prices = sample_terminal_prices(
            S0, market["volatility"], VAR_DRIFT, time_horizon, n_simulations, rng
        )
        portfolio_returns += weight * (final_prices - S0) / S0

    portfolio_pnl = portfolio_returns * portfolio_value
    var = -np.percentile(portfolio_pnl, (1 - confidence_level) * 100)

    return {
        "method": "classical_monte_carlo",
        "portfolio_value": portfolio_value,
        "tickers": tickers,
        "weights": weights,
        "confidence_level": confidence_level,
        "time_horizon_days": round(time_horizon * 252),
        "var": round(float(var), 2),
        "var_pct": round(float(var / portfolio_value * 100), 4),
        "n_simulations": n_simulations,
    }


def calculate_var_quantum(
    tickers: list[str],
    weights: list[float],
    portfolio_value: float,
    time_horizon: float = 1 / 252,
    confidence_level: float = 0.95,
    n_qubits: int = 3,
    seed: int | None = None,
) -> dict:
    """
    Proof-of-concept quantum VaR, derived from a quantum-priced at-the-money call.

    With zero drift, an ATM call is worth C ≈ S0 · σ√T / √(2π), while the VaR is
    S0 · z · σ√T. So VaR / S0 ≈ (C / S0) · z · √(2π): the call price measures the
    spread of returns, and IQAE estimates it. A full quantum VaR would encode the
    portfolio's loss distribution and search for the quantile, which needs more qubits.
    """
    _validate(tickers, weights)
    var_scaling = norm.ppf(confidence_level) * np.sqrt(2 * np.pi)
    total = 0.0

    for ticker, weight in zip(tickers, weights):
        market = get_market_inputs(ticker)
        S0 = market["current_price"]
        result = price_european_call_quantum(
            S0=S0,
            strike=S0,
            volatility=market["volatility"],
            risk_free_rate=VAR_DRIFT,
            time_horizon=time_horizon,
            n_qubits=n_qubits,
            seed=seed,
        )
        total += (result["option_price"] / S0) * var_scaling * portfolio_value * weight

    return {
        "method": "quantum_amplitude_estimation",
        "portfolio_value": portfolio_value,
        "tickers": tickers,
        "weights": weights,
        "confidence_level": confidence_level,
        "time_horizon_days": round(time_horizon * 252),
        "var": round(float(total), 2),
        "var_pct": round(float(total / portfolio_value * 100), 4),
        "n_qubits": n_qubits,
    }


if __name__ == "__main__":
    print(calculate_portfolio_var(tickers=["AAPL", "MSFT"], weights=[0.6, 0.4], portfolio_value=100_000, seed=0))
