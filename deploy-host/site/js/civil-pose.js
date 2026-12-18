// ============================================================================
//  CIVIL-POSE.JS — чистые pose(tMs) для части гражданского трафика.
//
//  Перенесены формулы из updateCivilTraffic (solar.js) без побочных эффектов:
//    platform — платформа на орбите планеты
//    gas      — газовый танкер у планеты-гиганта (луна + орбита)
//    colony   — колониальный борт у планеты (плюс общий круговой фазовый ход)
//  Остальные виды (pirate/belt/lunar) пока не перенесены — для них ObjectCenter
//  берёт снимок из __poseCache.
//
//  Зависит от глобальных переменных solar.js: planetNodes, moonNodes,
//  EPOCH_MS, DAY_MS, CIVIL_PERIOD_GAME_S, timeScale.
// ============================================================================
(function () {
    'use strict';
    function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }

    function compute(it, tMs) {
        var k = it && it.kind;
        if (k !== 'platform' && k !== 'gas' && k !== 'colony') return null;
        var PN = (typeof planetNodes !== 'undefined') ? planetNodes : null;
        if (!PN) return null;
        var sc = (typeof timeScale === 'number' && timeScale > 0) ? timeScale : 1;
        var t = tMs / 1000 / sc;
        var n = PN[it.planetIndex];
        if (!n) return null;
        var baseX = 0, baseY = 0;
        if (n.x !== undefined) { baseX = n.x; baseY = n.y; }
        else {
            var days0 = (tMs - EPOCH_MS) / DAY_MS;
            var a0 = ((n.epoch || 0) + (days0 / (n.period || 365)) * 360) * Math.PI / 180;
            baseX = Math.cos(a0) * (n.radius || 200);
            baseY = Math.sin(a0) * (n.radius || 200);
        }
        if (k === 'platform') {
            var angP = it.phase + (t / 2400) * Math.PI * 2 * it.speed;
            var pr = Math.min(34, Math.max(12, it.radius || 20));
            return { x: baseX + Math.cos(angP) * pr, y: baseY + Math.sin(angP) * pr,
                     ang: angP * 180 / Math.PI + 90 };
        }
        var cx, cy;
        if (k === 'gas') {
            var MN = (typeof moonNodes !== 'undefined') ? moonNodes : [];
            var mn = MN.filter(function (m) {
                var el = m.moon;
                var nm = el && (el.getAttribute('data-moon') || (el.textContent || '').trim());
                return nm && it.moonName && nm.indexOf(it.moonName.split(' ')[0]) >= 0;
            }).find(function (m) {
                var host = m.moon && m.moon.closest && m.moon.closest('.planet');
                return !host || !n.planet || host === n.planet;
            });
            var mx = 0, my = 0;
            if (mn) {
                var days = (tMs - EPOCH_MS) / DAY_MS;
                var a1 = ((mn.epoch || 0) + (days / (mn.period || 27)) * 360) * Math.PI / 180;
                mx = Math.cos(a1) * (mn.radius || 30);
                my = Math.sin(a1) * (mn.radius || 30);
            }
            cx = baseX + mx; cy = baseY + my;
        } else { // colony
            cx = baseX; cy = baseY;
        }
        var ang = it.phase + (t / CIVIL_PERIOD_GAME_S) * Math.PI * 2 * it.speed;
        var px = cx + Math.cos(ang) * it.radius;
        var py = cy + Math.sin(ang) * it.radius;
        return { x: px, y: py, ang: ang * 180 / Math.PI + 90 };
    }
    window.CivilPose = { compute: compute };
})();
