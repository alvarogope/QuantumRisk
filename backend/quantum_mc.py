import numpy as np
from qiskit import QuantumCircuit
from qiskit.circuit.library import StatePreparation
from qiskit.primitives import StatevectorSampler
from qiskit_algorithms import EstimationProblem, IterativeAmplitudeEstimation
from scipy.stats import norm

# Width of the central part of the grid, in standard deviations of log-price.
# Everything beyond it is folded into the two outer bins, so no probability is lost.
GRID_WIDTH = 3.0

# Target relative precision of the amplitude estimate, and the bounds on epsilon.
# Runtime grows roughly as 1/epsilon, so the floor keeps requests within a few seconds.
RELATIVE_PRECISION = 0.01
EPSILON_MAX = 0.01
EPSILON_MIN = 1e-3

# Prices below this (in dollars) are not worth a second, finer pass.
MIN_PRICE_RESOLUTION = 0.01


def discretize_lognormal(
    S0: float,
    volatility: float,
    risk_free_rate: float,
    time_horizon: float,
    n_qubits: int,
) -> tuple[np.ndarray, np.ndarray]:
    """
    Discretizes the risk-neutral terminal price distribution into 2**n_qubits bins.

    Bins are evenly spaced in log-price (where the distribution is normal). Each bin
    gets its exact probability from the normal CDF, and is represented by the
    conditional mean price inside the bin. The outer bins extend to ±infinity.

    Returns (representative prices, probabilities).
    """
    n_bins = 2 ** n_qubits
    mu = np.log(S0) + (risk_free_rate - 0.5 * volatility ** 2) * time_horizon
    sigma = volatility * np.sqrt(time_horizon)

    edges = np.linspace(mu - GRID_WIDTH * sigma, mu + GRID_WIDTH * sigma, n_bins + 1)
    edges[0], edges[-1] = -np.inf, np.inf

    probabilities = np.diff(norm.cdf(edges, mu, sigma))
    # E[S · 1{bin}] for a lognormal S, via the change of measure S·φ(mu, σ) ∝ φ(mu + σ², σ)
    partial_means = np.exp(mu + 0.5 * sigma ** 2) * np.diff(norm.cdf(edges, mu + sigma ** 2, sigma))

    prices = partial_means / np.maximum(probabilities, 1e-300)
    probabilities = probabilities / probabilities.sum()
    return prices, probabilities


def build_state_preparation(
    S0: float,
    strike: float,
    volatility: float,
    risk_free_rate: float,
    time_horizon: float,
    n_qubits: int = 3,
) -> tuple[QuantumCircuit, np.ndarray, float]:
    """
    Builds A such that A|0> = Σ_i √p_i |i> (√(1-f_i)|0> + √f_i |1>),
    where f_i is the call payoff in bin i scaled to [0, 1].
    The probability of measuring the objective qubit in |1> is E[payoff] / max_payoff.
    """
    prices, probabilities = discretize_lognormal(S0, volatility, risk_free_rate, time_horizon, n_qubits)

    payoffs = np.maximum(prices - strike, 0)
    max_payoff = max(float(payoffs.max()), 1e-10)
    normalized_payoffs = payoffs / max_payoff

    qc = QuantumCircuit(n_qubits + 1)
    qc.append(StatePreparation(np.sqrt(probabilities)), range(n_qubits))

    for i, payoff in enumerate(normalized_payoffs):
        if payoff <= 0:
            continue
        angle = 2 * np.arcsin(np.sqrt(min(payoff, 1.0)))
        # Flip the qubits that are 0 in i's binary form so the controlled rotation
        # fires only when the register holds |i>.
        zero_qubits = [j for j in range(n_qubits) if not (i >> j) & 1]
        for q in zero_qubits:
            qc.x(q)
        qc.mcry(angle, list(range(n_qubits)), n_qubits)
        for q in zero_qubits:
            qc.x(q)

    return qc, prices, max_payoff


def _estimate(problem: EstimationProblem, epsilon: float, alpha: float, seed: int | None):
    iqae = IterativeAmplitudeEstimation(
        epsilon_target=epsilon,
        alpha=alpha,
        sampler=StatevectorSampler(seed=seed),
    )
    return iqae.estimate(problem)


def price_european_call_quantum(
    S0: float,
    strike: float,
    volatility: float,
    risk_free_rate: float,
    time_horizon: float,
    n_qubits: int = 3,
    alpha: float = 0.05,
    seed: int | None = None,
) -> dict:
    """
    Prices a European call with Iterative Quantum Amplitude Estimation.

    The amplitude is the expected payoff divided by the largest bin payoff, so an
    absolute error ε on the amplitude becomes ε · max_payoff dollars. To keep the
    price accurate when that amplitude is small, a coarse first pass sizes epsilon
    for a second pass with roughly 1% relative precision.
    """
    qc, _, max_payoff = build_state_preparation(
        S0, strike, volatility, risk_free_rate, time_horizon, n_qubits
    )
    discount_factor = np.exp(-risk_free_rate * time_horizon)

    def response(amplitude: float, epsilon: float | None) -> dict:
        return {
            "method": "iterative_quantum_amplitude_estimation",
            "option_price": round(float(discount_factor * amplitude * max_payoff), 4),
            "n_qubits": n_qubits,
            "epsilon": epsilon,
            "raw_amplitude": round(float(amplitude), 6),
        }

    # No bin pays off: the encoded amplitude is exactly 0, nothing to estimate.
    if max_payoff <= 1e-10:
        return response(0.0, None)

    problem = EstimationProblem(state_preparation=qc, objective_qubits=[n_qubits])
    result = _estimate(problem, EPSILON_MAX, alpha, seed)

    upper_price = discount_factor * result.confidence_interval[1] * max_payoff
    refined = float(np.clip(RELATIVE_PRECISION * result.estimation, EPSILON_MIN, EPSILON_MAX))
    if upper_price < MIN_PRICE_RESOLUTION or refined >= EPSILON_MAX:
        return response(result.estimation, EPSILON_MAX)

    result = _estimate(problem, refined, alpha, seed)
    return response(result.estimation, refined)
