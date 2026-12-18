// ============================================================================
//  ECON-ANALYSIS.JS — Монте-Карло на РЕАЛЬНЫХ данных игры.
//
//  Модель рейса (1:1 с startTrip/tickTrips в solar.js):
//    cost = SHIPS[shipId].cargo * 12; маршрут — случайный из ROUTES_TRADE;
//    if (random < risk && hull+shield < 120) → потеря 0.5·cost;
//    иначе прибыль = round(cost · margin).
//
//  EconAnalysis.tripMonteCarlo(shipId, N, seed) → статистика прибыли за N рейсов.
// ============================================================================
(function () {
    'use strict';

    function routesList() {
        if (typeof ROUTES_TRADE !== 'undefined' && ROUTES_TRADE && ROUTES_TRADE.length) return ROUTES_TRADE;
        if (typeof window !== 'undefined' && window.ROUTES_TRADE) return window.ROUTES_TRADE;
        return [];
    }
    function shipDef(shipId) {
        try { if (typeof SHIPS !== 'undefined' && SHIPS[shipId]) return SHIPS[shipId]; } catch (e) {}
        if (typeof window !== 'undefined' && window.SHIPS && window.SHIPS[shipId]) return window.SHIPS[shipId];
        return null;
    }

    // Один рейс. rng() — равномерное [0,1).
    function trip(shipId, rng) {
        const list = routesList(), s = shipDef(shipId);
        if (!list.length || !s) return null;
        const r = list[Math.floor(rng() * list.length)];
        const cost = Math.round((s.cargo || 0) * 12);
        const power = (s.hull || 0) + (s.shield || 0);
        const attacked = rng() < r.risk;
        let profit;
        if (attacked && power < 120) profit = -Math.round(cost * 0.5);
        else profit = Math.round(cost * r.margin);
        return { profit: profit, attacked: attacked, route: r.id };
    }

    // Монте-Карло: N независимых рейсов.
    function tripMonteCarlo(shipId, N, seed) {
        const rng = MonteCarlo.rng(seed || 1);
        const out = new Array(N), byRoute = {};
        for (let i = 0; i < N; i++) {
            const x = trip(shipId, rng);
            if (!x) return null;
            out[i] = x.profit;
            (byRoute[x.route] = byRoute[x.route] || []).push(x.profit);
        }
        const st = MonteCarlo.stats(out);
        const loss = out.filter(v => v < 0).length / N;
        const rr = {};
        Object.keys(byRoute).forEach(k => { rr[k] = { n: byRoute[k].length, mean: MonteCarlo.stats(byRoute[k]).mean }; });
        return {
            shipId: shipId, N: N, mean: st.mean, sd: st.sd, se: st.se, ci95: st.ci95,
            pLoss: loss, q05: MonteCarlo.quantile(out, 0.05), q50: MonteCarlo.quantile(out, 0.5),
            q95: MonteCarlo.quantile(out, 0.95), min: st.min, max: st.max, byRoute: rr
        };
    }

    // Теоретическое матожидание одного рейса (для сверки с Монте-Карло).
    function expectedTrip(shipId) {
        const list = routesList(), s = shipDef(shipId);
        if (!list.length || !s) return null;
        const cost = Math.round((s.cargo || 0) * 12), power = (s.hull || 0) + (s.shield || 0);
        let ev = 0;
        list.forEach(r => {
            const p = power < 120 ? ((1 - r.risk) * cost * r.margin - r.risk * 0.5 * cost) : cost * r.margin;
            ev += p / list.length;
        });
        return ev;
    }

    // ЛП по реальным FACTORIES: max суммарного выпуска/сек при бюджете и стали.
    function factoryLP(credits, steel) {
        try {
            if (typeof FACTORIES === 'undefined' || typeof Leontief === 'undefined') return null;
            const keys = Object.keys(FACTORIES);
            const c = keys.map(k => FACTORIES[k].per / FACTORIES[k].every);   // выпуск/сек
            const A = [keys.map(k => FACTORIES[k].cost), keys.map(k => FACTORIES[k].steel)];
            const res = Leontief.solveLP(c, A, [credits, steel]);
            if (!res || res.status !== 'optimal') return res;
            return {
                status: res.status, value: res.value, duals: res.duals,
                plan: keys.map((k, i) => ({ factory: k, name: FACTORIES[k].name, level: res.x[i],
                                            outPerSec: c[i] * res.x[i] }))
            };
        } catch (e) { return null; }
    }

    // Чувствительность матожидания рейса к risk×, margin×, cargo× (Sobol 1-го порядка).
    function expectedTripScaled(shipId, riskK, marginK, cargoK) {
        var list = routesList(), s = shipDef(shipId);
        if (!list.length || !s) return 0;
        var cost = Math.round((s.cargo || 0) * cargoK * 12), power = (s.hull || 0) + (s.shield || 0);
        var ev = 0;
        list.forEach(function (r) {
            var risk = Math.min(1, Math.max(0, r.risk * riskK));
            ev += (power < 120 ? ((1 - risk) * cost * r.margin * marginK - risk * 0.5 * cost) : cost * r.margin * marginK) / list.length;
        });
        return ev;
    }
    function sensitivity(shipId, N, seed) {
        if (typeof MonteCarlo === 'undefined') return null;
        var r = MonteCarlo.sobolFirst(function (x) { return expectedTripScaled(shipId, x[0], x[1], x[2]); },
            [[0.5, 1.5], [0.9, 1.1], [0.9, 1.1]], N || 2000, seed || 1);
        r.names = ['risk×', 'margin×', 'cargo×'];
        return r;
    }

    // Полный Монте-Карло: все корабли SHIPS с трюмом.
    function fullEconomyMC(N, seed) {
        var S = null;
        try { if (typeof SHIPS !== 'undefined') S = SHIPS; } catch (e) {}
        if (!S && typeof window !== 'undefined') S = window.SHIPS;
        if (!S) return null;
        var out = {};
        Object.keys(S).forEach(function (id) {
            if (!S[id] || !S[id].cargo) return;
            out[id] = tripMonteCarlo(id, N || 20000, seed || 42);
        });
        return out;
    }

    if (typeof window !== 'undefined') window.EconAnalysis = { trip: trip, tripMonteCarlo: tripMonteCarlo, expectedTrip: expectedTrip, factoryLP: factoryLP, fullEconomyMC: fullEconomyMC, sensitivity: sensitivity };
    if (typeof module === 'object' && module.exports) module.exports = { trip: trip, tripMonteCarlo: tripMonteCarlo, expectedTrip: expectedTrip, factoryLP: factoryLP, fullEconomyMC: fullEconomyMC, sensitivity: sensitivity };
})();
