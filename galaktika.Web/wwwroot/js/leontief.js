// ============================================================================
//  LEONTIEF.JS — модель «затраты–выпуск» (Леонтьев) и линейное программирование.
//
//  A — матрица прямых затрат: A[i][j] = сколько ресурса i нужно на единицу j.
//  x = (I − A)^−1 · d   — валовой выпуск под конечный спрос d.
//  solveLP(c, A, b)      — max c·x при A·x ≤ b, x ≥ 0 (табликс-симплекс).
//  Теневые цены: двойственные оценки из последней строки таблицы.
//
//  Слой анализа экономики (в игровые расчёты пока не включён).
// ============================================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.Leontief = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // Матрица (I − A)
    function leontiefMatrix(A) {
        var n = A.length;
        var M = [];
        for (var i = 0; i < n; i++) { M.push([]); for (var j = 0; j < n; j++) M[i].push((i === j ? 1 : 0) - A[i][j]); }
        return M;
    }

    // Обращение матрицы методом Гаусса–Жордана.
    function inverse(M) {
        var n = M.length;
        var a = M.map(function (row, i) { var r = row.slice(); for (var j = 0; j < n; j++) r.push(i === j ? 1 : 0); return r; });
        for (var col = 0; col < n; col++) {
            var piv = col;
            for (var r = col + 1; r < n; r++) if (Math.abs(a[r][col]) > Math.abs(a[piv][col])) piv = r;
            if (Math.abs(a[piv][col]) < 1e-14) return null;
            var t = a[col]; a[col] = a[piv]; a[piv] = t;
            var p = a[col][col];
            for (var j = 0; j < 2 * n; j++) a[col][j] /= p;
            for (var r2 = 0; r2 < n; r2++) {
                if (r2 === col) continue;
                var f = a[r2][col];
                if (f === 0) continue;
                for (var j2 = 0; j2 < 2 * n; j2++) a[r2][j2] -= f * a[col][j2];
            }
        }
        return a.map(function (row) { return row.slice(n); });
    }

    function leontief(A, d) {
        var inv = inverse(leontiefMatrix(A));
        if (!inv) return null;
        var x = inv.map(function (row) { var s = 0; for (var j = 0; j < d.length; j++) s += row[j] * d[j]; return s; });
        return x;
    }

    // Симплекс: максимизация c·x при A·x ≤ b, x ≥ 0. (b ≥ 0)
    function solveLP(c, A, b) {
        var m = A.length, n = c.length;
        var cols = n + m + 1;
        var T = [];
        for (var i = 0; i < m; i++) {
            var row = [];
            for (var j = 0; j < n; j++) row.push(A[i][j]);
            for (var k = 0; k < m; k++) row.push(k === i ? 1 : 0);
            row.push(b[i]);
            T.push(row);
        }
        var obj = [];
        for (var j2 = 0; j2 < n; j2++) obj.push(-c[j2]);
        for (var k2 = 0; k2 < m; k2++) obj.push(0);
        obj.push(0);
        T.push(obj);

        var basis = [];
        for (var k3 = 0; k3 < m; k3++) basis.push(n + k3);

        for (var iter = 0; iter < 1000; iter++) {
            var enter = -1, minv = -1e-10;
            for (var j3 = 0; j3 < cols - 1; j3++) if (T[m][j3] < minv) { minv = T[m][j3]; enter = j3; }
            if (enter < 0) break;
            var leave = -1, bestRatio = Infinity;
            for (var r = 0; r < m; r++) {
                if (T[r][enter] > 1e-12) {
                    var ratio = T[r][cols - 1] / T[r][enter];
                    if (ratio < bestRatio - 1e-12) { bestRatio = ratio; leave = r; }
                }
            }
            if (leave < 0) return { status: 'unbounded', x: null, value: Infinity };
            var p = T[leave][enter];
            for (var j4 = 0; j4 < cols; j4++) T[leave][j4] /= p;
            for (var r2 = 0; r2 <= m; r2++) {
                if (r2 === leave) continue;
                var f = T[r2][enter];
                if (Math.abs(f) < 1e-15) continue;
                for (var j5 = 0; j5 < cols; j5++) T[r2][j5] -= f * T[leave][j5];
            }
            basis[leave] = enter;
        }
        var x = new Array(n).fill(0);
        for (var r3 = 0; r3 < m; r3++) if (basis[r3] < n) x[basis[r3]] = T[r3][cols - 1];
        // теневые цены: коэффициенты при slack-переменных в оптимальной строке
        var duals = [];
        for (var kd = 0; kd < m; kd++) duals.push(T[m][n + kd]);
        return { status: 'optimal', x: x, value: T[m][cols - 1], duals: duals };
    }

    return { leontiefMatrix: leontiefMatrix, inverse: inverse, leontief: leontief, solveLP: solveLP };
});
