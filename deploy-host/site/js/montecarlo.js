// ============================================================================
//  MONTECARLO.JS — Монте-Карло для баланса: доверительные интервалы и
//  индексы чувствительности первого порядка (Соболь, оценка Солтелла).
//
//  Интерфейс:
//    MonteCarlo.rng(seed)                       → mulberry32
//    MonteCarlo.normal(rng)                     → N(0,1) (Box–Muller)
//    MonteCarlo.simulate(N, fn, seed)           → массив выборок fn(rng, i)
//    MonteCarlo.stats(arr)                      → {n, mean, sd, se, ci95, min, max}
//    MonteCarlo.quantile(arr, q)
//    MonteCarlo.sobolFirst(fn, bounds, N, seed) → {S: [...], var}
//      fn(x[]) → число; bounds — [[min,max], ...]
// ============================================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.MonteCarlo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    function rng(seed) {
        var a = (seed === undefined ? 12345 : seed) >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            var t = a;
            t = Math.imul(t ^ (t >>> 15), 1 | t);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function normal(r) {
        var u = 0, v = 0;
        while (u === 0) u = r();
        while (v === 0) v = r();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }

    function simulate(N, fn, seed) {
        var r = rng(seed), out = new Array(N);
        for (var i = 0; i < N; i++) out[i] = fn(r, i);
        return out;
    }

    function stats(arr) {
        var n = arr.length;
        if (!n) return null;
        var sum = 0, mn = Infinity, mx = -Infinity;
        for (var i = 0; i < n; i++) { sum += arr[i]; if (arr[i] < mn) mn = arr[i]; if (arr[i] > mx) mx = arr[i]; }
        var mean = sum / n, ss = 0;
        for (var j = 0; j < n; j++) { var d = arr[j] - mean; ss += d * d; }
        var sd = n > 1 ? Math.sqrt(ss / (n - 1)) : 0;
        var se = Math.sqrt(ss / n / Math.max(1, n - 1)); // sd/sqrt(n)
        se = sd / Math.sqrt(n);
        return { n: n, mean: mean, sd: sd, se: se, ci95: [mean - 1.96 * se, mean + 1.96 * se], min: mn, max: mx };
    }

    function quantile(arr, q) {
        var a = arr.slice().sort(function (x, y) { return x - y; });
        var pos = (a.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
        return a[lo] + (a[hi] - a[lo]) * (pos - lo);
    }

    // Saltelli, индексы первого порядка: S_i = mean(fB·(fAB_i − fA)) / Var(f)
    function sobolFirst(fn, bounds, N, seed) {
        var k = bounds.length, r = rng(seed || 777);
        var A = [], B = [], fA = new Array(N), fB = new Array(N);
        for (var i = 0; i < N; i++) {
            A.push([]); B.push([]);
            for (var j = 0; j < k; j++) {
                A[i].push(bounds[j][0] + r() * (bounds[j][1] - bounds[j][0]));
                B[i].push(bounds[j][0] + r() * (bounds[j][1] - bounds[j][0]));
            }
            fA[i] = fn(A[i]); fB[i] = fn(B[i]);
        }
        var mean = 0; for (var i2 = 0; i2 < N; i2++) mean += (fA[i2] + fB[i2]) / (2 * N);
        var v = 0; for (var i3 = 0; i3 < N; i3++) { var d = fA[i3] - mean; v += d * d; } v /= (N - 1);
        var S = [];
        for (var j2 = 0; j2 < k; j2++) {
            var acc = 0;
            for (var i4 = 0; i4 < N; i4++) {
                var ab = A[i4].slice(); ab[j2] = B[i4][j2];
                acc += fB[i4] * (fn(ab) - fA[i4]);
            }
            S.push(acc / N / v);
        }
        return { S: S, var: v };
    }

    return { rng: rng, normal: normal, simulate: simulate, stats: stats, quantile: quantile, sobolFirst: sobolFirst };
});
