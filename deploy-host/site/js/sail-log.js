// ============================================================================
//  SAIL-LOG.JS — журнал математики «Тёмного паруса» и самопроверка.
//
//  Зачем: чтобы видеть, где математика расходится с моделью. Пишет срез
//  расчётов в localStorage и умеет отправить его на сервер (action=sail_log,
//  файл sail-log.json). Проверка: аналитическое t из DarkSailGame против
//  независимого численного интегрирования (RK4) и контрольной точки матрицы.
//
//  Открыть отчёт в игре: ?sailtest=1 (или SailLog.show() в консоли).
// ============================================================================
(function (global) {
    'use strict';

    const KEY = 'galaktika_sail_log_v1';
    const MAX = 2000;
    let entries = [];
    try { entries = JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) { entries = []; }

    function save() {
        try { localStorage.setItem(KEY, JSON.stringify(entries.slice(-MAX))); } catch (e) { }
    }

    function record(e) {
        entries.push(Object.assign({ ts: Date.now() }, e));
        if (entries.length > MAX) entries = entries.slice(-MAX);
        save();
        return entries.length;
    }

    // Численное интегрирование (RK4) — независимая проверка аналитики.
    // Разгон: dv/dt = a0(1 − v/vw)²; торможение: −b (манёвровый двигатель).
    function verifyNumeric(distKm, ship, wEff, opts) {
        const G = global.DarkSailGame;
        if (!G) return null;
        const p = G.profile(distKm, ship, wEff, opts);
        if (!p.ok || !isFinite(p.total)) return null;
        const a0 = p.a, vw = p.vw, S = p.S, b = p.brake || 0;
        const steps = 4000, dt = p.total / steps;
        let s = 0, v = 0, braking = false;
        const acc = function (v) { return a0 * Math.pow(1 - v / vw, 2) - (braking ? b : 0); };
        for (let i = 0; i < steps; i++) {
            if (b > 0 && !braking) {
                const rem = S - s;
                if (v > 0 && rem <= (v * v) / (2 * b)) braking = true;
            }
            const k1v = acc(v), k1s = v;
            const k2v = acc(v + 0.5 * dt * k1v), k2s = v + 0.5 * dt * k1v;
            const k3v = acc(v + 0.5 * dt * k2v), k3s = v + 0.5 * dt * k2v;
            const k4v = acc(v + dt * k3v), k4s = v + dt * k3v;
            s += dt / 6 * (k1s + 2 * k2s + 2 * k3s + k4s);
            v += dt / 6 * (k1v + 2 * k2v + 2 * k3v + k4v);
        }
        return { total: p.total, s: s, relErr: (s - S) / S, vEnd: v, brake: braking };
    }

    function selftest() {
        const G = global.DarkSailGame;
        const out = [];
        const add = function (name, ok, detail) {
            out.push({ name: name, ok: !!ok, detail: detail === undefined ? '' : String(detail) });
        };
        if (!G) { add('DarkSailGame', false, 'не загружен'); return out; }
        const AU = 149597870.7;
        add('WIND_MAG = 116.43 км/с', Math.abs(G.WIND_MAG - 116.43) < 0.05, G.WIND_MAG.toFixed(3));
        add('сезон: factor(0) = 1.512 (2D, ±51 %)', Math.abs(G.seasonFactor(0) - (1 + 2 * 29.8 / G.WIND_MAG)) < 1e-9, G.seasonFactor(0).toFixed(4));
        const shLight = G.ship('light', {});
        add('манёвровый двигатель есть', shLight.aMan > 0, 'aMan ' + shLight.aMan.toFixed(2) + ' м/с²');
        const cases = [
            ['light', 0.5 * AU, G.WIND_MAG],
            ['light', 10 * AU, 113.6],
            ['fighter', 0.5 * AU, 60],
            ['hauler', 30 * AU, G.WIND_MAG],
            ['heavy', 1 * AU, G.WIND_MAG]
        ];
        cases.forEach(function (c) {
            const ship = G.ship(c[0], {});
            const p = G.profile(c[1] / 1000, ship, c[2]);
            const nm = verifyNumeric(c[1] / 1000, ship, c[2]);
            const label = c[0] + ' ' + (c[1] / AU).toFixed(1) + ' а.е. w=' + c[2].toFixed(0);
            add('профиль ' + label, p.ok && isFinite(p.total), 't=' + (p.total / 86400).toFixed(2) + ' сут, торм=' + (p.tBrake ? (p.tBrake / 3600).toFixed(1) + ' ч' : 'нет'));
            add('RK4 ' + label, nm && Math.abs(nm.relErr) < 0.01, nm ? 'δs=' + (nm.relErr * 100).toFixed(4) + '%' : '—');
        });

        // Контрольная точка матрицы «Ветры Галактики»: разгон без торможения,
        // fighter, C=1e12 (share 1.00, tech 0, engine 0), 0.5 а.е., ветер 113.6.
        const shF = G.ship('fighter', { engineLevel: 0, techLevel: 0 });
        const tM = G.timeForDistance(7.48e7, shF, 113.6, { brake: false });
        add('матрица: fighter 0.5 а.е. без торможения = 792508 с', Math.abs(tM - 792508) / 792508 < 1e-4, Math.round(tM) + ' с');
        const pB = G.profile(7.48e7, shF, 113.6);
        add('с торможением время больше', pB.tBrake > 0 && pB.total > tM, (pB.total / 86400).toFixed(2) + ' сут');

        // Лавировка и киль
        const l1 = G.leg(1e8, 'fighter', 1, 0, { keel: true });
        const l2 = G.leg(1e8, 'fighter', 1, 0, { keel: false });
        add('лавировка с килём: ok', l1.ok === true, 'tack=' + l1.tack);
        add('без киля против ветра: заблокировано', l2.ok === false, 'ok=' + l2.ok);

        entries = [];
        out.forEach(function (c) { record({ type: 'selftest', name: c.name, ok: c.ok, detail: c.detail }); });
        return out;
    }

    function push() {
        const body = {
            entries: entries.slice(-500),
            source: (global.location && global.location.href) || '',
            build: (global.document && global.document.querySelector &&
                    (global.document.querySelector('meta[name="app-build"]') || {}).content) || '',
            total: entries.length
        };
        return fetch('api.php?action=sail_log', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        }).then(function (r) { return r.json(); });
    }

    function show() {
        const G = global.DarkSailGame;
        if (!G) return alert('DarkSailGame не загружен');
        const res = selftest();
        const ok = res.filter(function (c) { return c.ok; }).length;
        const box = document.createElement('div');
        box.id = 'sail-log-box';
        box.style.cssText = 'position:fixed;left:20px;top:20px;z-index:100060;max-width:560px;max-height:80vh;overflow:auto;' +
            'padding:14px;border-radius:12px;background:rgba(8,14,24,.95);border:1px solid #3a5a8a;color:#dce9ff;' +
            'font:12px/1.5 ui-monospace,monospace';
        box.innerHTML = '<div style="font-weight:700;color:#ffcf6a;margin-bottom:8px">ЛОГ МАТЕМАТИКИ ПАРУСА · ' +
            ok + '/' + res.length + ' OK</div>' +
            res.map(function (c) {
                return '<div>' + (c.ok ? '✔' : '✖') + ' ' + c.name + (c.detail ? ' — ' + c.detail : '') + '</div>';
            }).join('');
        const btn = document.createElement('button');
        btn.textContent = 'Закрыть';
        btn.style.cssText = 'margin-top:10px;padding:6px 12px;border-radius:8px;border:1px solid #6a8ab0;background:#1a2a42;color:#dce9ff;cursor:pointer';
        btn.onclick = function () { box.remove(); };
        box.appendChild(btn);
        document.body.appendChild(box);
        push().then(function (r) {
            if (r && r.ok) console.log('sail_log: отправлено, записей на сервере', r.count);
        }).catch(function () { });
        return res;
    }

    if (/(^|[?&])sailtest=1([&]|$)/.test(global.location ? global.location.search : '')) {
        const run = function () { setTimeout(function () { if (global.DarkSailGame) show(); }, 1500); };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
    }

    global.SailLog = { record: record, selftest: selftest, verifyNumeric: verifyNumeric, push: push, show: show, entries: function () { return entries.slice(); } };
})(typeof window !== 'undefined' ? window : globalThis);
