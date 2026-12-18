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
        if (k !== 'platform' && k !== 'gas' && k !== 'colony' && k !== 'pirate' && k !== 'belt') return null;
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
        if (k === 'pirate') {
            // геометрия пирата — без побочек (notify/loot/routeEl остаются в updateCivilTraffic)
            var RAID = 700, HOME = 380, FEAST = 260, DELIVER = 420, CYCLE = RAID + HOME + FEAST + DELIVER;
            var tm = (t + (it.phase || 0) * 500) % CYCLE;
            var base = planetPoint('jupiter');
            if (!base) return null;
            var d = Math.hypot(base.x, base.y) || 1;
            var homeP = { x: base.x + (base.x / d) * 26, y: base.y + (base.y / d) * 26 };
            var targets = ['earth', 'mars', 'saturn'];
            var victim = planetPoint(targets[(it.idx || 0) % targets.length]);
            var pxp = homeP.x, pyp = homeP.y, head = 0, carrying = false, feast = false, delivering = false;
            if (victim && tm < RAID) {
                var ap = (t / 300 + (it.phase || 0)) * Math.PI * 2;
                var rp = 22 + (it.idx || 0) * 4;
                pxp = victim.x + Math.cos(ap) * rp; pyp = victim.y + Math.sin(ap) * rp;
                head = ap * 180 / Math.PI + 90;
            } else if (tm < RAID + HOME) {
                carrying = true;
                var kp = Math.min(1, (tm - RAID) / HOME);
                var ep = kp * kp * (3 - 2 * kp);
                var fromp = victim || homeP;
                pxp = fromp.x + (homeP.x - fromp.x) * ep; pyp = fromp.y + (homeP.y - fromp.y) * ep;
                head = Math.atan2(homeP.y - fromp.y, homeP.x - fromp.x) * 180 / Math.PI + 90;
            } else if (tm < RAID + HOME + FEAST) {
                feast = true;
            } else {
                delivering = true;
                var buyerId = ((it.idx || 0) % 2 === 0) ? 'earth' : 'mars';
                var buyer = planetPoint(buyerId);
                if (buyer) {
                    var kd = Math.min(1, (tm - RAID - HOME - FEAST) / DELIVER);
                    var ed = kd * kd * (3 - 2 * kd);
                    pxp = homeP.x + (buyer.x - homeP.x) * ed; pyp = homeP.y + (buyer.y - homeP.y) * ed;
                    head = Math.atan2(buyer.y - homeP.y, buyer.x - homeP.x) * 180 / Math.PI + 90;
                }
            }
            return { x: pxp, y: pyp, ang: head, carrying: carrying, feast: feast, delivering: delivering };
        }

        if (k === 'belt') {
            var MINE = 800;
            var P0 = planetPoint(it.destId || 'earth');
            var bp0 = { x: Math.cos((t / (it.beltPeriod || 60000) + (it.phase || 0)) * Math.PI * 2) * it.radius,
                        y: Math.sin((t / (it.beltPeriod || 60000) + (it.phase || 0)) * Math.PI * 2) * it.radius };
            var distPx0 = P0 ? Math.hypot(P0.x - bp0.x, P0.y - bp0.y) : 0;
            var beltKm = distPx0 * 808649;
            var FLY = (window.Motion && window.Motion.kinSec) ? Math.max(60, Math.round(window.Motion.kinSec(beltKm, 'hauler')))
                        : Math.max(420, Math.round(distPx0 * 45 / 60) * 60);
            var CYCLE = MINE + FLY + 600;
            var tm = (t + (it.phase || 0) * 300) % CYCLE;
            var beltPeriod = Math.max(2400, 2 * Math.PI * Math.abs(it.radius || 200) * 45);
            var ab = (t / beltPeriod + (it.phase || 0)) * Math.PI * 2;
            var beltP = { x: Math.cos(ab) * it.radius, y: Math.sin(ab) * it.radius };
            var destId = it.destId || (it.targetId = it.targetId || (Math.random() < 0.5 ? 'earth' : 'mars'));
            var P = planetPoint(destId);
            var bx = beltP.x, by = beltP.y, hd = 0, carrying = false, unloading = false;
            if (P && tm >= MINE && tm < MINE + FLY) {
                carrying = true;
                var kk = Math.min(1, (tm - MINE) / FLY);
                var ee = kk * kk * (3 - 2 * kk);
                var dd = Math.hypot(P.x, P.y) || 1;
                var tx = P.x - (P.x / dd) * 12, ty = P.y - (P.y / dd) * 12;
                bx = beltP.x + (tx - beltP.x) * ee; by = beltP.y + (ty - beltP.y) * ee;
                hd = Math.atan2(ty - beltP.y, tx - beltP.x) * 180 / Math.PI + 90;
            } else if (P && tm >= MINE + FLY) {
                unloading = true;
                var dd2 = Math.hypot(P.x, P.y) || 1;
                bx = P.x - (P.x / dd2) * 12; by = P.y - (P.y / dd2) * 12;
            }
            return { x: bx, y: by, ang: hd, carrying: carrying, unloading: unloading };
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
