# Ядро движения «Тёмный парус» + лог (17.12.2026, вечер)

## Ядро — всё в `js/dark-sail-game.js`

| Что | Как |
|---|---|
| Ветер | `WIND=(−113.6;+25.5)`, `WIND_MAG=116.43` км/с; `seasonFactor(t)` ±51 % (2D), `windAt(t)` |
| Корпуса | `HULLS` 9 шт.: масса, доля C, парус 347·M м², двигатель, тяга |
| Манёвр | `aMan = тяга/масса`, кН/т = м/с²; `maneuver(art)` |
| Разгон | `a0 = C_D ρ |W| · |w_eff| · C·A_geom / M`, `v(t)`, `s(t)` |
| Торможение | `b = aMan`, `S = s_acc(v_b) + v_b²/(2b)` → `v_b` бисекцией 200 шагов; `t = t_acc + v_b/b` |
| Профиль | `profile()` → `{total,tAcc,tBrake,vPeak,a,vw,S,sAcc,sBrake,brake}` (кэш Map) |
| Траектория | `shareAt(t)` = s(t)/S: разгон парусом, затем торможение b (не smoothstep) |
| Лавировка | `leg(...,{keel})`: keel=true → |w| (вторая опора); keel=false → только по ветру |
| Тепло | `heatAt(ship, wEff, v)` = P_inc − P_use |

### Числа с торможением (полный ветер 116.43, класс light 45 т, b=10 м/с²)

| Дистанция | Время | Разгон | Торможение | vPeak |
|---|---:|---:|---:|---:|
| 0.5 а.е. | 10.39 сут | 246.6 ч | 2.9 ч | 103.0 км/с |
| 10 а.е. (w=113.6) | 158.89 сут | 3810.2 ч | 3.1 ч | 112.7 км/с |
| 1 а.е. heavy | 19.33 сут | 461.5 ч | 2.3 ч | 106.5 км/с |

Без торможения `fighter, 0.5 а.е., w=113.6` = **792508 с** — совпадает с матрицей «Ветры Галактики».
С торможением время растёт: 0.5 а.е. light 9.17 → 10.39 сут (w=116.43), то есть матрицу v1 надо пересчитать с `brake:true`.

## Траектории (визуал)

`smoothstep k²(3−2k)` заменён на физическую долю `shareAt(t)`:
`motion.js` shipPose / travelPose / curvePose, `motion-core.js` MOVE_TO, плюс торможение в `flightProfile`/`kinSec`/`legDurationSec`.
Исправлен старый баг `travelPose`: `vKmS: v` (v не определена) → `shipSpeed(art)`.

## Лог — `js/sail-log.js` (?sailtest=1)

- `SailLog.selftest()` — 17 проверок: константы, сезон, торможение, RK4-сверка (4000 шагов), контрольная точка матрицы, лавировка/киль.
- `SailLog.record()` → localStorage `galaktika_sail_log_v1` (до 2000 записей).
- `SailLog.push()` → POST `api.php?action=sail_log` → `galaktika-data/sail-log.json` (до 5000 записей). GET — count + last 20.
- `?sailtest=1` — показывает оверлей с итогом; `SailLog.show()`.

**Проверено (Edge headless, 17.12):** selftest **17/17**, push `{ok:true,count:34}`, 0 ошибок консоли.

## Визуальная карта — `?sailmap=1` (`js/sailmap.js`)

Отдельный canvas поверх страницы (без входа): орбиты всех тел (a,e), маршруты `Motion.TABLES.routes`, 4 борта по `routePose`, стрелка ветра 116.43 км/с / θ=167.35°, подпись фазы и цикла.
Скриншот: `sailmap-1.png`.


## Дополнение 2 (17.12, вечер)

- **Расписание маршрутов**: `initRouteSpans` берёт направление на момент загрузки (`Date.now()`), а не эпоху J2000. Новые span: earth-mars **14.8**, mars-jupiter **12.7**, jupiter-saturn **55.7**, earth-jupiter **25.3** сут (было 33.4 / 672.2 / 27.6 / 30.2).
- **Сезон в ядре**: `profile(dist, ship, wEff, {seasonTime})` умножает wEff на `seasonFactor(seasonTime)`; `leg` больше не применяет сезон дважды (сначала windAlong без t). Проверка: 1 а.е. light static=18.94 сут, seasonTime=0 → 13.37 сут (ratio 0.706 = 1/1.512). В игре по умолчанию выключен.
- **Карточка корабля**: добавлены «торможение 3.0 ч» и «тепло при v=0 2.6 ГВт» (jet_scout).
- Живой Edge: selftest 17/17, spans новые, errors 0.


## Дополнение 3 — сезон ВКЛЮЧЁН (17.12, вечер)

- Сезонный множитель применён: `motion.js` (flightProfile, kinSec, shipPose/travelPose/curvePose), `motion-core.js` (legDurationSec, MOVE_TO pose), `fleets.js` (flightSeconds), `motion_core.php` (motion_sail_time, motion_sail_season_factor(time())). Дата — реальная (Date.now()/1000 = time()), клиент и сервер сходятся.
- Живой Edge 17.12: factor 1.491; new spans: earth-mars 10.7, mars-jupiter 9.2, jupiter-saturn 38.9, earth-jupiter 18.1 сут; w_eff ~170.6–173.5 км/с; карточка: ветер 173.6, ускорение 1.50, торможение 4.3 ч, тепло 8.7 ГВт, Земля→Марс 10.5 сут.
- PHP: 1 а.е. light 13.524 сут, fighter 11.947 сут (factor 1.4913), lint OK.
- Матрица «Ветры Галактики» — базовая (без сезона, brake:false); для сезонной версии нужен пересчёт с brake:true и seasonTime.


## Темп игры 3600 (зафиксировано 17.12)

Решение: **1 секунда реального = 1 час игрового (3600×)** — базовый темп для всех игроков.
- `DEFAULT_TIME_SCALE = 3600`; `MAX_TIME_SCALE = 21600` (игроку 1ч/6ч), админу/`?test=1` — 1д/1г.
- Кнопки: ⏸ пауза / 1ч / 6ч (1д,1г — test-only); панель времени теперь видна всем игрокам.
- `gnow()` = simulatedTime: сроки рейсов, строек, найма идут по игровому времени (Date.now заменён в этих местах).
- dt-тики ускорены: `tickFactories(gdt)`, `tickPrices(gdt)`, `tickCombat(gdt)`, `tickPirateEconomy(gdt)`; tickNpcs cap 21600.
- Проверено в Edge (админ-профиль): timeScale 3600, buttons ⏸ 1ч 6ч 1д 1г, setTimeMode('sixh')=21600, pause=0, hour=3600, ошибок 0.
- НЕ сделано: серверные cron-тики (civ-tick/world-tick каждые 10 мин реального) и часть таймеров вне перечисленных (dockedUntil, tug, WRECKS) остались реальными.


### Уточнение 17.12: у планет и квестов свой ход времени

Планетарные действия (стройка, фабрики, наём, цены) и квесты НЕ ускоряются глобальным темпом — у них свой локальный ход времени.
Возвращено: tickFactories(dt), tickPrices(dt), tickCombat(dt), tickPirateEconomy(dt) — без ×timeScale; buildQueue/hiring/UI-очередь снова на Date.now().
Оставлено ускоренным только космическое движение: simulatedTime (+3600×), Motion.setScale, рейсы (trips: endsAt на gnow()), tickNpcs (cap 21600).
