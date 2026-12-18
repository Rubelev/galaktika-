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
        // гражданский трафик: platform/gas/colony — чистая pose(tMs) из CivilPose;
        // pirate/belt — пока снимок из __poseCache (id = civil-N)
        try {
            if (typeof civilItems !== 'undefined') {
                for (var ci = 0; ci < civilItems.length; ci++) {
                    var it = civilItems[ci];
                    var pcs = (w.CivilPose && w.CivilPose.compute) ? w.CivilPose.compute(it, t) : null;
                    if (pcs) {
                        var artc = ((it.el && it.el.style && it.el.style.backgroundImage) || '').match(/ships\/vol\/([a-z_]+)\.png/);
                        out.push({ id: 'civil:' + ci, kind: 'civil', art: artc ? artc[1] : '',
                                   title: (it.el && it.el.title) || '',
                                   pose: { x: pcs.x, y: pcs.y, ang: pcs.ang, opacity: 1, phase: 'civil' } });
                        continue;
                    }
                    var pp = w.__poseCache ? w.__poseCache.get('civil-' + ci) : null;
                    if (pp) out.push({ id: 'civil:' + ci, kind: 'civil', art: pp.art || '',
                                       title: (it.el && it.el.title) || '',
                                       pose: { x: pp.x, y: pp.y, ang: pp.ang, opacity: pp.opacity, phase: 'civil' } });
                }
            }
        } catch (e2) {}
        // существующий SHIP_REGISTRY (единый реестр бортов): pose(simulatedTime) — чистые
        try {
            if (w.__shipRegistry && w.__shipRegistry.forEach) {
                w.__shipRegistry.forEach(function (rec, id) {
                    var pp = null;
                    try { pp = rec.pose(t); } catch (e3) { pp = null; }
                    if (pp) out.push({ id: 'ship:' + id, kind: 'ship', art: pp.art || '',
                                       title: (rec.el && rec.el.title) || '', pose: pp });
                });
            }
        } catch (e4) {}
        return out;
    }
    var api = { objects: objects };
    if (typeof window !== 'undefined') window.ObjectCenter = api;
    else if (typeof module === 'object' && module.exports) module.exports = api;
})();
