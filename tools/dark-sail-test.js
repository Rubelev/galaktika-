// Тесты физики «тёмного паруса» — сверка с числами документа v1.0.
// Запуск: node dark-sail-test.js
const DS = require('./dark-sail.js');

let ok = 0, fail = 0;
function chk(name, cond, detail) {
    if (cond) { ok++; console.log('OK   ' + name + (detail ? ' — ' + detail : '')); }
    else { fail++; console.log('FAIL ' + name + (detail ? ' — ' + detail : '')); }
}
function near(a, b, rel) { return Math.abs(a - b) <= Math.abs(b) * rel; }

const vw = DS.C.vw;

// --- ветер ---
chk('ρ = 5.35e-22 кг/м³', near(DS.C.rho, 5.35e-22, 1e-9), DS.C.rho);
chk('P = ρv² = 2.83e-11 Па', near(DS.C.rho * vw * vw, 2.83e-11, 2e-2), DS.C.rho * vw * vw);
chk('поток ½ρv³ = 3.25e-6 Вт/м²', near(0.5 * DS.C.rho * vw ** 3, 3.25e-6, 2e-2), 0.5 * DS.C.rho * vw ** 3);
chk('ветер в эклиптике 116.4 км/с', near(DS.WIND_2D_KM_S, 116.4, 1e-2), DS.WIND_2D_KM_S.toFixed(1));
chk('ветер 3D = 230 км/с', near(Math.hypot(DS.WIND_3D.x, DS.WIND_3D.y, DS.WIND_3D.z), vw, 1e-9), Math.hypot(DS.WIND_3D.x, DS.WIND_3D.y, DS.WIND_3D.z).toFixed(0));

// --- корабль 100 т, 1g, C=1e12 ---
const Aeff = 100000 * DS.C.g0 / (DS.C.rho * vw * vw);      // 3.47e16 м²
const Ageom = Aeff / 1e12;
const ship = { mass: 100000, aGeom: Ageom, coh: 1e12, cd: 1 };
chk('A_eff(1g, 100 т) = 3.47e16 м²', near(Aeff, 3.47e16, 2e-2), Aeff.toExponential(2));
chk('A_geom при C=1e12 = 3.47e4 м²', near(Ageom, 3.47e4, 2e-2), Ageom.toFixed(0));
chk('сторона квадрата 186 м', near(Math.sqrt(Ageom), 186, 2e-2), Math.sqrt(Ageom).toFixed(0));
chk('a₀ = 1g', near(DS.a0(ship), 9.81, 2e-2), DS.a0(ship).toFixed(3));
chk('m_φ ≤ 1.06e-9 эВ при R=186 м', near(DS.scalarMassLimit(186), 1.06e-9, 2e-2), DS.scalarMassLimit(186).toExponential(2));
chk('τ_coh = R/c = 6.2e-7 с', near(DS.coherenceTime(186), 6.2e-7, 2e-2), DS.coherenceTime(186).toExponential(2));

// --- разгон ---
const t90 = DS.timeToFraction(ship, 0.9);
chk('t до 0.9·v_w = 2.44 сут', near(t90 / 86400, 2.44, 2e-2), (t90 / 86400).toFixed(2));
const t99 = DS.timeToFraction(ship, 0.99);
chk('t до 0.99·v_w = 26.9 сут', near(t99 / 86400, 26.9, 2e-2), (t99 / 86400).toFixed(1));
const s90 = DS.distanceToFraction(ship, 0.9);
chk('путь до 0.9·v_w = 0.241 а.е.', near(s90 / DS.C.au, 0.241, 3e-2), (s90 / DS.C.au).toFixed(3));
chk('s(t) совпадает с формулой', near(DS.stateAtTime(ship, t90).s, s90, 1e-9), DS.stateAtTime(ship, t90).s.toExponential(2));
chk('обратная функция: расстояние → время', near(DS.timeForDistance(ship, s90), t90, 1e-6), ((DS.timeForDistance(ship, s90) - t90)).toExponential(1));
chk('скорость не превышает v_w', DS.stateAtTime(ship, 1e12).v < vw, DS.stateAtTime(ship, 1e12).v.toFixed(1));
chk('скорость монотонно растёт', DS.stateAtTime(ship, 1000).v < DS.stateAtTime(ship, 100000).v, 'да');

// --- мощность, КПД, тепло ---
chk('КПД max = 8/27 при x=1/3', near(DS.efficiency(ship, vw / 3), 8 / 27, 1e-9), DS.efficiency(ship, vw / 3).toFixed(4));
chk('P_inc(v=0) = 113 ГВт', near(DS.powerInc(ship, 0), 1.13e11, 3e-2), (DS.powerInc(ship, 0) / 1e9).toFixed(1) + ' ГВт');
chk('P_use max = 33.4 ГВт', near(DS.powerUse(ship, vw / 3), 3.34e10, 3e-2), (DS.powerUse(ship, vw / 3) / 1e9).toFixed(1) + ' ГВт');
chk('тепло при v=0 = весь поток', near(DS.heat(ship, 0), DS.powerInc(ship, 0), 1e-9), 'ok');
chk('F(v=0) = 9.81e5 Н', near(DS.forceScalar(ship, 0), 9.81e5, 2e-2), DS.forceScalar(ship, 0).toExponential(2));
chk('F при v=v_w = 0', Math.abs(DS.forceScalar(ship, vw)) < 1e-6, DS.forceScalar(ship, vw));
chk('при v>v_w сила отрицательна', DS.forceScalar(ship, vw * 1.1) < 0, DS.forceScalar(ship, vw * 1.1).toExponential(2));

// --- энергия ---
chk('K(0.9·v_w) = 2.14e15 Дж', near(DS.kinetic(100000, 0.9 * vw), 2.14e15, 3e-2), DS.kinetic(100000, 0.9 * vw).toExponential(2));
chk('эквивалент массы 0.024 кг', near(DS.kinetic(100000, 0.9 * vw) / (DS.C.c ** 2), 0.0238, 3e-2), (DS.kinetic(100000, 0.9 * vw) / DS.C.c ** 2).toFixed(4));

// --- парус-детектор 1 км² ---
const det = { mass: 100000, aGeom: 1e6, coh: 1, cd: 1 };
chk('F(1 км², C=1) = 2.83e-5 Н', near(DS.forceScalar(det, 0), 2.83e-5, 2e-2), DS.forceScalar(det, 0).toExponential(2));
chk('a(1 км²) = 2.83e-10 м/с²', near(DS.a0(det), 2.83e-10, 2e-2), DS.a0(det).toExponential(2));
chk('Δv за год = 8.9 мм/с', near(DS.a0(det) * DS.C.year, 8.9e-3, 3e-2), (DS.a0(det) * DS.C.year * 1000).toFixed(1) + ' мм/с');

// --- осцилляция и модуляция ---
chk('2ν = 5.1e5 Гц при m_φ=1.06e-9 эВ', near(DS.oscillationHz2(1.06e-9), 5.1e5, 3e-2), DS.oscillationHz2(1.06e-9).toExponential(2));
chk('годовая модуляция давления ±26 %', near(DS.annualPressureFactor(0), 1.26, 2e-2), DS.annualPressureFactor(0).toFixed(3));

// --- защита от дурака и границы ---
let threw = false;
try { DS.a0({ mass: 0, aGeom: 1, coh: 1 }); } catch (e) { threw = true; }
chk('нулевая масса → ошибка', threw);
threw = false;
try { DS.timeToFraction(ship, 1); } catch (e) { threw = true; }
chk('x=1 (бесконечность) → ошибка', threw);
chk('timeForDistance(0) = 0', DS.timeForDistance(ship, 0) === 0);
const vec = DS.accelShip(ship, { x: 0, y: 0, z: 0 });
chk('вектор ускорения смотрит вдоль ветра', vec.x * DS.WIND_3D.x + vec.y * DS.WIND_3D.y + vec.z * DS.WIND_3D.z > 0, 'да');

console.log('\n=== ИТОГ ==='); console.log('проверок: ' + (ok + fail) + ' | успешно: ' + ok + ' | провалов: ' + fail);
process.exit(fail ? 1 : 0);
