// ============================================================================
//  SAILMAP.JS — визуальная карта «Тёмного паруса» (?sailmap=1).
//
//  Показывает без входа в игру:
//    • орбиты всех тел (по a, e из Motion.TABLES.bodies, та же шкала orbitPx);
//    • маршруты флота (Motion.TABLES.routes) и борта на них — по s(t)/S;
//    • стрелку ветра W_2D (−113.6; +25.5) км/с и угол 167.3°;
//    • подписи: ETA, w_eff, a₀, фазу (разгон/торможение).
//
//  Это диагностика ядра движения: видно, где корабль на траектории.
// ============================================================================
(function (global) {
    'use strict';
    const params = new URLSearchParams(location.search);
    if (!params.has('sailmap')) return;

    function boot() {
        const M = window.Motion, DG = window.DarkSailGame;
        if (!M || !DG) { setTimeout(boot, 300); return; }
        if (document.getElementById('sailmap-canvas')) return;

        const cv = document.createElement('canvas');
        cv.id = 'sailmap-canvas';
        cv.style.cssText = 'position:fixed;inset:0;z-index:100050;background:#04070e;display:block';
        document.body.appendChild(cv);

        // подпись/кнопка выхода
        const bar = document.createElement('div');
        bar.style.cssText = 'position:fixed;left:14px;top:12px;z-index:100051;color:#cfe6ff;' +
            'font:12px ui-monospace,monospace;background:rgba(6,12,22,.8);padding:6px 10px;border-radius:8px';
        bar.textContent = 'Тёмный парус · ?sailmap=1 · Esc — выйти';
        document.body.appendChild(bar);
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { cv.remove(); bar.remove(); } });

        const ctx = cv.getContext('2d');
        let W = 0, H = 0, k = 1, cx = 0, cy = 0;
        function resize() {
            W = cv.width = window.innerWidth; H = cv.height = window.innerHeight;
            const maxR = M.orbitPx(30.069);
            k = (Math.min(W, H) / 2 - 40) / maxR;
            cx = W / 2; cy = H / 2;
        }
        resize();
        window.addEventListener('resize', resize);

        const WIND = DG.WIND, WANG = Math.atan2(WIND.y, WIND.x);

        function arrow(x0, y0, x1, y1, color, w) {
            ctx.strokeStyle = color; ctx.lineWidth = w || 2;
            ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
            const a = Math.atan2(y1 - y0, x1 - x0);
            ctx.beginPath(); ctx.moveTo(x1, y1);
            ctx.lineTo(x1 - 12 * Math.cos(a - 0.4), y1 - 12 * Math.sin(a - 0.4));
            ctx.lineTo(x1 - 12 * Math.cos(a + 0.4), y1 - 12 * Math.sin(a + 0.4));
            ctx.closePath(); ctx.fillStyle = color; ctx.fill();
        }

        function draw(tMs) {
            ctx.fillStyle = '#04070e'; ctx.fillRect(0, 0, W, H);
            // звёзды
            ctx.fillStyle = 'rgba(180,210,255,.35)';
            for (let i = 0; i < 140; i++) {
                const x = ((i * 733) % 997) / 997 * W, y = ((i * 389) % 1009) / 1009 * H;
                ctx.fillRect(x, y, 1, 1);
            }

            // орбиты
            const bodies = M.TABLES.bodies;
            Object.keys(bodies).forEach(function (id) {
                const b = bodies[id];
                ctx.strokeStyle = 'rgba(80,130,190,.35)'; ctx.lineWidth = 1;
                ctx.beginPath();
                for (let i = 0; i <= 180; i++) {
                    const nu = i / 180 * Math.PI * 2;
                    const r = b.a * (1 - b.e * b.e) / (1 + b.e * Math.cos(nu));
                    const px = Math.cos(nu) * M.orbitPx(r) * k + cx;
                    const py = Math.sin(nu) * M.orbitPx(r) * k + cy;
                    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
                }
                ctx.stroke();
            });

            // Солнце
            ctx.fillStyle = '#ffe08a';
            ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill();

            // тела
            Object.keys(bodies).forEach(function (id) {
                const p = M.bodyAt(id, tMs);
                if (!p) return;
                const x = p.x * k + cx, y = p.y * k + cy;
                ctx.fillStyle = '#9ec7ff'; ctx.beginPath(); ctx.arc(x, y, Math.max(2, p.size * 0.35), 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = 'rgba(190,220,255,.65)'; ctx.font = '10px ui-monospace,monospace';
                ctx.fillText(id, x + 6, y - 4);
            });

            // маршруты и борта
            const routes = M.TABLES.routes || [];
            let shipsShown = 0;
            routes.forEach(function (r) {
                const pose = null;
                let ps = null;
                try { ps = M.routePose(r.id, 0, tMs); } catch (e) { ps = null; }
                if (!ps) return;
                const A = M.bodyAt(r.from, tMs), B = M.bodyAt(r.to, tMs);
                if (!A || !B) return;
                ctx.strokeStyle = 'rgba(120,200,255,.28)'; ctx.lineWidth = 1.5;
                ctx.beginPath(); ctx.moveTo(A.x * k + cx, A.y * k + cy); ctx.lineTo(B.x * k + cx, B.y * k + cy); ctx.stroke();
                // корабль
                const x = ps.x * k + cx, y = ps.y * k + cy;
                ctx.fillStyle = ps.phase === 'fly' ? '#7fe3a8' : '#e6cf95';
                ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
                shipsShown++;
                if (shipsShown <= 4) {
                    ctx.fillStyle = 'rgba(230,207,149,.8)'; ctx.font = '11px ui-monospace,monospace';
                    ctx.fillText(r.id + ' · ' + ps.phase + ' · цикл ' + (ps.total / 86400).toFixed(1) + ' сут', x + 8, y + 4);
                }
            });

            // Цермело: оптимальный курс и время
            if (window.Zermelo) {
                ctx.fillStyle = '#c6a8ff'; ctx.font = '11px ui-monospace,monospace';
                ctx.fillText('Цермело: оптимальный курс (галсы)', 14, 48);
                routes.forEach(function (r, i) {
                    const A = M.bodyAt(r.from, tMs), B = M.bodyAt(r.to, tMs); if (!A || !B) return;
                    const dx = B.x - A.x, dy = B.y - A.y;
                    const km = Math.hypot(dx, dy) * (M.TABLES.motion.kmPerAu / M.TABLES.motion.pxPerAuAtEarth);
                    const sh = DG.ship(r.art || 'jet_scout', {});
                    const z = window.Zermelo.opt(km, dx, dy, sh, tMs / 1000);
                    const zd = z.zermeloDays > 1e8 ? '∞' : z.zermeloDays.toFixed(1) + ' сут';
                    const dd = z.directDays > 1e8 ? '∞' : z.directDays.toFixed(1) + ' сут';
                    ctx.fillText(r.id + ': Цермело ' + zd + ' · сейчас ' + dd + ' · галсы ' + z.heading1.toFixed(0) + '°/' + z.heading2.toFixed(0) + '°', 14, 62 + i * 14);
                });
            }

            // Ветряные окна: лучший старт за год по временному графу
            if (window.WindGraph) {
                const minute = Math.floor(tMs / 60000);
                if (!window.__wgCache || window.__wgCache.minute !== minute) {
                    try { window.__wgCache = { minute: minute, w: window.WindGraph.windows(tMs / 1000, 365, 15, 'jet_scout') }; }
                    catch (e) { window.__wgCache = { minute: minute, w: [] }; }
                }
                const ws = window.__wgCache.w || [];
                ctx.fillStyle = '#9fd6ff'; ctx.font = '11px ui-monospace,monospace';
                ctx.fillText('Ветряные окна — лучший старт за год:', 14, 134);
                ws.slice(0, 8).forEach(function (w, i) {
                    ctx.fillText(w.from + '→' + w.to + ': через ' + w.waitDays.toFixed(0) + ' дн → ' + w.tripDays.toFixed(1) + ' сут (сейчас ' + (w.nowDays ? w.nowDays.toFixed(1) : '∞') + ' сут)', 14, 148 + i * 14);
                });
            }

            // стрелка ветра + подпись
            const wx = W - 150, wy = 60;
            const len = 80;
            arrow(wx, wy, wx + Math.cos(WANG) * len, wy + Math.sin(WANG) * len, '#ffcf6a', 3);
            ctx.fillStyle = '#ffcf6a'; ctx.font = '12px ui-monospace,monospace';
            ctx.fillText('ветер ' + DG.WIND_MAG.toFixed(2) + ' км/с', wx - 40, wy - 26);
            ctx.fillText('θ = ' + (WANG * 180 / Math.PI).toFixed(2) + '°', wx - 40, wy - 10);

            // сводка
            ctx.fillStyle = 'rgba(200,226,255,.85)'; ctx.font = '12px ui-monospace,monospace';
            ctx.fillText('корпусов: ' + Object.keys(DG.HULLS).length + ' · маршрутов: ' + routes.length +
                         ' · бортов: ' + shipsShown + ' · ' + new Date(tMs).toISOString().slice(0, 16).replace('T', ' '), 14, H - 16);
        }

        function loop() {
            const t = (window.simulatedTime !== undefined) ? window.simulatedTime : Date.now();
            draw(t);
            requestAnimationFrame(loop);
        }
        loop();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 1200); });
    else setTimeout(boot, 1200);
})(typeof window !== 'undefined' ? window : globalThis);
