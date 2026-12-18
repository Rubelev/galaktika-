// ============================================================================
//  INTERCEPT.JS — межпланетный перехват: Кеплер (позиции планет) + Ламберт.
//
//  bodyState(id, tSec) → {r:[AU], v:[AU/s]} (численно, из Motion.bodyAt).
//  transfer(from,to,t0Sec,tofDays) → Ламберт-траектория и Δv старта
//  porkchop(from,to,t0Sec, tofMin,tofMax,stepDays) → минимум Δv по tof.
//
//  Это БАЛЛИСТИЧЕСКАЯ оценка (импульсный старт, без паруса) — для сравнения
//  и понятия «окна перелёта». Движение игры не меняет.
// ============================================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.Intercept = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const AU_KM = 149597870.7;
    const MU_SUN = 1.32712440018e11;      // км³/с²
    const DAY = 86400;

    function getMotion() {
        if (typeof window !== 'undefined' && window.Motion) return window.Motion;
        if (typeof globalThis !== 'undefined' && globalThis.Motion) return globalThis.Motion;
        return null;
    }
    function getLambert() {
        if (typeof window !== 'undefined' && window.Lambert) return window.Lambert;
        if (typeof globalThis !== 'undefined' && globalThis.Lambert) return globalThis.Lambert;
        return null;
    }

    function vecOf(M, id, tMs) {
        const A = M.bodyAt(id, tMs);
        if (!A) return null;
        const th = Math.atan2(A.y, A.x);
        return [Math.cos(th) * A.au, Math.sin(th) * A.au];   // AU
    }

    function bodyState(id, tSec) {
        const M = getMotion(); if (!M) return null;
        const dt = 3600;
        const P = vecOf(M, id, (tSec + dt) * 1000), Q = vecOf(M, id, (tSec - dt) * 1000), C = vecOf(M, id, tSec * 1000);
        if (!P || !Q || !C) return null;
        return { r: C, v: [(P[0] - Q[0]) / (2 * dt), (P[1] - Q[1]) / (2 * dt)] };  // AU/s
    }

    function transfer(from, to, t0Sec, tofDays) {
        const L = getLambert(); if (!L) return null;
        const A = bodyState(from, t0Sec), B = bodyState(to, t0Sec + tofDays * DAY);
        if (!A || !B) return null;
        const r1 = [A.r[0] * AU_KM, A.r[1] * AU_KM], r2 = [B.r[0] * AU_KM, B.r[1] * AU_KM];
        const sol = L.solve(r1, r2, tofDays * DAY, MU_SUN);
        if (!sol) return null;
        const v1p = [A.v[0] * AU_KM, A.v[1] * AU_KM];   // AU/s → км/с
        const dv = Math.hypot(sol.v1[0] - v1p[0], sol.v1[1] - v1p[1]);
        return { dv: dv, v1: sol.v1, v2: sol.v2, r1: r1, r2: r2 };
    }

    function porkchop(from, to, t0Sec, tofMin, tofMax, stepDays) {
        const lo = tofMin || 30, hi = tofMax || 600, st = stepDays || 5;
        let best = null;
        const rows = [];
        for (let d = lo; d <= hi + 1e-9; d += st) {
            const tr = transfer(from, to, t0Sec, d);
            if (!tr) continue;
            rows.push({ tofDays: d, dv: tr.dv });
            if (!best || tr.dv < best.dv) best = { tofDays: d, dv: tr.dv };
        }
        return best ? { best: best, rows: rows } : null;
    }

    return { bodyState: bodyState, transfer: transfer, porkchop: porkchop };
});
