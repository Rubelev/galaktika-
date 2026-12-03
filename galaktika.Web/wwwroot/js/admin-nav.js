// ============================================================================
//  ADMIN-NAV.JS — меню администратора: переходы по всем локациям и по
//  ключевым мирам (не по всем планетам).
//
//  Видно ТОЛЬКО админу: перед показом спрашиваем api.php?action=me и сверяем
//  Role === 'admin'. Обычный игрок не получает ни кнопки, ни блока — скрипт
//  просто выходит.
//
//  Как устроено:
//    • перехватываем window.openAdminModal (панель уже есть в solar.js);
//    • при открытии вставляем блок #admin-nav в .admin-modal-content;
//    • локации вызываем через существующие window.open* (без перезагрузки),
//      зрелища открываем ссылками (?vegas=1, ?worldtour=1, ?world=war ...);
//    • миры — через window.openWorldFromAdmin(id).
//
//  Для проверки из консоли: window.AdminNav.render(true) — принудительный
//  показ блока без проверки роли (нужно только для скриншотов).
// ============================================================================
(function (global) {
    'use strict';

    const TOKEN_KEY = 'galaktika_token';
    const CACHE_KEY = 'galaktika_admin_role';

    // Локации: [подпись, имя window-функции или url]
    const LOCATIONS = [
        { t: '🌌 Солнечная система', fn: 'solarReset' },
        { t: '🗺 Карта', fn: 'openMap' },
        { t: '🌍 Глобус', fn: 'openGlobe' },
        { t: '🏔 Поверхность', fn: 'openSurface' },
        { t: '🏗 Строительство', fn: 'openBuildings' },
        { t: '💱 Рынок', fn: 'openMarket' },
        { t: '🚀 Флот', fn: 'openFleet' },
        { t: '🛠 Ангар', fn: 'openHangar' },
        { t: '🔬 Наука', fn: 'openScience' },
        { t: '🏛 Гильдия', fn: 'openGuild' },
        { t: '📜 Квесты', fn: 'openQuests' },
        { t: '📚 Энциклопедия', fn: 'openEncyclopedia' },
        { t: '📖 Справочник', fn: 'openCodex' },
        { t: '📦 Ресурсы', fn: 'openResourcesPanel' },
        { t: '💬 Чат', fn: 'openChat' },
        { t: '🧩 Системы', fn: 'openSystems' }
    ];

    // Зрелища: ссылки с параметрами (открываются в новой вкладке)
    const SHOWS = [
        { t: '🎰 Кеп-Вегас', url: '?vegas=1' },
        { t: '🎬 Экскурсия по миру', url: '?worldtour=1' },
        { t: '🚉 Тур по станции', url: '?tour=1' },
        { t: '⚔ Арены Вармира', url: '?world=war' },
        { t: '🏁 Гонки Тарсиса', url: '?world=race' }
    ];

    // Миры: только ключевые, «не все планеты»
    const WORLDS = [
        { t: '🌍 Земля', id: 'earth' },
        { t: '🔴 Марс', id: 'mars' },
        { t: '⛏ Церера', id: 'ceres' },
        { t: '🟠 Титан', id: 'titan' },
        { t: '🧊 Европа', id: 'europa' },
        { t: '🌋 Ио', id: 'io' }
    ];

    const BOT_APIS = [
        { t: '🧠 Инженер', action: 'engineer_status' },
        { t: '👥 Мобы', action: 'mob_status' },
        { t: '📓 Журнал ботов', action: 'bot_log&limit=20' }
    ];

    function token() {
        try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
    }

    function api(action) {
        const t = token();
        return fetch('api.php?action=' + action, {
            headers: t ? { 'X-Auth-Token': t } : {}
        }).then(function (r) { return r.json(); });
    }

    // Роль: из sessionStorage (10 минут) или запросом к серверу
    function isAdmin() {
        try {
            const c = sessionStorage.getItem(CACHE_KEY);
            if (c) {
                const o = JSON.parse(c);
                if (o && o.ts && (Date.now() - o.ts < 600000)) return Promise.resolve(!!o.admin);
            }
        } catch (e) { }
        if (!token()) return Promise.resolve(false);
        return api('me').then(function (j) {
            const admin = !!(j && j.role === 'admin');
            try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ admin: admin, ts: Date.now() })); } catch (e) { }
            return admin;
        }).catch(function () { return false; });
    }

    function btn(label, onClick, tone) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.style.cssText = 'padding:6px 9px;border-radius:8px;cursor:pointer;font:12px/1.3 system-ui,sans-serif;' +
            'background:rgba(10,20,34,.9);color:#dce9ff;border:1px solid ' + (tone || 'rgba(120,170,255,.35)');
        b.onclick = onClick;
        return b;
    }

    function section(title, items, mkButton) {
        const box = document.createElement('div');
        box.style.cssText = 'margin:10px 0 14px';
        const h = document.createElement('div');
        h.textContent = title;
        h.style.cssText = 'font:600 11px/1 system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;' +
            'color:#8ab4f8;margin-bottom:6px';
        box.appendChild(h);
        const grid = document.createElement('div');
        grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px';
        items.forEach(function (it) { grid.appendChild(mkButton(it)); });
        box.appendChild(grid);
        return box;
    }

    function callLocation(fn) {
        if (typeof window[fn] === 'function') {
            try { window[fn](); return; } catch (e) { console.warn('admin-nav:', fn, e); }
        }
        // если функции нет — хотя бы не оставить пустой экран
        if (fn === 'solarReset' && typeof window.closeAdminModal === 'function') window.closeAdminModal();
        console.warn('admin-nav: нет функции', fn);
    }

    function showData(action, title) {
        const out = document.getElementById('admin-nav-out');
        if (!out) return;
        out.textContent = 'Загрузка…';
        api(action).then(function (j) {
            let txt;
            try { txt = JSON.stringify(j, null, 1); } catch (e) { txt = String(j); }
            if (txt.length > 4000) txt = txt.slice(0, 4000) + '\n… (обрезано)';
            out.textContent = '=== ' + title + ' ===\n' + txt;
        }).catch(function (e) { out.textContent = 'Ошибка: ' + e.message; });
    }

    function build(force) {
        const content = document.querySelector('#admin-modal .admin-modal-content');
        if (!content) return false;
        if (document.getElementById('admin-nav') && !force) return true;

        const old = document.getElementById('admin-nav');
        if (old) old.remove();

        const wrap = document.createElement('div');
        wrap.id = 'admin-nav';
        wrap.style.cssText = 'margin:4px 0 12px;padding:12px;border-radius:12px;' +
            'background:rgba(8,16,28,.75);border:1px solid rgba(120,170,255,.25)';

        const head = document.createElement('div');
        head.textContent = '🧭 НАВИГАЦИЯ АДМИНА';
        head.style.cssText = 'font:700 13px/1 system-ui,sans-serif;color:#e6cf95;margin-bottom:8px';
        wrap.appendChild(head);

        wrap.appendChild(section('Локации', LOCATIONS, function (it) {
            return btn(it.t, function () {
                if (typeof window.closeAdminModal === 'function') window.closeAdminModal();
                setTimeout(function () { callLocation(it.fn); }, 80);
            });
        }));

        wrap.appendChild(section('Зрелища и казино', SHOWS, function (it) {
            return btn(it.t, function () { window.open(it.url, '_blank'); }, 'rgba(230,207,149,.45)');
        }));

        wrap.appendChild(section('Миры (ключевые)', WORLDS, function (it) {
            return btn(it.t, function () {
                if (typeof window.openWorldFromAdmin === 'function') {
                    window.openWorldFromAdmin(it.id);
                } else {
                    window.open('?pv=' + it.id, '_blank');
                }
            }, 'rgba(140,230,180,.4)');
        }));

        wrap.appendChild(section('Данные ботов', BOT_APIS, function (it) {
            return btn(it.t, function () { showData(it.action, it.t); }, 'rgba(255,180,120,.4)');
        }));

        const out = document.createElement('pre');
        out.id = 'admin-nav-out';
        out.style.cssText = 'margin:0;max-height:180px;overflow:auto;font:11px/1.4 ui-monospace,monospace;' +
            'color:#b9cbe6;white-space:pre-wrap;word-break:break-word';
        wrap.appendChild(out);

        const h2 = content.querySelector('h2');
        if (h2 && h2.nextSibling) content.insertBefore(wrap, h2.nextSibling);
        else content.appendChild(wrap);
        return true;
    }

    // Перехват открытия админки: добавляем навигацию только админу
    function hook() {
        if (typeof window.openAdminModal !== 'function' || window.openAdminModal.__navHooked) return;
        const orig = window.openAdminModal;
        const wrapped = function () {
            const r = orig.apply(this, arguments);
            isAdmin().then(function (ok) { if (ok) setTimeout(function () { build(false); }, 30); });
            return r;
        };
        wrapped.__navHooked = true;
        window.openAdminModal = wrapped;
    }

    function init() {
        // солнец.js грузится асинхронно — ждём появления функции
        let tries = 0;
        const t = setInterval(function () {
            hook();
            if (window.openAdminModal || ++tries > 60) clearInterval(t);
        }, 250);
        isAdmin().then(function (ok) {
            if (!ok) return;
            if (typeof window.openAdminModal === 'function') setTimeout(function () { window.openAdminModal(); }, 600);
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    global.AdminNav = {
        render: function (force) { return build(!!force); },
        isAdmin: isAdmin,
        locations: LOCATIONS.map(function (x) { return x.t; })
    };
})(typeof window !== 'undefined' ? window : globalThis);
