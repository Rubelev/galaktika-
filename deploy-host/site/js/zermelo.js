// ============================================================================
//  ZERMELO.JS — оптимальный курс в однородном ветре («модель Цермело»).
//
//  Наша динамика: скорость направлена по курсу d, предел v∞ = W·d,
//  разгон a0(d) = ρ|W|(W·d)A_eff/M.  В однородном поле перекладывание
//  галсов d1/d2 даёт среднюю скорость вдоль линии пути e:
//
//      w* = |W| (1 + cos α) / 2 = (|W| + W·e) / 2
//
//  (α — угол между ветром и направлением e). Это наибольшее собственное
//  значение квадратичной формы d·e · d·W. Курс оптимального галса:
//      d± = normalize(e ± n),  n = W/|W|   (зеркальные галсы).
//  Скорость вдоль пути — как у паруса с эффективным ветром w*:
//  timeForDistance(km, ship, w*) (разгон + торможение манёвровым двигателем).
//
//  Честно: без второй опоры (гравитационного киля) идти строго против
//  ветра нельзя: w* = 0 → ∞.  Старое игровое |W·e| (лавировка с килём)
//  возвращается опцией keel:true — для сравнения.
// ============================================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.Zermelo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    function norm(x, y) { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l, len: l }; }
    function deg(x, y) { return ((Math.atan2(y, x) * 180 / Math.PI) % 360 + 360) % 360; }

    function opt(distKm, dx, dy, ship, tSec, opts) {
        const G = (typeof window !== 'undefined' && window.DarkSailGame) ||
                  (typeof globalThis !== 'undefined' && globalThis.DarkSailGame);
        if (!G) return null;
        const o = opts || {};
        const W = (G.windAt && typeof tSec === 'number') ? G.windAt(tSec) : { x: G.WIND.x, y: G.WIND.y };
        const wm = Math.hypot(W.x, W.y);
        const e = norm(dx, dy);
        const ex = e.x, ey = e.y;
        const wAlong = W.x * ex + W.y * ey;          // W·e
        const wDirect = Math.abs(wAlong);             // старое игровое правило (abs, с килём)
        const wStar = (wm + wAlong) / 2;              // Цермело: (|W| + W·e)/2
        const blockedZ = wStar <= wm * 0.02;
        const blockedDirect = wDirect <= wm * 0.02;

        const directSec = blockedDirect ? 1e12 : G.timeForDistance(distKm, ship, wDirect, o);
        const zSec = blockedZ ? 1e12 : G.timeForDistance(distKm, ship, wStar, o);

        // зеркальные оптимальные галсы: d± = normalize(e ± n)
        const nx = W.x / wm, ny = W.y / wm;
        const d1 = norm(ex + nx, ey + ny);
        const d2 = norm(ex - nx, ey - ny);
        // доля времени на галсе d1 в оптимальной смеси (поровну по прогрессу):
        const w1 = W.x * d1.x + W.y * d1.y;
        const w2 = W.x * d2.x + W.y * d2.y;
        const v1 = { x: d1.x * w1, y: d1.y * w1 };
        const v2 = { x: d2.x * w2, y: d2.y * w2 };
        // смесь с весами p и 1-p даёт прогресс вдоль e = wStar, если p·(v1·e)+(1-p)(v2·e)=wStar;
        const p = (wStar - (v2.x * ex + v2.y * ey)) / Math.max(1e-9, (v1.x * ex + v1.y * ey) - (v2.x * ex + v2.y * ey));

        return {
            wm: wm, wAlong: wAlong, wDirect: wDirect, wStar: wStar,
            heading1: deg(d1.x, d1.y), heading2: deg(d2.x, d2.y),
            mixP: Math.min(1, Math.max(0, p)),
            directSec: directSec, zermeloSec: zSec,
            directDays: directSec / 86400, zermeloDays: zSec / 86400,
            saved: directSec < 1e11 && zSec < 1e11 ? (1 - zSec / directSec) : null,
            blockedDirect: blockedDirect, blockedZermelo: blockedZ
        };
    }

    return { opt: opt };
});
