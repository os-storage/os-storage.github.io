/* RBench static site — bilingual (EN/ZH) renderer for results and the case explorer. */
(function () {
  'use strict';

  var D = window.RBENCH_DATA;
  var I18N = window.RBENCH_I18N || { en: {}, zh: {} };
  if (!D) { return; }

  var SYSTEMS = D.systems;
  var SYS_BY_ID = {};
  SYSTEMS.forEach(function (s) { SYS_BY_ID[s.id] = s; });

  var STATUS_LABEL = {
    PASS: 'PASS',
    FAIL_ROLLBACK: 'FAIL_ROLLBACK',
    FAIL_OP: 'FAIL_OP',
    INVALID_HARNESS: 'INVALID'
  };
  var STATUS_CLASS = {
    PASS: 'st-pass',
    FAIL_ROLLBACK: 'st-rollback',
    FAIL_OP: 'st-op',
    INVALID_HARNESS: 'st-invalid'
  };

  /* ---------------------------------------------------------------- i18n */

  var lang = 'en';
  try {
    var saved = window.localStorage && window.localStorage.getItem('rbench-lang');
    if (saved === 'zh' || saved === 'en') { lang = saved; }
  } catch (e) { /* ignore */ }
  try {
    var m = /[?&]lang=(en|zh)(?:&|$)/.exec(window.location.search || '');
    if (m) { lang = m[1]; }
  } catch (e) { /* ignore */ }

  function isZh() { return lang === 'zh'; }

  function t(key, vars) {
    var dict = I18N[lang] || {};
    var s = dict[key];
    if (s == null && I18N.en) { s = I18N.en[key]; }
    if (s == null) { return key; }
    if (vars) {
      s = s.replace(/\{(\w+)\}/g, function (_, k) {
        return vars[k] != null ? vars[k] : '{' + k + '}';
      });
    }
    return s;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function pretty(text) {
    return esc(text).replace(/`([^`]+)`/g, '<code>$1</code>');
  }

  function sysType(s) {
    var k = 'sys.type.' + s.id;
    var v = t(k);
    return v === k ? s.type : v;
  }

  function sortedSummary() {
    return D.summary.slice().sort(function (a, b) {
      return b.pass - a.pass || a.id.localeCompare(b.id);
    });
  }

  function statusPill(status, title) {
    var cls = STATUS_CLASS[status] || 'st-other';
    var label = STATUS_LABEL[status] || status;
    return '<span class="pill ' + cls + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(label) + '</span>';
  }

  function segmentsHTML(parts, clsPrefix) {
    // parts: [ [className, count, label], ... ]
    var total = parts.reduce(function (a, p) { return a + p[1]; }, 0);
    return parts.filter(function (p) { return p[1] > 0; }).map(function (p) {
      var pct = total ? (100 * p[1] / total).toFixed(1) : '0.0';
      return '<span class="' + clsPrefix + ' ' + p[0] + '" style="flex:' + p[1] + ' 1 0" title="'
        + esc(p[2] + ': ' + p[1] + '/' + total + ' (' + pct + '%)') + '"></span>';
    }).join('');
  }

  /* ---------------------------------------------------------------- Static i18n */

  function applyStaticI18n() {
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-html]').forEach(function (el) {
      el.innerHTML = t(el.getAttribute('data-i18n-html'));
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
    });
    try {
      document.title = t('meta.title');
      var md = document.querySelector('meta[name="description"]');
      if (md) { md.setAttribute('content', t('meta.desc')); }
      document.documentElement.lang = isZh() ? 'zh-CN' : 'en';
    } catch (e) { /* ignore */ }
    var btn = document.getElementById('lang-toggle');
    if (btn) {
      btn.textContent = isZh() ? 'EN' : '中文';
      btn.setAttribute('aria-label', isZh() ? t('lang.switchToEn') : t('lang.switchToZh'));
    }
  }

  function bindMeta() {
    document.querySelectorAll('[data-bind]').forEach(function (el) {
      var key = el.getAttribute('data-bind');
      if (D.meta[key]) { el.textContent = D.meta[key]; }
    });
  }

  /* ---------------------------------------------------------------- Leaderboard */

  function renderLeaderboard() {
    var sorted = sortedSummary();
    var html = sorted.map(function (row) {
      var sys = SYS_BY_ID[row.id];
      var segs = segmentsHTML([
        ['pass', row.pass, 'PASS'],
        ['rollback', row.fail_rollback, 'FAIL_ROLLBACK'],
        ['op', row.fail_op, 'FAIL_OP'],
        ['invalid', row.invalid, 'INVALID_HARNESS']
      ], 'lb-seg');
      var aria = t('results.leadAria', { sys: sys.name, pass: row.pass, total: row.total });
      return '<div class="lb-row">'
        + '<div class="lb-name"><span class="lb-sys">' + esc(sys.name) + '</span>'
        + '<span class="lb-type">' + esc(sysType(sys)) + '</span></div>'
        + '<div class="lb-bar" role="img" aria-label="' + esc(aria) + '">' + segs + '</div>'
        + '<div class="lb-val"><strong>' + row.pass_rate.toFixed(1) + '%</strong>'
        + '<span>' + row.pass + ' / ' + row.total + '</span></div>'
        + '</div>';
    }).join('');
    document.getElementById('leaderboard').innerHTML = html;

    var totalPass = D.summary.reduce(function (a, s) { return a + s.pass; }, 0);
    var cells = D.meta.cells;
    var valid = D.meta.valid_cells;
    document.getElementById('aggregate-note').textContent = t('results.aggregate', {
      pass: totalPass,
      cells: cells,
      pct: (100 * totalPass / cells).toFixed(1),
      valid: valid,
      vpct: (100 * totalPass / valid).toFixed(1)
    });
  }

  /* ---------------------------------------------------------------- Family table */

  function renderFamily() {
    var sorted = sortedSummary();
    var ioCount = D.families.io.count;
    var seCount = D.families.session.count;
    var head = '<thead><tr>'
      + '<th>' + esc(t('results.family.sys')) + '</th>'
      + '<th>' + esc(t('results.family.ioTh', { n: ioCount })) + '</th>'
      + '<th>' + esc(t('results.family.sessionTh', { n: seCount })) + '</th>'
      + '</tr></thead>';

    function cell(row, count) {
      var pass = row[0], rb = row[1], op = row[2], inv = row[3];
      var pct = count ? (100 * pass / count).toFixed(1) : '0.0';
      var segs = segmentsHTML([
        ['pass', pass, 'PASS'],
        ['rollback', rb, 'FAIL_ROLLBACK'],
        ['op', op, 'FAIL_OP'],
        ['invalid', inv, 'INVALID_HARNESS']
      ], 'mini-seg');
      return '<td><div class="fam-cell"><div class="fam-top"><strong>' + pct + '%</strong>'
        + '<span>' + pass + ' / ' + count + '</span></div>'
        + '<div class="mini-stack">' + segs + '</div></div></td>';
    }

    var body = sorted.map(function (s) {
      var sys = SYS_BY_ID[s.id];
      return '<tr>'
        + '<td class="col-sys">' + esc(sys.name) + '<small>' + esc(sysType(sys)) + '</small></td>'
        + cell(D.families.io.systems[s.id], ioCount)
        + cell(D.families.session.systems[s.id], seCount)
        + '</tr>';
    }).join('');

    document.getElementById('family-table').innerHTML = head + '<tbody>' + body + '</tbody>';
  }

  /* ---------------------------------------------------------------- Dimension drilldown */

  var DIM_KEYS = ['operation', 'writer', 'location', 'turn_relation',
    'execution_relation', 'workspace_file_topology', 'route'];
  var activeDim = DIM_KEYS[0];

  function dimLabel(key) {
    var k = 'dim.' + key;
    var v = t(k);
    return v === k ? D.dimensions[key].label : v;
  }

  function dimensionDesc(key, value) {
    if (isZh()) {
      var k = 'dimdesc.' + key + '.' + value;
      var v = t(k);
      return v === k ? '' : v;
    }
    var d = D.descriptions || {};
    if (key === 'operation') { return (d.io_operation_exact_b || {})[value] || ''; }
    return (d[key] || {})[value] || '';
  }

  function renderDimTabs() {
    var el = document.getElementById('dim-tabs');
    el.innerHTML = DIM_KEYS.map(function (k) {
      var on = k === activeDim;
      return '<button class="dim-tab' + (on ? ' active' : '') + '" role="tab" aria-selected="' + on
        + '" data-dim="' + k + '">' + esc(dimLabel(k)) + '</button>';
    }).join('');
    el.querySelectorAll('.dim-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeDim = btn.getAttribute('data-dim');
        renderDimTabs();
        renderDimTable();
      });
    });
  }

  function renderDimTable() {
    var d = D.dimensions[activeDim];
    var head = '<thead><tr><th>' + esc(dimLabel(activeDim)) + '</th><th class="dim-count">'
      + esc(t('common.casesShort')) + '</th>'
      + SYSTEMS.map(function (s) { return '<th>' + esc(s.name) + '</th>'; }).join('')
      + '</tr></thead>';

    var body = d.rows.map(function (row) {
      var desc = dimensionDesc(activeDim, row.value);
      var cells = SYSTEMS.map(function (s) {
        var r = row.systems[s.id];
        var pass = r[0], rb = r[1], op = r[2], inv = r[3];
        var total = row.count;
        var rate = total ? pass / total : 0;
        var pct = Math.round(rate * 100);
        var alpha = (0.05 + 0.72 * rate).toFixed(2);
        var hot = rate >= 0.5 ? ' hot' : '';
        var tip = t('results.dimTip', {
          sys: s.name, pass: pass, total: total, pct: pct, rb: rb, op: op, inv: inv
        });
        return '<td class="dim-cell' + hot + '" style="background:rgba(22,163,74,' + alpha
          + ')" title="' + esc(tip) + '">' + pass + '/' + total
          + '<span class="dim-pct">' + pct + '%</span></td>';
      }).join('');
      return '<tr><td><span class="dim-name">' + esc(row.value) + '</span>'
        + (desc ? '<span class="dim-desc">' + pretty(desc) + '</span>' : '') + '</td>'
        + '<td class="dim-count">' + row.count + '</td>' + cells + '</tr>';
    }).join('');

    document.getElementById('dim-table').innerHTML = head + '<tbody>' + body + '</tbody>';
  }

  /* ---------------------------------------------------------------- Status definitions */

  function renderStatuses() {
    var rows = D.statuses.map(function (s) {
      var verdictClass = s.verdict === 'yes' ? 'verdict-yes' : 'verdict-no';
      var cls = STATUS_CLASS[s.status] || 'st-other';
      var pill = '<span class="pill ' + cls + '">' + esc(s.status) + '</span>';
      return '<tr><td>' + pill + '</td><td>' + esc(t('status.' + s.status)) + '</td>'
        + '<td class="' + verdictClass + '">'
        + esc(t(s.verdict === 'yes' ? 'common.yes' : 'common.no')) + '</td></tr>';
    }).join('');
    document.getElementById('status-table').innerHTML =
      '<thead><tr><th>' + esc(t('method.statusHeadStatus')) + '</th>'
      + '<th>' + esc(t('method.statusHeadMeaning')) + '</th>'
      + '<th>' + esc(t('method.statusHeadVerdict')) + '</th></tr></thead>'
      + '<tbody>' + rows + '</tbody>';
  }

  /* ---------------------------------------------------------------- Case explorer */

  var state = { family: 'all', system: 'all', status: 'all', q: '' };

  function caseHaystack(c) {
    return [c.id, c.description, c.description_zh, c.family, c.operation, c.writer, c.location,
      c.turn_relation, c.execution_relation, c.workspace_file_topology, c.route]
      .filter(Boolean).join(' ').toLowerCase();
  }

  function caseDescription(c) {
    return isZh() && c.description_zh ? c.description_zh : c.description;
  }

  function matches(c) {
    if (state.family !== 'all' && c.family !== state.family) { return false; }
    if (state.q && caseHaystack(c).indexOf(state.q) === -1) { return false; }
    if (state.system !== 'all') {
      var st = c.results[state.system].status;
      if (state.status !== 'all' && st !== state.status) { return false; }
    } else if (state.status !== 'all') {
      var any = SYSTEMS.some(function (s) { return c.results[s.id].status === state.status; });
      if (!any) { return false; }
    }
    return true;
  }

  function dimChips(c) {
    var parts = c.family === 'io'
      ? [c.operation, c.writer, c.location, c.turn_relation]
      : [c.execution_relation, c.workspace_file_topology, c.route];
    return parts.filter(Boolean).map(function (v) {
      return '<span class="chip">' + esc(v) + '</span>';
    }).join('');
  }

  function explorerRowHTML(c) {
    var stCells = SYSTEMS.map(function (s) {
      var r = c.results[s.id];
      return '<td class="status-cell">' + statusPill(r.status, s.name + ': ' + r.status + (r.detail ? ' — ' + r.detail : '')) + '</td>';
    }).join('');

    var detailCards = SYSTEMS.map(function (s) {
      var r = c.results[s.id];
      var cls = STATUS_CLASS[r.status] || 'st-other';
      var label = STATUS_LABEL[r.status] || r.status;
      return '<div class="detail-card">'
        + '<div class="detail-card-head"><strong>' + esc(s.name) + '</strong>'
        + '<span class="pill ' + cls + '">' + esc(label) + '</span></div>'
        + '<p>' + esc(r.detail || '') + '</p></div>';
    }).join('');

    return '<tr class="case-row" data-id="' + esc(c.id) + '" tabindex="0">'
      + '<td class="col-case"><code class="case-id">' + esc(c.id) + '</code>'
      + '<div class="chips">' + dimChips(c) + '</div></td>'
      + stCells + '</tr>'
      + '<tr class="detail-row" data-for="' + esc(c.id) + '" hidden>'
      + '<td colspan="' + (SYSTEMS.length + 1) + '"><div class="detail-wrap">'
      + '<h4>' + esc(t('cases.contract')) + '</h4><p class="detail-desc">' + pretty(caseDescription(c)) + '</p>'
      + '<h4>' + esc(t('cases.verdicts')) + '</h4><div class="detail-systems">' + detailCards + '</div>'
      + '</div></td></tr>';
  }

  function updateExplorer() {
    var rowsEl = document.getElementById('case-rows');
    var filtered = D.cases.filter(matches);
    rowsEl.innerHTML = filtered.map(explorerRowHTML).join('');
    document.getElementById('f-count').textContent =
      t('cases.showing', { shown: filtered.length, total: D.cases.length });
  }

  function toggleRow(tr) {
    if (!tr) { return; }
    var id = tr.getAttribute('data-id');
    var det = document.getElementById('case-rows').querySelector('.detail-row[data-for="' + id + '"]');
    if (det) { det.hidden = !det.hidden; }
  }

  function renderExplorer() {
    var head = document.getElementById('case-head');
    head.innerHTML = '<th class="col-case">' + esc(t('cases.head')) + '</th>'
      + SYSTEMS.map(function (s) { return '<th>' + esc(s.name) + '</th>'; }).join('');

    var sysSelect = document.getElementById('f-system');
    sysSelect.innerHTML = '<option value="all">' + esc(t('cases.allSystems')) + '</option>'
      + SYSTEMS.map(function (s) {
        return '<option value="' + s.id + '">' + esc(s.name) + '</option>';
      }).join('');
    sysSelect.value = state.system;

    updateExplorer();
  }

  function bindExplorerEvents() {
    document.getElementById('f-family').addEventListener('change', function (e) {
      state.family = e.target.value; updateExplorer();
    });
    document.getElementById('f-system').addEventListener('change', function (e) {
      state.system = e.target.value; updateExplorer();
    });
    document.getElementById('f-status').addEventListener('change', function (e) {
      state.status = e.target.value; updateExplorer();
    });
    document.getElementById('f-search').addEventListener('input', function (e) {
      state.q = e.target.value.trim().toLowerCase(); updateExplorer();
    });

    var rowsEl = document.getElementById('case-rows');
    rowsEl.addEventListener('click', function (e) {
      var tr = e.target.closest ? e.target.closest('.case-row') : null;
      toggleRow(tr);
    });
    rowsEl.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') { return; }
      var tr = e.target.closest ? e.target.closest('.case-row') : null;
      if (tr) { e.preventDefault(); toggleRow(tr); }
    });
  }

  /* ---------------------------------------------------------------- Render & language toggle */

  function renderAll() {
    applyStaticI18n();
    bindMeta();
    renderLeaderboard();
    renderFamily();
    renderDimTabs();
    renderDimTable();
    renderStatuses();
    renderExplorer();
  }

  function setLang(next) {
    lang = next;
    try { if (window.localStorage) { window.localStorage.setItem('rbench-lang', lang); } } catch (e) { /* ignore */ }
    renderAll();
  }

  var toggle = document.getElementById('lang-toggle');
  if (toggle) {
    toggle.addEventListener('click', function () { setLang(isZh() ? 'en' : 'zh'); });
  }

  bindExplorerEvents();
  renderAll();
})();
