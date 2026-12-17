// ============================================================================
//  WINDGRAPH.JS — временной граф маршрутов с сезонными «ветряными окнами».
//
//  Ребро e: прибытие A_e(t) = t + T_e(t), где T_e — время Цермело-курса
//  при старте в момент t (ветер W(t) сезонный, |W| × seasonFactor).
//  Можно ждать: bestArrive(t) = min_{s ≥ t} (s + T_e(s)).
//  Такой оператор монотонен (earliest arrival), поэтому подходит Дейкстра
//  по времени; для окон перебираем старты вперёд на horizon.
//
//  Это отдельный слой планирования — движение в игре пока не меняет.
// ============================================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.WindGraph = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const DAY = 86400;

    function dep() {
        const G = (typeof window !== 'undefined' && window.DarkSailGame) ||
                  (typeof globalThis !== 'undefined' && globalThis.DarkSailGame);
        const M = (typeof window !== 'undefined' && window.Motion) ||
                  (typeof globalThis !== 'undefined' && globalThis.Motion);
        const Z = (typeof window !== 'undefined' && window.Zermelo) ||
                  (typeof globalThis !== 'undefined' && globalThis.Zermelo);
        return { G: G, M: M, Z: Z };
    }

    function routeArt(from, to) {
        const { M } = dep();
        if (M && M.TABLES && M.TABLES.routes) {
            const r = M.TABLES.routes.find(x => x.from === from && x.to === to);
            if (r) return r.art || 'jet_scout';
        }
        return 'jet_scout';
    }

    // Время Цермело-перелёта (сек) при старте в tSec. 0 — нет ребра/невозможно.
    function travelSec(from, to, tSec, art) {
        const { G, M, Z } = dep();
        if (!G || !M || !Z) return { ok: false, sec: 1e12 };
        const A = M.bodyAt(from, tSec * 1000), B = M.bodyAt(to, tSec * 1000);
        if (!A || !B) return { ok: false, sec: 1e12 };
        const dx = B.x - A.x, dy = B.y - A.y;
        const kmPerPx = M.TABLES.motion.kmPerAu / M.TABLES.motion.pxPerAuAtEarth;
        const km = Math.hypot(dx, dy) * kmPerPx;
        const ship = G.ship(art || routeArt(from, to), {});
        const z = Z.opt(km, dx, dy, ship, tSec);
        if (!z || !(z.zermeloSec < 1e11)) return { ok: false, sec: 1e12, z: z || null };
        return { ok: true, sec: z.zermeloSec, wStar: z.wStar, km: km, z: z };
    }

    // Лучший старт в окне [t0, t0+horizonDays] (шаг stepDays). Ждать можно.
    function bestDeparture(from, to, t0, art, horizonDays, stepDays) {
        const h = (horizonDays === undefined) ? 365 : horizonDays;
        const st = (stepDays === undefined) ? 2 : stepDays;
        const n = Math.max(1, Math.round(h / st));
        let best = null, now = null;
        for (let i = 0; i <= n; i++) {
            const s = t0 + i * st * DAY;
            const tr = travelSec(from, to, s, art);
            if (!tr.ok) continue;
            const arr = s + tr.sec;
            if (!now) now = { dep: t0, sec: travelSec(from, to, t0, art).sec };
            if (!best || arr < best.arr) best = { dep: s, arr: arr, sec: tr.sec, wait: s - t0, wStar: tr.wStar };
        }
        if (!best) {
            // грубый скан не нашёл окно — уплотняем шаг (адаптивная глубина)
            for (let k = 0; k < 2 && !best; k++) {
                const fine = st / (k === 0 ? 3 : 9);
                for (let s = t0; s <= t0 + h * DAY; s += fine * DAY) {
                    const tr = travelSec(from, to, s, art);
                    if (!tr.ok) continue;
                    const arr = s + tr.sec;
                    if (!now) now = { dep: t0, sec: travelSec(from, to, t0, art).sec };
                    if (!best || arr < best.arr) best = { dep: s, arr: arr, sec: tr.sec, wait: s - t0, wStar: tr.wStar };
                }
            }
        }
        if (!best) return null;
        // адаптивное уточнение: локальный поиск вокруг лучшего грубого старта
        let half = st * DAY;
        for (let r = 0; r < 3; r++) {
            const lo = Math.max(t0, best.dep - half), hi = best.dep + half, N = 16;
            for (let j = 0; j <= N; j++) {
                const s = lo + (hi - lo) * j / N;
                const tr = travelSec(from, to, s, art);
                if (!tr.ok) continue;
                const arr = s + tr.sec;
                if (arr < best.arr) best = { dep: s, arr: arr, sec: tr.sec, wait: s - t0, wStar: tr.wStar };
            }
            half = (hi - lo) / N;
        }
        const nowArr = now && now.sec < 1e11 ? t0 + now.sec : null;
        return {
            from: from, to: to, art: art || routeArt(from, to),
            dep: best.dep, arr: best.arr, waitDays: best.wait / DAY, tripDays: best.sec / DAY,
            arriveDays: (best.arr - t0) / DAY,
            nowDays: nowArr ? (nowArr - t0) / DAY : null,
            gainDays: nowArr ? (nowArr - best.arr) / DAY : null
        };
    }

    // Окна по всем ребрам текущего графа (TABLES.routes; оба направления).
    function windows(t0, horizonDays, stepDays, artOverride) {
        const { M } = dep();
        const out = [];
        const seen = {};
        (M.TABLES.routes || []).forEach(function (r) {
            [[r.from, r.to], [r.to, r.from]].forEach(function (p) {
                const key = p[0] + '>' + p[1];
                if (seen[key]) return; seen[key] = 1;
                const w = bestDeparture(p[0], p[1], t0, artOverride || r.art, horizonDays, stepDays);
                if (w) out.push(w);
            });
        });
        return out;
    }

    // Ранний прилёт по временному графу (Дейкстра с waiting-closure).
    function earliest(from, to, t0, opts) {
        const { M } = dep();
        const o = opts || {};
        const horizon = (o.horizonDays === undefined) ? 730 : o.horizonDays;  // 365 мало для Юпитер→Сатурн
        const step = (o.stepDays === undefined) ? 5 : o.stepDays;
        const nodes = Object.keys(M.TABLES.bodies || {});
        const edges = [];
        (M.TABLES.routes || []).forEach(function (r) {
            edges.push([r.from, r.to, r.art]); edges.push([r.to, r.from, r.art]);
        });
        const dist = {}; nodes.forEach(n => dist[n] = Infinity);
        const prev = {};
        dist[from] = t0;
        let changed = true, iter = 0;
        while (changed && iter++ < 20) {
            changed = false;
            for (const [a, b, art] of edges) {
                if (!(dist[a] < Infinity)) continue;
                const w = bestDeparture(a, b, dist[a], art, horizon, step);
                if (!w) continue;
                const arr = w.arr;
                if (arr < dist[b] - 1) { dist[b] = arr; prev[b] = a; changed = true; }
            }
        }
        if (dist[to] === Infinity) return null;
        const path = [to]; let cur = to, guard = 0;
        while (cur !== from && prev[cur] && guard++ < 20) { cur = prev[cur]; path.unshift(cur); }
        return { from: from, to: to, days: (dist[to] - t0) / DAY, arrive: dist[to], dist: dist, path: path };
    }

    return { travelSec: travelSec, bestDeparture: bestDeparture, windows: windows, earliest: earliest };
});
