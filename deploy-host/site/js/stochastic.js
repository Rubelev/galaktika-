// ============================================================================
//  STOCHASTIC.JS — случайность и мир (аналитический слой, не меняет игру).
//
//  Poisson: P(N=k)=e^{−λ}λ^k/k!, выборка Кнута.
//  Lognormal: X=exp(μ+σZ).
//  Markov: стационарное распределение πP=π степенным методом.
//  Ornstein–Uhlenbeck: dX=θ(μ−X)dt+σ dW (шаг Эйлера–Маруямы).
//  Логистическое уравнение dN=rN(1−N/K) и Лотка–Вольтерра (RK4).
// ============================================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.Stochastic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    function poissonPmf(k, lambda) {
        if (k < 0 || !Number.isInteger(k)) return 0;
        let logp = -lambda + k * Math.log(lambda) - lgamma(k + 1);
        return Math.exp(logp);
    }
    function lgamma(x) { // для небольших целых
        let s = 0; for (let i = 2; i < x; i++) s += Math.log(i); return s;
    }
    function poisson(lambda, rng) {
        if (lambda <= 0) return 0;
        if (lambda > 30) { // нормальное приближение с поправкой
            let z = 0, u = 0, v = 0;
            while (u === 0) u = rng(); while (v === 0) v = rng();
            z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
            return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * z));
        }
        let L = Math.exp(-lambda), k = 0, p = 1;
        do { k++; p *= rng(); } while (p > L);
        return k - 1;
    }
    function lognormal(mu, sigma, rng) {
        let u = 0, v = 0;
        while (u === 0) u = rng(); while (v === 0) v = rng();
        const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
        return Math.exp(mu + sigma * z);
    }
    // стационарное распределение π стохастической матрицы P (массив строк)
    function markovStationary(P) {
        const n = P.length;
        let pi = new Array(n).fill(1 / n);
        for (let it = 0; it < 5000; it++) {
            const next = new Array(n).fill(0);
            for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) next[j] += pi[i] * P[i][j];
            let d = 0; for (let j = 0; j < n; j++) d = Math.max(d, Math.abs(next[j] - pi[j]));
            pi = next;
            if (d < 1e-14) break;
        }
        return pi;
    }
    function ouStep(x, theta, mu, sigma, dt, rng) {
        let u = 0, v = 0;
        while (u === 0) u = rng(); while (v === 0) v = rng();
        const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
        return x + theta * (mu - x) * dt + sigma * Math.sqrt(dt) * z;
    }
    function logisticStep(N, r, K, dt) {
        return N + r * N * (1 - N / K) * dt;
    }
    // Лотка–Вольтерра: x'=αx−βxy, y'=δxy−γy (RK4, шаг dt)
    function lotkaVolterra(x0, y0, p, steps, dt) {
        let x = x0, y = y0; const out = [[x, y]];
        const f = (x, y) => [p.alpha * x - p.beta * x * y, p.delta * x * y - p.gamma * y];
        for (let i = 0; i < steps; i++) {
            const k1 = f(x, y), k2 = f(x + k1[0] * dt / 2, y + k1[1] * dt / 2),
                  k3 = f(x + k2[0] * dt / 2, y + k2[1] * dt / 2), k4 = f(x + k3[0] * dt, y + k3[1] * dt);
            x += (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]) * dt / 6;
            y += (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]) * dt / 6;
            out.push([x, y]);
        }
        return out;
    }

    return { poissonPmf: poissonPmf, poisson: poisson, lognormal: lognormal,
             markovStationary: markovStationary, ouStep: ouStep, logisticStep: logisticStep,
             lotkaVolterra: lotkaVolterra };
});
