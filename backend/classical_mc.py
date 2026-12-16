import numpy as np


def sample_terminal_prices(
    S0: float,
    volatility: float,
    drift: float,
    time_horizon: float,
    n_simulations: int,
    rng: np.random.Generator,
) -> np.ndarray:
    """
    Samples prices at time_horizon under geometric Brownian motion.

    GBM has a closed-form terminal distribution, so one normal draw per path is exact.
    Simulating intermediate steps would only matter for path-dependent payoffs.
    """
    z = rng.standard_normal(n_simulations)
    return S0 * np.exp((drift - 0.5 * volatility ** 2) * time_horizon + volatility * np.sqrt(time_horizon) * z)


def price_european_call(
    S0: float,
    strike: float,
    volatility: float,
    risk_free_rate: float,
    time_horizon: float,
    n_simulations: int = 10_000,
    seed: int | None = None,
) -> dict:
    """Prices a European call as the discounted mean payoff over simulated risk-neutral prices."""
    rng = np.random.default_rng(seed)
    final_prices = sample_terminal_prices(S0, volatility, risk_free_rate, time_horizon, n_simulations, rng)

    discount_factor = np.exp(-risk_free_rate * time_horizon)
    discounted_payoffs = discount_factor * np.maximum(final_prices - strike, 0)

    return {
        "method": "classical_monte_carlo",
        "option_price": round(float(discounted_payoffs.mean()), 4),
        "std_error": round(float(discounted_payoffs.std(ddof=1) / np.sqrt(n_simulations)), 4),
        "n_simulations": n_simulations,
    }


if __name__ == "__main__":
    print(price_european_call(S0=178.0, strike=185.0, volatility=0.25, risk_free_rate=0.05, time_horizon=0.25, seed=0))
