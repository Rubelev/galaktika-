// ============================================================================
//  ANALYTICS.JS — аналитика баланса: DP строек, Kaplan–Meier, bootstrap CI.
//
//  knapsackDP(items, capacity) — 0/1 рюкзак: максимум ценности при бюджете.
//  kaplanMeier(times, events)  — кривая выживания (удержание/время до события).
//  bootstrapCI(sample, stat, nBoot, seed) — доверительный интервал статистики.
// ============================================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.Analytics = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    function knapsackDP(items, capacity) {
        const n = items.length, W = Math.floor(capacity);
        const dp = new Float64Array(W + 1), take = [];
        for (let i = 0; i < n; i++) {
            take.push(new Uint8Array(W + 1));
            const w = items[i].cost, v = items[i].value;
            for (let c = W; c >= w; c--) {
                const alt = dp[c - w] + v;
                if (alt > dp[c]) { dp[c] = alt; take[i][c] = 1; }
            }
        }
        let c = W, x = new Array(n).fill(0);
        for (let i = n - 1; i >= 0; i--) if (take[i][c]) { x[i] = 1; c -= items[i].cost; }
        return { value: dp[W], chosen: x };
    }

    function kaplanMeier(times, events) {
        const n = times.length;
        const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => times[a] - times[b]);
        const rows = []; let S = 1, i = 0;
        while (i < n) {
            const t = times[order[i]]; let d = 0, c = 0;
            while (i < n && times[order[i]] === t) { if (events[order[i]]) d++; else c++; i++; }
            const atRisk = n - i + d + c;       // число под риском до момента t
            if (d > 0 && atRisk > 0) S *= (1 - d / atRisk);
            rows.push({ t: t, atRisk: atRisk, events: d, censored: c, survival: S });
        }
        return rows;
    }

    function bootstrapCI(sample, stat, nBoot, seed) {
        stat = stat || (x => x.reduce((a, b) => a + b, 0) / x.length);
        nBoot = nBoot || 1000;
        const rng = MonteCarlo.rng(seed || 123);
        const n = sample.length, out = new Array(nBoot);
        for (let b = 0; b < nBoot; b++) {
            const s = new Array(n);
            for (let i = 0; i < n; i++) s[i] = sample[Math.floor(rng() * n)];
            out[b] = stat(s);
        }
        out.sort((a, b) => a - b);
        return { lo: out[Math.floor(nBoot * 0.025)], hi: out[Math.floor(nBoot * 0.975)], boot: out };
    }

    return { knapsackDP: knapsackDP, kaplanMeier: kaplanMeier, bootstrapCI: bootstrapCI };
});
