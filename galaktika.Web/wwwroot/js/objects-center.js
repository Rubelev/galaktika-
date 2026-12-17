// ============================================================================
//  OBJECTS-CENTER.JS — единый реестр движущихся объектов (первый шаг).
//
//  Идея: все объекты — записи одного реестра {id, kind, art, title, pose(tMs)}.
//  pose(tMs) — ЧИСТАЯ функция только от игрового времени (Motion.now()/simulatedTime).
//  solar.js должен только рисовать то, что вернул ObjectCenter.objects(tMs),
//  а не двигать объекты собственными таймерами.
//
//  Пока в реестр включены: 4 маршрута флота (Motion.routePose) и кольцо
//  кораблей (Motion.shipPose). Гражданский трафик ещё живёт в solar.js —
//  его переносим сюда следующим шагом (у него свои короткие реальные циклы).
// ============================================================================
(function () {
    'use strict';
    function objects(tMs) {
        var w = (typeof window !== 'undefined') ? window : globalThis;
        var M = w.Motion;
        if (!M || !M.TABLES) return [];
        var t = (tMs === undefined) ? ((M.now && M.now()) || Date.now()) : tMs;
        var out = [];
        (M.TABLES.routes || []).forEach(function (r) {
            var p = null;
            try { p = M.routePose(r.id, 0, t); } catch (e) { p = null; }
            if (p) out.push({ id: 'route:' + r.id, kind: 'fleet', art: r.art || p.art,
                              title: r.id + ' ' + r.from + '→' + r.to, pose: p });
        });
        // кольцо флота: shipPose(index, t) — 8 бортов (чётные — курьер, нечётные — грузовик)
        for (var i = 0; i < 8; i++) {
            var q = null;
            try { q = M.shipPose(i, t); } catch (e) { q = null; }
            if (q) out.push({ id: 'ring:' + i, kind: 'ring', art: q.art, title: 'кольцо ' + i, pose: q });
        }
        return out;
    }
    var api = { objects: objects };
    if (typeof window !== 'undefined') window.ObjectCenter = api;
    else if (typeof module === 'object' && module.exports) module.exports = api;
})();
