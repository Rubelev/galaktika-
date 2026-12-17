# Временной граф и ветряные окна (17.12.2026)

`js/windgraph.js` — планировочный слой (движение в игре пока не меняет).

## Модель

- Ребро e: `A_e(t) = t + T_e(t)` — время Цермело-курса при старте в момент t (сезонный ветер `DG.windAt(t)`).
- Ждать можно: `best(t) = min_{s≥t} (s + T_e(s))` — оператор монотонен, годится для Дейкстры по времени (label-correcting, пока есть улучшения).
- `windows(t0, horizonDays, stepDays)` — перебор стартов вперёд (по умолчанию год, шаг 2 дн.) по всем рёбрам `TABLES.routes` в обе стороны.

## API

- `WindGraph.travelSec(from, to, tSec, art)` → `{ok, sec, wStar, km, z}`
- `WindGraph.bestDeparture(from, to, t0, art, horizonDays, stepDays)` → `{waitDays, tripDays, nowDays, gainDays}`
- `WindGraph.windows(t0, horizonDays, stepDays, art)` → массив окон
- `WindGraph.earliest(from, to, t0, opts)` → временной Дейкстра (waiting-closure)

## Живой прогон (17.12, `jet_scout`, шаг 15 дн.)

| ребро | ждать | в пути | сейчас |
|---|---:|---:|---:|
| earth→mars | 0 дн | 10,6 сут | 10,6 |
| mars→earth | 90 дн | 53,5 сут | ∞ |
| mars→jupiter | 0 | 9,2 | 9,2 |
| jupiter→mars | 45 дн | 55,8 | ∞ |
| jupiter→saturn | 360 дн | 812,6 | ∞ |
| saturn→jupiter | 0 | 37,6 | 37,6 |
| earth→jupiter | 0 | 17,3 | 17,3 |
| jupiter→earth | 75 дн | 76,4 | ∞ |

`earliest('earth','saturn', now, {horizonDays:365, stepDays:15})` → `null`: с таким шагом окно не находится;
нужен более мелкий шаг/адаптивный поиск окна (пока ограничение).

Смысл: окна реально есть — маршрут, закрытый сегодня, открывается через месяц-три; но «лучшее» окно на краю года может быть обманкой (огромное время). Надо брать не минимум arrival, а проверять выгоду по gainDays.

## Где видно

`?sailmap=1` — блок «Ветряные окна — лучший старт за год» (шаг 15 дн., кэш на минуту).
