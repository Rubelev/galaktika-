// ============================================================================
//  DARK-SAIL.JS — физика «тёмного паруса» (модель «Тёмный парус», v1.0).
//
//  Источник: «Тёмный парус — модель» (А. Булатов, декабрь 2026).
//  Это ЧИСТАЯ физика без игровых решений: скорость, ускорение, время,
//  мощность, нагрев, когерентность. Игровой слой (классы кораблей, время,
//  маршруты) подключается отдельно — после ответов на вопросы по механике.
//
//  Формулы (СИ):
//    u = v_w − v (скорость потока в системе паруса)
//    F = C_D · ρ · |u| · u · A_eff,   A_eff = C · A_geom
//    a = F / M
//    dv/dt = a₀ (1 − v/v_w)²  (одномерно, вдоль ветра)
//    v(t) = v_w [1 − 1/(1 + a₀t/v_w)]
//    s(t) = v_w t − (v_w²/a₀) ln(1 + a₀t/v_w)
//    P_use = C_D ρ (v_w − v)² A_eff · v
//    P_use/P_inc = 2 C_D x (1 − x)², максимум 8/27 при x = 1/3
//    m_φ ≤ ħ/(R c) = 1.973e-7 эВ / R[м]
//
//  Ветер: Солнечная система летит к l=90°, b=0° (Лебедь) со скоростью 230 км/с,
//  значит поток в системе покоя Солнца направлен ПРОТИВ этого направления.
//  В эклиптике (J2000) направление движения Солнца ≈ (0.494, −0.111, 0.862),
//  ветер ≈ (−0.494, 0.111, −0.862) · 230 км/с.
//  В плоскости эклиптики (2D-карта игры): ветер ≈ (−113.6, +25.5) км/с —
//  это 116.4 км/с под углом 167.3°, потому что 59.6° скорости вне плоскости.
//
//  Работает и в браузере (window.DarkSail), и в Node (require).
// ============================================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.DarkSail = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const C = {
        c: 2.998e8,            // м/с
        g0: 9.81,              // м/с²
        au: 1.496e11,          // м
        year: 3.156e7,         // с
        day: 86400,
        rho: 5.35e-22,         // кг/м³ — плотность тёмного ветра
        vw: 2.30e5,            // м/с — скорость ветра относительно СС
        hbarC_eVm: 1.973e-7,   // эВ·м
        eV4_Jm3: 20.85,        // Дж/м³ в 1 эВ⁴
        mPlankh: 6.626e-34
    };

    // Единичное направление движения Солнца (l=90°, b=0°) в эклиптике J2000
    const SUNMOTION_RAW = { x: 0.4941, y: -0.1110, z: 0.8623 };
    const _sn = Math.hypot(SUNMOTION_RAW.x, SUNMOTION_RAW.y, SUNMOTION_RAW.z);
    const SUNMOTION_3D = { x: SUNMOTION_RAW.x / _sn, y: SUNMOTION_RAW.y / _sn, z: SUNMOTION_RAW.z / _sn };
    // Ветер в системе Солнца = противоположное направление (в м/с)
    const WIND_3D = {
        x: -SUNMOTION_3D.x * C.vw,
        y: -SUNMOTION_3D.y * C.vw,
        z: -SUNMOTION_3D.z * C.vw
    };
    // Проекция ветра на плоскость эклиптики (м/с) и её модуль
    const WIND_2D = { x: WIND_3D.x, y: WIND_3D.y };
    const WIND_2D_KM_S = Math.hypot(WIND_2D.x, WIND_2D.y) / 1000;

    function norm(v) {
        const n = Math.hypot(v.x, v.y, v.z || 0);
        return n > 0 ? { x: v.x / n, y: v.y / n, z: (v.z || 0) / n } : { x: 0, y: 0, z: 0 };
    }

    // a₀ — стартовое ускорение вдоль ветра при v=0, м/с²
    function a0(ship) {
        // ship: { mass (кг), aGeom (м²), coh (C), cd (C_D, 1..2) }
        validate(ship);
        const cd = ship.cd == null ? 1 : ship.cd;
        const vw = ship.vw == null ? C.vw : ship.vw;
        return cd * C.rho * vw * vw * ship.coh * ship.aGeom / ship.mass;
    }

    function validate(ship) {
        if (!ship) throw new Error('ship is required');
        const need = ['mass', 'aGeom', 'coh'];
        for (let i = 0; i < need.length; i++) {
            if (!(ship[need[i]] > 0) && need[i] !== 'coh') throw new Error('ship.' + need[i] + ' must be > 0');
            if (need[i] === 'coh' && !(ship.coh > 0)) throw new Error('ship.coh must be > 0');
        }
        if (ship.cd != null && !(ship.cd >= 0)) throw new Error('ship.cd must be >= 0');
        if (ship.vw != null && !(ship.vw > 0)) throw new Error('ship.vw must be > 0');
        return true;
    }

    // Сила паруса при скорости v (м/с), коллинеарной ветру. Модуль вектора.
    // v > v_w → сила отрицательна (тормозит потоком).
    function forceScalar(ship, v) {
        const cd = ship.cd == null ? 1 : ship.cd;
        const vw = ship.vw == null ? C.vw : ship.vw;
        const u = vw - v;
        return cd * C.rho * u * Math.abs(u) * ship.coh * ship.aGeom;
    }

    // Векторное ускорение: F = C_D ρ |u| u A_eff, a = F/M
    function accelShip(ship, v) {
        validate(ship);
        const cd = ship.cd == null ? 1 : ship.cd;
        const vw = ship.vw == null ? C.vw : ship.vw;
        const wind = ship.wind || { x: -vw, y: 0, z: 0 };   // направление ветра
        // если wind задан как единичный вектор, масштабируем до vw
        const wn = Math.hypot(wind.x, wind.y, wind.z || 0);
        const w = wn > 0 ? { x: wind.x / wn * vw, y: wind.y / wn * vw, z: (wind.z || 0) / wn * vw } : { x: -vw, y: 0, z: 0 };
        const ux = w.x - (v.x || 0), uy = w.y - (v.y || 0), uz = (w.z || 0) - (v.z || 0);
        const um = Math.hypot(ux, uy, uz);
        const k = cd * C.rho * um * ship.coh * ship.aGeom / ship.mass;
        return { x: k * ux, y: k * uy, z: k * uz };
    }

    // a₀ в долях g₀
    function a0G(ship) { return a0(ship) / C.g0; }

    // Время до доли x = v/v_w (одномерно, старт с покоя вдоль ветра)
    // t = (v_w/a₀) · x/(1−x)
    function timeToFraction(ship, x) {
        if (!(x >= 0 && x < 1)) throw new Error('x must be in [0,1)');
        const vw = ship.vw == null ? C.vw : ship.vw;
        return (vw / a0(ship)) * (x / (1 - x));
    }

    // Путь до доли x: s = v_w t − (v_w²/a₀) ln(1/(1−x))
    function distanceToFraction(ship, x) {
        const vw = ship.vw == null ? C.vw : ship.vw;
        const t = timeToFraction(ship, x);
        return vw * t - (vw * vw / a0(ship)) * Math.log(1 / (1 - x));
    }

    // Скорость и путь по времени (старт с покоя вдоль ветра)
    function stateAtTime(ship, t) {
        const vw = ship.vw == null ? C.vw : ship.vw;
        const A = a0(ship);
        const denom = 1 + A * t / vw;
        return {
            v: vw * (1 - 1 / denom),
            s: vw * t - (vw * vw / A) * Math.log(denom),
            t: t
        };
    }

    // Время достижения расстояния s (обратная функция, бинарный поиск)
    function timeForDistance(ship, s) {
        const vw = ship.vw == null ? C.vw : ship.vw;
        const A = a0(ship);
        if (!(s > 0)) return 0;
        // верхняя оценка: не быстрее, чем s/v_w, и не дольше, чем при v→v_w
        let lo = 0, hi = s / vw + 1e12;
        for (let i = 0; i < 200; i++) {
            const mid = (lo + hi) / 2;
            const d = stateAtTime(ship, mid).s;
            if (d < s) lo = mid; else hi = mid;
        }
        return (lo + hi) / 2;
    }

    // Мощность потока на парус и полезная мощность разгона
    function powerInc(ship, v) {
        const cd = ship.cd == null ? 1 : ship.cd;
        const vw = ship.vw == null ? C.vw : ship.vw;
        const u = vw - v;
        return 0.5 * C.rho * Math.abs(u) * u * u * ship.coh * ship.aGeom;
    }
    function powerUse(ship, v) {
        return forceScalar(ship, v) * v;
    }
    // КПД = P_use / P_inc (для v>0)
    function efficiency(ship, v) {
        const vw = ship.vw == null ? C.vw : ship.vw;
        const x = v / vw;
        if (x <= 0) return 0;
        const cd = ship.cd == null ? 1 : ship.cd;
        return 2 * cd * x * Math.pow(1 - x, 2);
    }

    // Тепловая мощность при v=0 и при произвольном v
    function heat(ship, v) {
        return powerInc(ship, v) - powerUse(ship, v);
    }

    // Кинетическая энергия
    function kinetic(mass, v) { return 0.5 * mass * v * v; }

    // Когерентность: максимальная масса скаляра для радиуса R (м), эВ
    function scalarMassLimit(R) { return C.hbarC_eVm / R; }
    function coherenceTime(R) { return R / C.c; }
    // Частота осцилляции 2ν (Гц) для m_phi в эВ
    function oscillationHz2(mphi) {
        const nu = (mphi * 1.602176634e-19) / C.mPlankh;   // E/h
        return 2 * nu;
    }

    // Годовая модуляция: скорость потока v_rel = vw + vE cos(2πt/T)
    // Возвращает множитель к давлению (P ∝ v²): 1 + 2(vE/vw)cos
    function annualPressureFactor(tSec) {
        const vE = 29.8e3;               // скорость Земли, м/с
        const T = C.year;
        return 1 + 2 * (vE / C.vw) * Math.cos(2 * Math.PI * tSec / T);
    }

    // Сводка по кораблю: что этот парус даёт
    function summary(ship) {
        const A = a0(ship);
        const vw = ship.vw == null ? C.vw : ship.vw;
        const t90 = timeToFraction(ship, 0.9);
        return {
            a0: A,
            a0g: A / C.g0,
            terminal: vw,
            t90Sec: t90,
            t90Days: t90 / C.day,
            s90Au: distanceToFraction(ship, 0.9) / C.au,
            v03: vw / 3,
            pUseMax: powerUse(ship, vw / 3),
            pInc0: powerInc(ship, 0),
            effMax: efficiency(ship, vw / 3)
        };
    }

    return {
        C: C, SUNMOTION_3D: SUNMOTION_3D, WIND_3D: WIND_3D, WIND_2D: WIND_2D, WIND_2D_KM_S: WIND_2D_KM_S,
        norm: norm,
        a0: a0, a0G: a0G, forceScalar: forceScalar, accelShip: accelShip,
        timeToFraction: timeToFraction, distanceToFraction: distanceToFraction,
        stateAtTime: stateAtTime, timeForDistance: timeForDistance,
        powerInc: powerInc, powerUse: powerUse, efficiency: efficiency, heat: heat,
        kinetic: kinetic,
        scalarMassLimit: scalarMassLimit, coherenceTime: coherenceTime, oscillationHz2: oscillationHz2,
        annualPressureFactor: annualPressureFactor,
        summary: summary
    };
});
