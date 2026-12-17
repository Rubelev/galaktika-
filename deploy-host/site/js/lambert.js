// ============================================================================
//  LAMBERT.JS — задача Кеплера (M = E − e·sin E) и задача Ламберта (2D).
//
//  Lambert(r1, r2, tof, mu) — по двум радиусам и времени полёта находит
//  скорости v1, v2 баллистической (кеплеровой) траектории в центральном поле.
//  Универсальные переменные, Стумпф-функции, Ньютон по z с численной производной.
//  Используется для оценки перехвата движущихся планет (отдельный слой анализа).
// ============================================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.Lambert = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    function norm(v) { return Math.hypot(v[0], v[1]); }
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1]; }

    // Кеплер: M = E − e·sin E (M — средняя аномалия, рад) → E
    function keplerE(M, e) {
        const TAU = Math.PI * 2;
        M = ((M % TAU) + TAU) % TAU;
        let E = M + e * Math.sin(M);
        for (let i = 0; i < 40; i++) {
            const f = E - e * Math.sin(E) - M;
            const fp = 1 - e * Math.cos(E);
            const d = f / fp;
            E -= d;
            if (Math.abs(d) < 1e-13) break;
        }
        return E;
    }

    // истинная аномалия из эксцентрической
    function trueAnomaly(E, e) {
        return 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
    }

    // Функции Стумпфа
    function stumpff(z) {
        if (Math.abs(z) < 1e-8) return { C: 0.5 - z / 24 + z * z / 720, S: 1 / 6 - z / 120 + z * z / 5040 };
        if (z > 0) { const r = Math.sqrt(z); return { C: (1 - Math.cos(r)) / z, S: (r - Math.sin(r)) / (r * r * r) }; }
        const r = Math.sqrt(-z);
        return { C: (Math.cosh(r) - 1) / (-z), S: (Math.sinh(r) - r) / (r * r * r) };
    }

    // Ламберт: r1=[x,y], r2=[x,y], tof (сек), mu (км³/с²).
    // dir: +1 — против часовой (короткая дуга по умолчанию), -1 — по часовой.
    function solve(r1, r2, tof, mu, dir) {
        if (!(tof > 0)) return null;
        const r1m = norm(r1), r2m = norm(r2);
        if (!(r1m > 0 && r2m > 0)) return null;
        const cosd = Math.max(-1, Math.min(1, dot(r1, r2) / (r1m * r2m)));
        const cross = r1[0] * r2[1] - r1[1] * r2[0];
        if (dir === undefined) dir = cross >= 0 ? 1 : -1;
        const sin = Math.sqrt(Math.max(0, 1 - cosd * cosd));
        const A = (dir >= 0 ? 1 : -1) * Math.sqrt(r1m * r2m * (1 + cosd)) * (sin > 0 ? 1 : 1);
        // A = sin(delta)*sqrt(r1*r2/(1-cosd)) = ±sqrt(r1*r2*(1+cosd))
        if (!isFinite(A)) return null;

        const F = function (z) {
            const st = stumpff(z);
            if (!(st.C > 0)) return NaN;
            const y = r1m + r2m + A * (z * st.S - 1) / Math.sqrt(st.C);
            if (y < 0) return NaN;
            return Math.pow(y / st.C, 1.5) * st.S + A * Math.sqrt(y) - Math.sqrt(mu) * tof;
        };
        // Ньютон с численной производной
        let z = 0, ok = false, fz = F(z);
        for (let i = 0; i < 200; i++) {
            fz = F(z);
            if (!isFinite(fz)) { z += 0.01; continue; }
            if (Math.abs(fz) < 1e-6) { ok = true; break; }
            const dz = Math.max(1e-5, Math.abs(z) * 1e-5);
            const F2 = F(z + dz);
            if (!isFinite(F2)) { z += dz; continue; }
            const dF = (F2 - fz) / dz;
            if (!isFinite(dF) || Math.abs(dF) < 1e-14) { z += 0.01; continue; }
            const step = fz / dF;
            z -= Math.max(-0.5, Math.min(0.5, step));
        }
        const st = stumpff(z);
        const y = r1m + r2m + A * (z * st.S - 1) / Math.sqrt(st.C);
        if (!(y > 0)) return null;
        const f = 1 - y / r1m;
        const g = A * Math.sqrt(y / mu);
        const gdot = 1 - y / r2m;
        if (!isFinite(g) || Math.abs(g) < 1e-12) return null;
        const v1 = [(r2[0] - f * r1[0]) / g, (r2[1] - f * r1[1]) / g];
        const v2 = [(gdot * r2[0] - r1[0]) / g, (gdot * r2[1] - r1[1]) / g];
        return { ok: ok || Math.abs(fz) < 1e-4, z: z, v1: v1, v2: v2, A: A, y: y };
    }

    return { keplerE: keplerE, trueAnomaly: trueAnomaly, stumpff: stumpff, solve: solve };
});
