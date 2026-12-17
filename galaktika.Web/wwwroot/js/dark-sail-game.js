// ============================================================================
//  DARK-SAIL-GAME.JS — игровой слой «Тёмного паруса» (ядро).
//
//  Здесь ВСЯ математика движения:
//    • ветер в плоскости эклиптики: W = (−113.6; +25.5) км/с, |W| = 116.43;
//    • 2D-проекция 3D-ветра; опционально годовая модуляция (seasonFactor);
//    • 9 корпусов (масса, парус A_geom, доля когерентности, манёвровый двигатель);
//    • разгон парусом + торможение манёвровым двигателем (этап торможения);
//    • лавировка только при наличии второй опоры (keel) — гравитационный киль;
//    • доля пути s(t)/S для анимации (физическая траектория, не smoothstep).
//
//  Формулы (d — единичный вектор маршрута):
//    w_eff = |W·d|                     км/с (по ветру; при keel=false — только >0)
//    a₀    = C_D ρ |W| w_eff A_eff / M  м/с², A_eff = C·A_geom
//    v(t)  = v_w t/(1 + a₀t/v_w)… (см. ниже)  v_w = w_eff·1000 м/с
//    s(v)  = (v_w²/a₀)·[x − ln(1+x)],  x = v/(v_w − v)
//    торможение: b = тяга/масса (м/с²), s_b = v_b²/(2b), t_b = v_b/b
//    S = s_acc(v_b) + v_b²/(2b)  →  v_b бисекцией, t = t_acc(v_b) + v_b/b
//    тепло: P_inc − P_use; P_inc = ½ρ|u|u²·C·A_geom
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
    const WIND_MAG = Math.hypot(WIND.x, WIND.y);   // 116.43 км/с
    const V_EARTH = 29.8;        // км/с
    const YEAR_S = 3.156e7;

    // СХЕМА КОРАБЛЕЙ «ТЁМНЫЙ ПАРУС» (17.12.2026).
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

    // Классы приказов (motion-core.js / motion_core.php). aMan — манёвровое
    // ускорение (км? нет — кН/т = м/с²): fighter 2700/120, light 450/45,
    // hauler 1600/320, heavy 3300/260.
    const CLS = {
        fighter: { mass: 120, share: 1.00, aMan: 22.50 },
        light:   { mass: 45,  share: 0.40, aMan: 10.00 },
        hauler:  { mass: 320, share: 0.30, aMan: 5.00 },
        heavy:   { mass: 260, share: 0.30, aMan: 12.6923 }
    };

    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

    // ГРАВИТАЦИОННАЯ УСТАНОВКА «КИЛЬ» — вторая опора для лавировки.
    // Без неё допустим только ход по ветру (W·d > 0). С ней идём |W·d|,
    // но только если проекция ветра больше порога мёртвой зоны.
    // Модернизация 1..5 снижает порог (шире сектор лавировки), ценой массы.
    const GRAV = {
        name: 'Гравитационная установка «Киль»',
        levels: [
            { level: 1, massFrac: 0.06, threshold: 0.020 },
            { level: 2, massFrac: 0.08, threshold: 0.015 },
            { level: 3, massFrac: 0.10, threshold: 0.010 },
            { level: 4, massFrac: 0.13, threshold: 0.006 },
            { level: 5, massFrac: 0.16, threshold: 0.003 }
        ]
    };
    function grav(art, level) {
        const h = HULLS[art];
        if (!h) return null;
        const L = GRAV.levels[clamp((level || 1) - 1, 0, GRAV.levels.length - 1)];
        const massT = Math.round(h.mass * L.massFrac * 10) / 10;
        return { level: L.level, name: GRAV.name, massFrac: L.massFrac, massT: massT,
                 threshold: L.threshold, thresholdKmS: L.threshold * WIND_MAG,
                 note: 'вторая опора: лавировка |W·d|' };
    }

    // Манёвровое ускорение борта (м/с²) по HULLS или CLS.
    function hullAMan(art, opts) {
        const o = opts || {};
        const bonus = 1 + 0.08 * clamp(o.engineLevel || 0, 0, 5);
        const h = HULLS[art];
        if (h) return ((h.engines || 1) * (h.thrust || 100) * bonus) / h.mass;
        const c = CLS[art];
        if (c && c.aMan) return c.aMan * bonus;
        return 0;
    }

    // Параметры паруса корабля. opts: { engineLevel (0..5), techLevel (0..10), mass, share }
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
            massKg: mass * 1000, cd: CD, aMan: hullAMan(art, { engineLevel: o.engineLevel })
        };
    }

    // Эффективная скорость ветра вдоль единичного направления (км/с).
    // >0 — по ветру; ≤0 — против/поперёк. В игре берётся модуль (лавировка),
    // если есть вторая опора — см. leg(..., { keel }).
    function windAlong(dx, dy, tSec) {
        const len = Math.hypot(dx, dy) || 1;
        let w = (WIND.x * dx + WIND.y * dy) / len;
        if (typeof tSec === 'number') w *= seasonFactor(tSec);
        return w;
    }

    // Годовая модуляция (2D): v_rel = |W| + v_earth·cos(2πt/T); давление ∝ v².
    // Амплитуда в 2D — 2·v_earth/|W| = 0.512 (51 %), в 3D — 0.26 (26 %, см. dark-sail.js).
    function seasonFactor(tSec) {
        return 1 + 2 * (V_EARTH / WIND_MAG) * Math.cos(2 * Math.PI * (tSec || 0) / YEAR_S);
    }

    // Ветер с учётом сезона (км/с)
    function windAt(tSec) {
        const f = seasonFactor(tSec);
        return { x: WIND.x * f, y: WIND.y * f, f: f };
    }

    // a₀ вдоль маршрута, м/с². wEff — км/с (>0).
    function a0(shipObj, wEff) {
        const w = wEff * 1000;
        const full = Math.hypot(WIND.x, WIND.y) * 1000;
        return CD * RHO * full * w * shipObj.aEff / shipObj.massKg;
    }

    // ---- профиль перелёта (кэш) --------------------------------------------
    const _cache = new Map();
    function cacheKey(distKm, s, wEff, brakeAccel, seasonT) {
        return [distKm, s.massKg, s.aEff, s.aMan, wEff, brakeAccel, seasonT || 0].join('|');
    }

    function sAccOf(v, a, vw) {
        if (!(v < vw)) return Infinity;
        const x = v / (vw - v);
        return (vw * vw / a) * (x - Math.log(1 + x));
    }

    // Возвращает профиль: {ok, total, tAcc, tBrake, vPeak, vB, a, vw, S, sAcc, sBrake, brake, wEff}
    function profile(distKm, shipObj, wEff, opts) {
        const o = opts || {};
        // Годовая модуляция: seasonTime — секунды эпохи (Date.now()/1000).
        // Применяется ОДИН раз здесь; windAlong(dx,dy,tSec) — отдельная точка входа.
        if (o.seasonTime !== undefined && o.seasonTime !== null) {
            wEff = wEff * seasonFactor(o.seasonTime);
        }
        if (!(wEff > 0)) return { ok: false, total: Infinity, wEff: 0, reason: 'no-wind' };
        const a = a0(shipObj, wEff);
        if (!(a > 0)) return { ok: false, total: Infinity, wEff: wEff, reason: 'a0=0' };
        const vw = wEff * 1000;
        const S = Math.max(1, (distKm || 0) * 1000);
        const brake = (o.brake === false) ? 0 : (shipObj.aMan > 0 ? shipObj.aMan : 0);
        const ck = cacheKey(distKm, shipObj, wEff, brake, o.seasonTime);
        const hit = _cache.get(ck);
        if (hit) return hit;

        let p;
        if (brake > 0) {
            let lo = 0, hi = vw * (1 - 1e-12);
            for (let i = 0; i < 200; i++) {
                const mid = (lo + hi) / 2;
                const s = sAccOf(mid, a, vw) + mid * mid / (2 * brake);
                if (s < S) lo = mid; else hi = mid;
            }
            const vB = (lo + hi) / 2;
            const x = vB / (vw - vB);
            const tAcc = (vw / a) * x;
            const sAcc = sAccOf(vB, a, vw);
            const tBrake = vB / brake;
            p = { ok: true, total: tAcc + tBrake, tAcc: tAcc, tBrake: tBrake, vPeak: vB, vB: vB,
                  a: a, vw: vw, S: S, sAcc: sAcc, sBrake: Math.max(0, S - sAcc), brake: brake, wEff: wEff };
        } else {
            let lo = 0, hi = Math.max(1e3, S / vw * 1.0001 + 1e12);
            for (let i = 0; i < 200; i++) {
                const mid = (lo + hi) / 2;
                const s = vw * mid - (vw * vw / a) * Math.log(1 + a * mid / vw);
                if (s < S) lo = mid; else hi = mid;
            }
            const t = (lo + hi) / 2;
            const v = vw * (a * t / vw) / (1 + a * t / vw);
            p = { ok: true, total: t, tAcc: t, tBrake: 0, vPeak: v, vB: v, a: a, vw: vw,
                  S: S, sAcc: S, sBrake: 0, brake: 0, wEff: wEff };
        }
        if (_cache.size > 6000) _cache.clear();
        _cache.set(ck, p);
        return p;
    }

    // Время достижения расстояния distKm. opts: {brake:false} — без торможения.
    function timeForDistance(distKm, shipObj, wEff, opts) {
        return profile(distKm, shipObj, wEff, opts).total;
    }

    // Доля пройденного пути по времени (для анимации). tSec — игровые секунды.
    function shareAt(distKm, shipObj, wEff, tSec, opts) {
        const p = profile(distKm, shipObj, wEff, opts);
        if (!p.ok || !isFinite(p.total) || p.total <= 0) return 0;
        const t = clamp(tSec, 0, p.total);
        let s;
        if (p.brake > 0) {
            if (t < p.tAcc) {
                const x = p.a * t / p.vw;
                s = (p.vw * p.vw / p.a) * (x - Math.log(1 + x));
            } else {
                const tb = t - p.tAcc;
                s = p.sAcc + p.vB * tb - 0.5 * p.brake * tb * tb;
            }
        } else {
            const x = p.a * t / p.vw;
            s = (p.vw * p.vw / p.a) * (x - Math.log(1 + x));
        }
        return clamp(s / p.S, 0, 1);
    }

    // Полный расчёт перелёта. opts: {engineLevel, techLevel, brake, keel}
    //   keel: есть вторая опора (гравитационный киль) → лавировка |W·d|.
    //   keel=false: ход только по ветру (W·d > 0), иначе ok=false.
    function leg(distKm, art, dirX, dirY, opts) {
        const o = opts || {};
        const s = ship(art, o);
        const signed = windAlong(dirX, dirY);   // сезон применит profile(o.seasonTime)
        const wEff = Math.abs(signed);
        const keel = (o.keel === false) ? false : true;
        const thr = (o.keelLevel ? GRAV.levels[clamp((o.keelLevel || 1) - 1, 0, 4)].threshold : 0.02);
        const ok = (wEff > WIND_MAG * thr) && (keel || signed > 0);
        const p = ok ? profile(distKm, s, wEff, o) : { ok: false, total: Infinity, wEff: wEff };
        return {
            ok: ok, sec: p.total, wEff: wEff, vTerm: wEff, tack: signed < 0, keel: keel,
            a0: ok ? a0(s, wEff) : 0, ship: s, profile: p,
            timeForDistance: function (d) { return timeForDistance(d, s, wEff, o); },
            shareAt: function (t) { return shareAt(distKm, s, wEff, t, o); }
        };
    }

    // Манёвровый двигатель: ускорение = тяга/масса (кН/т = м/с²).
    // Используется ТОЛЬКО для старта, посадки, орбиты, стыковки и ТОРМОЖЕНИЯ.
    function maneuver(art, opts) {
        const o = opts || {};
        const h = HULLS[art];
        if (!h) return null;
        const eng = 1 + 0.08 * clamp(o.engineLevel || 0, 0, 5);
        const mass = h.mass;
        const totalKn = (h.engines || 1) * (h.thrust || 100) * eng;
        const accel = totalKn / mass;
        return {
            drive: h.drive, mass: mass, engines: h.engines,
            thrustKn: Math.round(totalKn),
            accel: Math.round(accel * 100) / 100,
            dv1kmS: Math.round(1000 / accel),
            timeDvKmS: function (dvKmS) { return Math.round((dvKmS * 1000) / accel); }
        };
    }

    // Тепло при разгоне до v (Вт): P_inc − P_use; v=0 → весь поток в тепло.
    function heatAt(shipObj, wEff, v) {
        if (!(wEff > 0)) return 0;
        const vw = wEff * 1000;
        const vv = (v === undefined) ? 0 : v;
        const flux = 0.5 * RHO * Math.abs(vw - vv) * (vw - vv) * (vw - vv) * shipObj.aEff;
        const use = CD * RHO * Math.abs(vw - vv) * (vw - vv) * shipObj.aEff * vv;
        return Math.max(0, flux - use);
    }

    return {
        HULLS: HULLS, maneuver: maneuver, hullAMan: hullAMan, GRAV: GRAV, grav: grav,
        RHO: RHO, CD: CD, BASE_C: BASE_C, AREA_PER_TON: AREA_PER_TON,
        WIND: WIND, WIND_MAG: WIND_MAG, V_EARTH: V_EARTH,
        CLS: CLS,
        ship: ship, windAlong: windAlong, windAt: windAt, seasonFactor: seasonFactor, a0: a0,
        profile: profile, timeForDistance: timeForDistance, shareAt: shareAt, leg: leg,
        heatAt: heatAt
    };
});
