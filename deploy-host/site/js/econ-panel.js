// ============================================================================
//  ECON-PANEL.JS — кнопка «Экономика LP» в левом меню: показывает план
//  заводов из EconAnalysis.factoryLP(credits, steel) + теневые цены.
// ============================================================================
(function () {
    'use strict';

    function fmt(n) { return Math.round(n).toLocaleString('ru-RU'); }

    function open() {
        var u = (window.getCurrentUser && window.getCurrentUser()) || null;
        if (!u) { if (window.notify) notify('Нужен вход'); return; }
        var old = document.getElementById('econ-lp-modal'); if (old) old.remove();
        var credits = u.credits || 0, steel = (u.resources && u.resources.steel) || 0;
        var res = (window.EconAnalysis && EconAnalysis.factoryLP) ? EconAnalysis.factoryLP(credits, steel) : null;
        var box = document.createElement('div');
        box.id = 'econ-lp-modal';
        box.style.cssText = 'position:fixed;inset:0;z-index:100080;display:flex;align-items:center;justify-content:center;background:rgba(2,6,14,.72)';
        var html = '<div style="background:#0b1526;border:1px solid #2b4a6b;border-radius:12px;padding:16px;color:#dce9ff;min-width:360px;max-width:600px;font:13px/1.5 ui-monospace,monospace">' +
            '<div style="display:flex;justify-content:space-between"><b>📊 Экономика LP · заводы</b><button id="econ-lp-close" style="border:none;background:#22334a;color:#dce9ff;border-radius:6px;cursor:pointer">✕</button></div>' +
            '<div>кредиты: ' + fmt(credits) + ' · сталь: ' + fmt(steel) + '</div>';
        if (!res) {
            html += '<div style="color:#ff8a8a">Недостаточно данных (нужен EconAnalysis/Leontief).</div>';
        } else if (res.status !== 'optimal') {
            html += '<div style="color:#ff8a8a">LP: ' + res.status + '</div>';
        } else {
            html += '<table style="width:100%;border-collapse:collapse;margin-top:8px"><tr style="color:#8fd6ff"><th align="left">завод</th><th>уровень</th><th>выпуск/с</th></tr>';
            res.plan.forEach(function (p) {
                html += '<tr><td>' + p.name + '</td><td align="center">' + p.level.toFixed(2) + '</td><td align="center">' + p.outPerSec.toFixed(3) + '</td></tr>';
            });
            html += '</table>' +
                '<div style="margin-top:6px">итого выпуск/с: <b>' + res.value.toFixed(3) + '</b></div>' +
                '<div>теневые цены: бюджет ' + (res.duals ? res.duals[0].toExponential(2) : '—') +
                ', сталь ' + (res.duals ? res.duals[1].toExponential(2) : '—') + '</div>';
        }
        html += '<div style="margin-top:8px;color:#82a0c0">Цель — суммарный выпуск/сек (условные единицы); не прибыль.</div></div>';
        box.innerHTML = html;
        document.body.appendChild(box);
        box.addEventListener('click', function (e) { if (e.target === box) box.remove(); });
        document.getElementById('econ-lp-close').onclick = function () { box.remove(); };
    }

    function init() {
        var box = document.getElementById('left-menu-items');
        if (!box) return;
        if (document.getElementById('econ-lp-btn')) return;
        var b = document.createElement('button');
        b.id = 'econ-lp-btn';
        b.className = 'menu-btn';
        b.textContent = '📊 Экономика LP';
        b.title = 'План заводов: симплекс по кредитам и стали';
        b.addEventListener('click', open);
        box.appendChild(b);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 500); });
    else setTimeout(init, 500);
})();
