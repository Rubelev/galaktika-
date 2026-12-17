// ============================================================================
//  DARK-SAIL-GAME.JS — игровой слой «Тёмного паруса».
//
//  Связывает физику dark-sail.js с кораблями игры:
//    • ветер в плоскости эклиптики (проекция 3D-ветра) — WIND = (−113.6; +25.5) км/с;
//    • парус корабля: масса, площадь A_geom, когерентность C, C_D = 1;
//    • время перелёта: только по ветру (W·d > 0), иначе маршрут недоступен.
//
//  Формула вдоль маршрута (d — единичный вектор маршрута):
//    w_eff = W · d                     (км/с, >0 — по ветру)
//    a₀    = C_D ρ |W| w_eff A_eff / M  (м/с², проекция силы на маршрут)
//    v_term = w_eff                    (км/с, потолок — НЕ 230, а проекция ветра)
//    s(t)  = v_w t − (v_w²/a₀) ln(1 + a₀t/v_w)
//
//  Эталон из модели (100 т, C=10¹², A_geom=3.47·10⁴ м², C_D=1) при
//  w_eff = |W| даёт 1g только для полного ветра 230 км/с. В плоскости
//  эклиптики |W_2D| = 116,4 км/с — поэтому a₀ в игре в 3,9 раза меньше.
// ============================================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.DarkSailGame = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const RHO = 5.35e-22;        // кг/м³
    const CD = 1;
    const BASE_C = 1e12;         // когерентность эталона
    const AREA_PER_TON = 347;    // м² на тонну (100 т → 3,47·10⁴ м²)
    const WIND = { x: -113.6, y: 25.5 };   // км/с, проекция на плоскость эклиптики
    const WIND_MAG = Math.hypot(WIND.x, WIND.y);   // 116,4 км/с

    // СХЕМА КОРАБЛЕЙ «ТЁМНЫЙ ПАРУС» (17.12.2026).
    // Площадь паруса A_geom = AREA_PER_TON × масса (эталон: 100 т → 3,47·10⁴ м²).
    // Когерентность C = BASE_C × share × тюнинг(двигатель/технологии).
    // Двигатель (drive) — ТОЛЬКО манёвровый: старт, посадка, орбита, док.
    // thrust — тяга одного двигателя, кН; engines — число двигателей.
    const HULLS = {
        jet_scout:          { mass: 45,  share: 0.40, drive: 'jet',    engines: 1, thrust: 450,  orderCls: 'light' },
        jet_hauler:         { mass: 320, share: 0.30, drive: 'jet',    engines: 2, thrust: 800,  orderCls: 'hauler' },
        ion_courier:        { mass: 90,  share: 0.40, drive: 'ion',    engines: 2, thrust: 1200, orderCls: 'light' },
        ion_corsair:        { mass: 140, share: 0.40, drive: 'ion',    engines: 2, thrust: 1300, orderCls: 'light' },
        ion_prospector:     { mass: 180, share: 0.30, drive: 'ion',    engines: 2, thrust: 1000, orderCls: 'hauler' },
        plasma_interceptor: { mass: 120, share: 1.00, drive: 'plasma', engines: 3, thrust: 900,  orderCls: 'fighter' },
        plasma_lancer:      { mass: 150, share: 0.80, drive: 'plasma', engines: 3, thrust: 400,  orderCls: 'fighter' },
        grav_frigate:       { mass: 260, share: 0.30, drive: 'grav',   engines: 3, thrust: 1100, orderCls: 'heavy' },
        grav_colossus:      { mass: 600, share: 0.25, drive: 'grav',   engines: 4, thrust: 700,  orderCls: 'heavy' }
    };

    // Классы кораблей (совпадают с motion-core.js и motion_core.php)
    const CLS = {
        fighter: { mass: 120, share: 1.00 },
        light:   { mass: 45,  share: 0.40 },
        hauler:  { mass: 320, share: 0.30 },
        heavy:   { mass: 260, share: 0.30 }
    };

    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

    // Параметры паруса корабля. opts: { engineLevel (0..5), techLevel (0..10) }
    function ship(art, opts) {
        const o = opts || {};
        const h = HULLS[art];
        const s = o.mass ? { mass: o.mass, share: o.share } : (h || CLS[art] || CLS.light);
        const mass = s.mass;
        const share = (typeof s.share === 'number') ? s.share : 0.4;
        const eng = 1 + 0.08 * clamp(o.engineLevel || 0, 0, 5);
        const tech = 1 + 0.05 * clamp(o.techLevel || 0, 0, 10);
        const coh = BASE_C * share * eng * tech;
        const aGeom = AREA_PER_TON * mass;     // м²
        const aEff = coh * aGeom;              // м²
        return {
            mass: mass, share: share, coh: coh, aGeom: aGeom, aEff: aEff,
            massKg: mass * 1000, cd: CD
        };
    }

    // Эффективная скорость ветра вдоль единичного направления (км/с).
    // >0 — по ветру; ≤0 — против/поперёк: парус идти не может.
    function windAlong(dx, dy) {
        const len = Math.hypot(dx, dy) || 1;
        return (WIND.x * dx + WIND.y * dy) / len;
    }

    // a₀ вдоль маршрута, м/с². wEff — км/с (>0).
    function a0(shipObj, wEff) {
        const w = wEff * 1000;
        const full = Math.hypot(WIND.x, WIND.y) * 1000;
        // F = C_D ρ |W| w_eff A_eff;  M — в кг
        return CD * RHO * full * w * shipObj.aEff / shipObj.massKg;
    }

    // Время достижения расстояния distKm при старте с покоя (бинарный поиск).
    // Возвращает Infinity, если ветер не помогает (wEff ≤ 0).
    function timeForDistance(distKm, shipObj, wEff) {
        if (!(wEff > 0)) return Infinity;
        const a = a0(shipObj, wEff);
        if (!(a > 0)) return Infinity;
        const vw = wEff * 1000;
        const S = Math.max(1, distKm * 1000);
        let lo = 0, hi = Math.max(1e3, S / vw * 1.0001 + 1e12);
        for (let i = 0; i < 200; i++) {
            const mid = (lo + hi) / 2;
            const s = vw * mid - (vw * vw / a) * Math.log(1 + a * mid / vw);
            if (s < S) lo = mid; else hi = mid;
        }
        return (lo + hi) / 2;
    }

    // Доля пройденного пути по времени (для анимации). tSec — игровые секунды.
    function shareAt(distKm, shipObj, wEff, tSec) {
        if (!(wEff > 0)) return 0;
        const total = timeForDistance(distKm, shipObj, wEff);
        if (!isFinite(total) || total <= 0) return 0;
        const a = a0(shipObj, wEff);
        const vw = wEff * 1000;
        const t = clamp(tSec, 0, total);
        const s = vw * t - (vw * vw / a) * Math.log(1 + a * t / vw);
        return clamp(s / Math.max(1, distKm * 1000), 0, 1);
    }

    // Полный расчёт перелёта: {ok, sec, wEff, a0, vTerm, share(prof, t)}
    // Лавировка: в игре используется модуль проекции ветра на маршрут
    // (гравитационный киль у Солнца/планеты — «вторая опора» из модели).
    // Знак сохраняется в поле tack: true — маршрут идёт «в лоб», но лавировкой.
    function leg(distKm, art, dirX, dirY, opts) {
        const s = ship(art, opts);
        const signed = windAlong(dirX, dirY);
        const wEff = Math.abs(signed);
        const ok = wEff > WIND_MAG * 0.02;
        const sec = ok ? timeForDistance(distKm, s, wEff) : Infinity;
        return {
            ok: ok, sec: sec, wEff: wEff, vTerm: wEff, tack: signed < 0,
            a0: ok ? a0(s, wEff) : 0, ship: s,
            timeForDistance: function (d) { return timeForDistance(d, s, wEff); },
            shareAt: function (t) { return shareAt(distKm, s, wEff, t); }
        };
    }

    // Манёвровый двигатель: ускорение = тяга/масса (кН/т = м/с²).
    // Используется ТОЛЬКО для старта, посадки, орбиты и стыковки — не для
    // межпланетного хода (ход — только парус).
    function maneuver(art, opts) {
        const o = opts || {};
        const h = HULLS[art];
        if (!h) return null;
        const eng = 1 + 0.08 * clamp(o.engineLevel || 0, 0, 5);
        const mass = h.mass;
        const totalKn = (h.engines || 1) * (h.thrust || 100) * eng;
        const accel = totalKn / mass;                 // м/с²
        return {
            drive: h.drive, mass: mass, engines: h.engines,
            thrustKn: Math.round(totalKn),
            accel: Math.round(accel * 100) / 100,
            dv1kmS: Math.round(1000 / accel),          // сек на 1 км/с манёвра
            timeDvKmS: function (dvKmS) { return Math.round((dvKmS * 1000) / accel); }
        };
    }

    return {
        HULLS: HULLS, maneuver: maneuver,
        RHO: RHO, CD: CD, BASE_C: BASE_C, AREA_PER_TON: AREA_PER_TON,
        WIND: WIND, WIND_MAG: WIND_MAG,
        CLS: CLS,
        ship: ship, windAlong: windAlong, a0: a0,
        timeForDistance: timeForDistance, shareAt: shareAt, leg: leg
    };
});
