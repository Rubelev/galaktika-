// ============================================================================
//  LANCHESTER.JS — законы Ланчестера (квадратичный/линейный) и salvo-модель.
//  Слой анализа боя; боевые расчёты игры (combat_simulate) не меняет.
//
//  Квадратичный закон: dA/dt = −β·B, dB/dt = −α·A
//    инвариант: α·A0² − β·B0² = const
//    если >0 — побеждает A, остаток A = sqrt((αA0²−βB0²)/α)
//    время: t = atanh( (B0/A0)·sqrt(β/α) ) / sqrt(αβ)
//  Линейный: dA/dt = −β, dB/dt = −α (или по численности) — для «древнего» боя.
//  Salvo: залпы — за раунд сторона сносит N·P_hit·kill целей.
// ============================================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.Lanchester = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // Квадратичный закон — аналитическое решение
    function square(A0, B0, alpha, beta) {
        const k = Math.sqrt(alpha * beta);
        const I = alpha * A0 * A0 - beta * B0 * B0;
        if (Math.abs(I) < 1e-9) return { winner: 'draw', survivors: 0, t: Infinity, invariant: 0 };
        if (I > 0) {
            const ratio = (B0 / A0) * Math.sqrt(beta / alpha);
            const t = ratio >= 1 ? Infinity : Math.atanh(ratio) / k;
            return { winner: 'A', survivors: Math.sqrt(I / alpha), t: t, invariant: I };
        }
        const ratio = (A0 / B0) * Math.sqrt(alpha / beta);
        const t = ratio >= 1 ? Infinity : Math.atanh(ratio) / k;
        return { winner: 'B', survivors: Math.sqrt(-I / beta), t: t, invariant: I };
    }

    // Численная проверка квадратичного закона (RK4).
    function squareRK4(A0, B0, alpha, beta, steps) {
        const n = steps || 20000, h = 0.01;
        let A = A0, B = B0, t = 0;
        for (let i = 0; i < n && A > 0 && B > 0; i++) {
            const f = (a, b) => [-beta * b, -alpha * a];
            const k1 = f(A, B), k2 = f(A + k1[0] * h / 2, B + k1[1] * h / 2),
                  k3 = f(A + k2[0] * h / 2, B + k2[1] * h / 2), k4 = f(A + k3[0] * h, B + k3[1] * h);
            A += (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]) * h / 6;
            B += (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]) * h / 6;
            t += h;
        }
        return { A: Math.max(0, A), B: Math.max(0, B), t: t };
    }

    // Линейный закон (бой «один на один» / стационарная огневая мощь):
    // dA/dt = −β, dB/dt = −α
    function linear(A0, B0, alpha, beta) {
        const tA = B0 / beta;   // время, за которое A уничтожает B
        const tB = A0 / alpha;
        if (tA < tB) return { winner: 'A', t: tA, survivors: A0 - alpha * tA };
        if (tB < tA) return { winner: 'B', t: tB, survivors: B0 - beta * tB };
        return { winner: 'draw', t: tA, survivors: 0 };
    }

    // Salvo-модель: стороны ({N, hit, kill, rate?}) обмениваются залпами.
    // За раунд i: атакующий сносит N_i · hit_i · kill_i целей противника (не больше N).
    function salvo(att, def) {
        let A = att.N, B = def.N, rounds = 0, log = [];
        while (A > 0.0001 && B > 0.0001 && rounds < 1000) {
            rounds++;
            const aKilled = Math.min(B, A * (att.hit || 0) * (att.kill === undefined ? 1 : att.kill));
            B -= aKilled;
            if (B <= 0.0001) { log.push({ round: rounds, aKilled: aKilled, bKilled: 0 }); break; }
            const bKilled = Math.min(A, B * (def.hit || 0) * (def.kill === undefined ? 1 : def.kill));
            A -= bKilled;
            log.push({ round: rounds, aKilled: aKilled, bKilled: bKilled });
        }
        return { winner: (A > 0.0001 && B <= 0.0001) ? 'A' : (B > 0.0001 && A <= 0.0001 ? 'B' : 'draw'),
                 A: Math.max(0, A), B: Math.max(0, B), rounds: rounds };
    }

    return { square: square, squareRK4: squareRK4, linear: linear, salvo: salvo };
});
