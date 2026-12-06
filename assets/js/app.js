/* UI wiring for the Robot Joint Order Check Tool Online */
(function (global) {
  'use strict';

  var t = global.I18N.t;
  var URDF = global.URDF;
  var Orderings = global.Orderings;
  var Unify = global.Unify;

  var state = {
    text: '',
    source: { kind: 'file', name: '' },
    model: null,
    tree: null,
    analysis: null,
    unify: null,
    view: 'byindex',
    codeLang: 'python',
    visualSrcId: null,
    visualDstId: null,
    visualOnlyDiff: false,
    visualHoverKey: null,
    visualLockedKey: null,
    opts: { refId: 'file', siblingOrder: 'auto', ros2cMode: 'urdf', showFixed: false }
  };

  var $ = function (sel) { return document.querySelector(sel); };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function lang() { return global.I18N.getLang(); }
  function format() { return state.model ? state.model.format : null; }

  function fwLabel(col) { return Orderings.labelOf(col.label, lang(), format()); }
  function fwRule(col) { return Orderings.ruleOf(col.label, lang(), format()); }

  /* ── Theme ─────────────────────────────────────────────────────── */
  var THEME_KEY = 'rjoct.theme';

  function applyTheme(theme) {
    var resolved = theme === 'light' ? 'light' : 'dark';
    var root = document.documentElement;
    root.setAttribute('data-theme', resolved);

    var colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (colorSchemeMeta) {
      colorSchemeMeta.setAttribute('content', resolved);
    }

    var themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', resolved === 'light' ? '#f5f4f0' : '#0a0b0d');
    }

    var btn = $('#themeToggle');
    if (btn) {
      btn.setAttribute('aria-pressed', String(resolved === 'dark'));
    }
  }

  function toggleTheme() {
    var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* ignore */ }
  }

  function toggleThemeWithReveal() {
    var root = document.documentElement;
    var btn = $('#themeToggle');
    var reduceMotion =
      typeof global.matchMedia === 'function' &&
      global.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (typeof document.startViewTransition !== 'function' || reduceMotion || !btn) {
      toggleTheme();
      return;
    }

    var rect = btn.getBoundingClientRect();
    var x = rect.left + rect.width / 2;
    var y = rect.top + rect.height / 2;
    var radius = Math.hypot(
      Math.max(x, global.innerWidth - x),
      Math.max(y, global.innerHeight - y)
    );

    root.classList.add('is-theme-switching');
    var transition = document.startViewTransition(toggleTheme);
    transition.ready
      .then(function () {
        root.animate(
          { clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + radius + 'px at ' + x + 'px ' + y + 'px)'] },
          {
            duration: 560,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)'
          }
        );
      })
      .catch(function () {
        /* Transition skipped: theme still toggled cleanly. */
      });
    transition.finished.finally(function () {
      root.classList.remove('is-theme-switching');
    });
  }

  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) { /* private mode */ }
    var theme = saved === 'light' || saved === 'dark' ? saved : 'dark';
    applyTheme(theme);

    var btn = $('#themeToggle');
    if (btn) {
      btn.addEventListener('click', toggleThemeWithReveal);
    }

    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey && e.shiftKey && e.key && e.key.toUpperCase() === 'L') {
        e.preventDefault();
        toggleThemeWithReveal();
      }
    });

    global.addEventListener('storage', function (e) {
      if (e.key === THEME_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
        applyTheme(e.newValue);
      }
    });
  }

  /* ── Language ──────────────────────────────────────────────────── */
  var LANG_KEY = 'rjoct.lang';

  function initLang() {
    var saved = null;
    try { saved = localStorage.getItem(LANG_KEY); } catch (e) { /* ignore */ }
    var initial = saved || (/^zh\b/i.test(navigator.language || '') ? 'zh' : 'zh');
    setLang(initial, true);
    $('#langToggle').addEventListener('click', function () {
      setLang(lang() === 'zh' ? 'en' : 'zh');
    });
  }

  function setLang(next, silent) {
    global.I18N.setLang(next);
    $('#langToggle').textContent = next === 'zh' ? 'EN' : '中文';
    try { localStorage.setItem(LANG_KEY, next); } catch (e) { /* ignore */ }
    renderSamples();
    renderRules();
    syncPasteToggleLabel();
    if (!silent && state.model) renderAll();
  }

  /* ── Input ─────────────────────────────────────────────────────── */
  function syncActiveSample() {
    var activeId = state.source && state.source.kind === 'sample' ? state.source.id : null;
    document.querySelectorAll('#sampleButtons .btn-chip').forEach(function (b) {
      var active = Boolean(activeId && b.getAttribute('data-sample-id') === activeId);
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }

  function syncNavResults() {
    var nav = $('#navResults');
    var results = $('#results');
    if (nav && results) {
      nav.hidden = results.hidden;
    }
  }

  function renderSamples() {
    var host = $('#sampleButtons');
    host.innerHTML = '';
    (global.SAMPLES || []).forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn-chip';
      b.setAttribute('data-sample-id', s.id);
      b.setAttribute('aria-pressed', 'false');
      b.textContent = s.label[lang()] || s.label.en;
      b.addEventListener('click', function () { loadSample(s, b); });
      host.appendChild(b);
    });
    syncActiveSample();
  }

  /* Synthetic samples are inlined; the vendored real-world models live under
     samples/ and are fetched on click, which needs the page to be served over
     http(s) — from file:// the browser blocks the read. */
  function loadSample(sample, btn) {
    if (sample.text) {
      load(sample.text, { kind: 'sample', id: sample.id });
      return;
    }
    var targetBtn = btn || document.querySelector('#sampleButtons .btn-chip[data-sample-id="' + sample.id + '"]');
    var label = targetBtn ? targetBtn.textContent : '';
    if (targetBtn) {
      targetBtn.disabled = true;
      targetBtn.textContent = label + ' …';
    }
    var restore = function () {
      if (targetBtn) {
        targetBtn.disabled = false;
        targetBtn.textContent = label;
      }
    };

    fetch('samples/' + sample.file).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    }).then(function (text) {
      restore();
      load(text, { kind: 'sample', id: sample.id });
    }).catch(function (e) {
      restore();
      $('#results').hidden = true;
      syncNavResults();
      $('#fileMeta').hidden = true;
      showMessages([{
        level: 'error',
        html: t('msg.sampleFetch', {
          file: esc(sample.file),
          detail: esc(String(e && e.message || e)),
          url: esc(sample.source || ('samples/' + sample.file))
        })
      }]);
    });
  }

  function syncPasteToggleLabel() {
    var btn = $('#togglePaste');
    var hidden = $('#pasteArea').hidden;
    var key = hidden ? 'input.paste' : 'input.pasteHide';
    btn.setAttribute('data-i18n', key);
    btn.textContent = t(key);
  }

  function initInput() {
    var dz = $('#dropzone');
    var input = $('#fileInput');

    dz.addEventListener('click', function () { input.click(); });
    dz.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });
    input.addEventListener('change', function () {
      if (input.files && input.files[0]) readFile(input.files[0]);
      input.value = '';
    });

    ['dragenter', 'dragover'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('is-over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('is-over'); });
    });
    dz.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) readFile(f);
    });

    $('#togglePaste').addEventListener('click', function () {
      var area = $('#pasteArea');
      area.hidden = !area.hidden;
      syncPasteToggleLabel();
      if (!area.hidden) $('#urdfText').focus();
    });
    $('#parsePasted').addEventListener('click', function () {
      var v = $('#urdfText').value;
      if (v.trim()) load(v, { kind: 'paste' });
    });

    var quickBtn = $('#heroQuickSample');
    if (quickBtn) {
      quickBtn.addEventListener('click', function () {
        var list = global.SAMPLES || [];
        var pick = list.filter(function (s) { return s.id === 'g1_urdf'; })[0] ||
                   list.filter(function (s) { return s.id === 'quadruped'; })[0] ||
                   list[0];
        if (pick) loadSample(pick);
      });
    }
  }

  function readFile(file) {
    var reader = new FileReader();
    reader.onload = function () { load(String(reader.result), { kind: 'file', name: file.name }); };
    reader.onerror = function () {
      showMessages([{ level: 'error', html: esc(String(reader.error || 'read error')) }]);
    };
    reader.readAsText(file);
  }

  /* ── Load & analyse ────────────────────────────────────────────── */

  /* Both formats are XML telling themselves apart by their root element. It
     has to be the root: a URDF may carry a <mujoco> block of its own (the
     Unitree G1 URDF does), and MJCF has no <robot> anywhere. */
  function detectFormat(text) {
    try {
      var root = new DOMParser().parseFromString(text, 'application/xml').documentElement;
      var name = root && (root.localName || root.nodeName);
      if (name === 'mujoco') return 'mjcf';
    } catch (e) { /* leave it to the URDF parser, which reports the XML error */ }
    return 'urdf';
  }

  function parseInput(text) {
    return detectFormat(text) === 'mjcf' ? global.MJCF.parseMjcf(text) : URDF.parseUrdf(text);
  }

  function load(text, source) {
    state.text = text;
    state.source = source || { kind: 'file', name: 'urdf' };
    state.model = parseInput(text);
    state.tree = state.model.errors.length ? null : URDF.buildTree(state.model);

    // With no root link every tree walk comes back empty, so any order we
    // derived would be meaningless — report the broken tree instead.
    var rootless = state.tree && state.tree.roots.length === 0;

    if (state.model.errors.length || !state.tree || rootless) {
      state.unify = null;
      syncActiveSample();
      $('#results').hidden = true;
      syncNavResults();
      $('#fileMeta').hidden = true;
      renderMessages();
      return;
    }
    state.opts.refId = 'file';
    state.visualSrcId = null;
    state.visualDstId = null;
    state.visualHoverKey = null;
    state.visualLockedKey = null;
    // Independent of the options: a unified order has to hold under all of them.
    state.unify = computeUnify();
    syncActiveSample();
    $('#results').hidden = false;
    syncNavResults();
    renderAll();
    $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function recompute() {
    state.analysis = Orderings.analyze(state.model, state.tree, state.opts);
  }

  function renderAll() {
    recompute();
    renderFileMeta();
    renderMessages();
    renderOptions();
    renderVerdict();
    renderTable();
    renderUnify();
    renderExport();
    renderTreeView();
    renderJointsTable();
    global.I18N.applyStatic();
    syncPasteToggleLabel();
  }

  /* ── Messages ──────────────────────────────────────────────────── */
  function joinNames(list, max) {
    max = max || 6;
    var shown = list.slice(0, max).map(esc).join(', ');
    return list.length > max ? shown + ' … (+' + (list.length - max) + ')' : shown;
  }

  function renderMessages() {
    var msgs = [];
    var m = state.model;

    m.errors.forEach(function (e) {
      if (e.code === 'xmlError') msgs.push({ level: 'error', html: t('msg.xmlError') + esc(e.detail || '') });
      else msgs.push({ level: 'error', html: t('msg.' + e.code) });
    });

    if (m.looksLikeXacro) msgs.push({ level: 'warn', html: t('msg.xacro') });

    if (state.tree) {
      state.tree.warnings.forEach(function (w) {
        if (w.code === 'multiRoot') {
          msgs.push({ level: 'warn', html: t('msg.multiRoot', { n: w.links.length, list: joinNames(w.links) }) });
        } else if (w.code === 'undeclaredLink') {
          msgs.push({ level: 'warn', html: t('msg.undeclaredLink', { n: w.links.length, list: joinNames(w.links) }) });
        } else if (w.code === 'cycle') {
          msgs.push({ level: 'error', html: t('msg.cycle', { n: w.joints.length, list: joinNames(w.joints) }) });
        }
      });

      var mimics = m.joints.filter(function (j) { return j.mimic; });
      if (mimics.length) {
        msgs.push({
          level: 'warn',
          html: t('msg.mimic', { n: mimics.length, list: joinNames(mimics.map(function (j) { return j.name; })) })
        });
      }

      // Reported on its own below, so keep it out of the multi-DOF list.
      var freeBase = Orderings.freeBaseJoints(m, state.tree);
      var isFreeBase = {};
      freeBase.forEach(function (j) { isFreeBase[j.name] = true; });

      var multi = m.joints.filter(function (j) {
        return URDF.dofOf(j.type) > 1 && !isFreeBase[j.name];
      });
      if (multi.length) {
        msgs.push({
          level: 'warn',
          html: t('msg.multiDof', {
            list: joinNames(multi.map(function (j) { return j.name + ' (' + j.type + ')'; }))
          })
        });
      }

      if (freeBase.length) {
        msgs.push({
          level: 'info',
          html: t('msg.freeBase', {
            list: joinNames(freeBase.map(function (j) { return j.name; }))
          })
        });
      }

      if (m.format === 'mjcf') mjcfMessages(m, msgs);

      var fatal = msgs.some(function (x) { return x.level === 'error'; });
      if (!fatal && m.format !== 'mjcf' && !m.ros2ControlJoints.length) {
        msgs.push({ level: 'info', html: t('msg.noRos2Control') });
      }
    }

    showMessages(msgs);
  }

  /* Things only an MJCF can tell us about. */
  function mjcfMessages(m, msgs) {
    if (m.includes.length) {
      msgs.push({
        level: 'warn',
        html: t('msg.mjcfInclude', { n: m.includes.length, list: joinNames(m.includes) })
      });
    }

    if (m.equalities.length) {
      msgs.push({
        level: 'warn',
        html: t('msg.mjcfEquality', {
          n: m.equalities.length,
          list: joinNames(m.equalities.map(function (e) { return e.joint1 + ' ↔ ' + e.joint2; }))
        })
      });
    }

    // Actuators that drive a tendon/site/body, or a joint from an <include>,
    // still take a ctrl slot but cannot appear in the ctrl column.
    var skipped = m.actuators.filter(function (a) { return !a.joint || !m.jointByName[a.joint]; });
    if (skipped.length) {
      msgs.push({
        level: 'warn',
        html: t('msg.mjcfActuatorSkipped', {
          n: skipped.length,
          list: joinNames(skipped.map(function (a) { return (a.name || a.kind) + ' (' + a.kind + ')'; }))
        })
      });
    }

    if (m.duplicateNames.length) {
      msgs.push({
        level: 'warn',
        html: t('msg.duplicateName', { n: m.duplicateNames.length, list: joinNames(m.duplicateNames) })
      });
    }
  }

  function showMessages(msgs) {
    var host = $('#messages');
    host.innerHTML = msgs.map(function (msg) {
      var icon = msg.level === 'error' ? '✕' : msg.level === 'warn' ? '!' : 'i';
      return '<div class="msg msg-' + msg.level + '"><span class="msg-icon">' + icon + '</span><span>' + msg.html + '</span></div>';
    }).join('');
  }

  function currentSample() {
    var s = state.source || {};
    if (s.kind !== 'sample') return null;
    return (global.SAMPLES || []).filter(function (x) { return x.id === s.id; })[0] || null;
  }

  /* Resolved at render time so it follows the language toggle. */
  function sourceLabel() {
    var s = state.source || {};
    if (s.kind === 'paste') return t('input.pasted');
    var sample = currentSample();
    if (sample) return sample.label[lang()] || sample.label.en;
    return s.name || 'urdf';
  }

  function renderFileMeta() {
    var m = state.model;
    var mjcf = m.format === 'mjcf';
    var meta = $('#fileMeta');
    var sample = currentSample();
    var upstream = sample && sample.source
      ? ' · <a href="' + esc(sample.source) + '" target="_blank" rel="noopener">' + t('input.upstream') + '</a>'
      : '';

    meta.hidden = false;
    meta.innerHTML = esc(sourceLabel()) + ' · ' + t(mjcf ? 'msg.parsedMjcf' : 'msg.parsed', {
      name: esc(m.robotName),
      // MJCF adds a world link, plus one per extra joint on a multi-joint body.
      links: mjcf
        ? m.links.filter(function (l) { return !l.world && !l.synthetic; }).length
        : m.links.length,
      joints: m.joints.length,
      movable: m.joints.filter(URDF.isMovable).length,
      actuators: mjcf ? m.actuators.length : 0
    }) + upstream;
  }

  /* ── Options ───────────────────────────────────────────────────── */
  var optionsBound = false;

  function renderOptions() {
    var sel = $('#refSelect');
    sel.innerHTML = state.analysis.available.map(function (c) {
      return '<option value="' + c.id + '"' + (state.analysis.reference && c.id === state.analysis.reference.id ? ' selected' : '') + '>' +
             esc(fwLabel(c)) + '</option>';
    }).join('');

    $('#ros2cMode').value = state.opts.ros2cMode;
    $('#siblingMode').value = state.opts.siblingOrder;
    $('#showFixed').checked = state.opts.showFixed;

    if (optionsBound) return;
    optionsBound = true;

    sel.addEventListener('change', function () {
      state.opts.refId = sel.value;
      state.visualSrcId = sel.value;
      renderAll();
    });
    $('#ros2cMode').addEventListener('change', function () { state.opts.ros2cMode = this.value; renderAll(); });
    $('#siblingMode').addEventListener('change', function () { state.opts.siblingOrder = this.value; renderAll(); });
    $('#showFixed').addEventListener('change', function () { state.opts.showFixed = this.checked; renderAll(); });

    document.querySelectorAll('.seg-btn[data-view]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.view = b.getAttribute('data-view');
        document.querySelectorAll('.seg-btn[data-view]').forEach(function (x) {
          var active = x === b;
          x.classList.toggle('is-active', active);
          x.setAttribute('aria-selected', String(active));
        });
        renderTable();
      });
    });

    document.querySelectorAll('.seg-btn[data-lang]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.codeLang = b.getAttribute('data-lang');
        document.querySelectorAll('.seg-btn[data-lang]').forEach(function (x) {
          var active = x === b;
          x.classList.toggle('is-active', active);
          x.setAttribute('aria-selected', String(active));
        });
        renderCode();
      });
    });
  }

  /* ── Verdict ───────────────────────────────────────────────────── */
  function renderVerdict() {
    var a = state.analysis;
    var host = $('#verdict');
    var refLabel = a.reference ? fwLabel(a.reference) : '';
    var cls, mark, title, desc, items = [];

    if (a.verdict === 'ok') {
      cls = 'verdict-ok'; mark = '✓';
      title = t('verdict.ok.title');
      desc = t('verdict.ok.desc', { n: a.reference ? a.reference.names.length : 0 });
    } else if (a.verdict === 'bad') {
      cls = 'verdict-bad'; mark = '✕';
      title = t('verdict.bad.title');
      desc = t('verdict.bad.desc', { n: a.badColumns.length, ref: refLabel });
      items = a.badColumns.concat(a.warnColumns).map(describeColumn);
    } else if (a.verdict === 'warn') {
      cls = 'verdict-warn'; mark = '!';
      title = t('verdict.warn.title');
      desc = t('verdict.warn.desc');
      items = a.warnColumns.map(describeColumn);
    } else {
      cls = 'verdict-warn'; mark = 'i';
      title = t('verdict.warn.title');
      desc = t('verdict.single');
    }

    // Point a red verdict at the fix, or at why there is none.
    var u = state.unify;
    var unifyLink = a.verdict === 'bad' && u && (u.status === 'found' || u.status === 'none')
      ? '<p class="verdict-link"><a href="#unifyCard">' + t('verdict.unify.' + u.status) + '</a></p>'
      : '';

    host.className = 'verdict ' + cls;
    host.innerHTML =
      '<span class="verdict-mark">' + mark + '</span>' +
      '<div><h2>' + esc(title) + '</h2><p>' + desc + '</p>' +
      (items.length ? '<ul class="verdict-list">' + items.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' : '') +
      unifyLink + '</div>';
  }

  function describeColumn(col) {
    var parts = [];
    if (!col.cmp.orderMatch) parts.push(t('verdict.diffCount', { n: col.cmp.diffPositions.length }));
    if (col.cmp.missing.length) parts.push(t('verdict.missing', { n: col.cmp.missing.length, list: joinNames(col.cmp.missing, 4) }));
    if (col.cmp.extra.length) parts.push(t('verdict.extra', { n: col.cmp.extra.length, list: joinNames(col.cmp.extra, 4) }));
    return '<b>' + esc(fwLabel(col)) + '</b> — ' + parts.join(lang() === 'zh' ? '；' : '; ');
  }

  /* ── Comparison table ──────────────────────────────────────────── */
  function badgeFor(col) {
    if (col.status === 'ref') return '<span class="th-badge badge-ref">' + t('chip.ref') + '</span>';
    if (col.status === 'na') {
      return '<span class="th-badge badge-na">' + t('chip.na') +
             (col.naReasonKey ? ' · ' + esc(t(col.naReasonKey)) : '') + '</span>';
    }
    if (col.status === 'ok') return '<span class="th-badge badge-ok">' + t('chip.ok') + '</span>';
    if (col.status === 'warn') return '<span class="th-badge badge-warn">' + t('chip.warn') + '</span>';
    return '<span class="th-badge badge-bad">' + t('chip.bad') + '</span>';
  }

  function headerCells() {
    return state.analysis.columns.map(function (col) {
      var isRef = col.status === 'ref';
      return '<th class="' + (isRef ? 'col-ref' : '') + '">' +
             '<span class="th-name">' + esc(fwLabel(col)) + '</span>' +
             '<span class="th-rule">' + esc(fwRule(col)) + '</span>' +
             badgeFor(col) + '</th>';
    }).join('');
  }

  function renderTable() {
    if (!state.analysis) return;
    var isVisual = state.view === 'visual';
    var tableWrap = $('#tableWrap');
    var legend = $('#tableLegend');
    var visualWrap = $('#visualWrap');
    if (tableWrap) tableWrap.hidden = isVisual;
    if (legend) legend.hidden = isVisual;
    if (visualWrap) visualWrap.hidden = !isVisual;
    if (isVisual) {
      renderVisual();
      return;
    }
    tableWrap.innerHTML = state.view === 'byindex' ? tableByIndex() : tableByJoint();
  }

  /* ── Visual comparison (Proposal V4: Cluster Strip + Flow Ribbon) ─ */
  var visualCtx = null;

  function ensureVisualSelection(analysis) {
    var avail = analysis.available || [];
    if (!avail.length) {
      state.visualSrcId = null;
      state.visualDstId = null;
      return { srcCol: null, dstCol: null };
    }
    var ids = avail.map(function (c) { return c.id; });
    if (!state.visualSrcId || ids.indexOf(state.visualSrcId) === -1) {
      state.visualSrcId = analysis.reference ? analysis.reference.id : avail[0].id;
    }
    if (!state.visualDstId || ids.indexOf(state.visualDstId) === -1) {
      var pick = avail.filter(function (c) { return c.id !== state.visualSrcId && c.status === 'bad'; })[0] ||
                 avail.filter(function (c) { return c.id !== state.visualSrcId && c.status === 'warn'; })[0] ||
                 avail.filter(function (c) { return c.id !== state.visualSrcId; })[0] ||
                 avail[0];
      state.visualDstId = pick.id;
    }
    return {
      srcCol: colById(state.visualSrcId),
      dstCol: colById(state.visualDstId)
    };
  }

  function buildVisualClusters(analysis) {
    var map = Object.create(null);
    var groups = [];
    var refId = analysis.reference ? analysis.reference.id : null;

    analysis.available.forEach(function (col) {
      var sig = col.names.join('\x00');
      if (!map[sig]) {
        map[sig] = { cols: [], hasRef: false };
        groups.push(map[sig]);
      }
      map[sig].cols.push(col);
      if (col.id === refId) map[sig].hasRef = true;
    });

    groups.forEach(function (g) {
      g.rep = g.cols.filter(function (c) { return c.id !== refId; })[0] || g.cols[0];
      if (g.hasRef) {
        g.priority = 0;
        g.diffCount = 0;
        g.badgeCls = 'badge-ref';
        g.badgeText = t('viz.refBadge', { n: g.cols.length });
      } else if (g.rep.status === 'bad') {
        g.priority = 1;
        g.diffCount = g.rep.cmp ? g.rep.cmp.diffPositions.length : 0;
        g.badgeCls = 'badge-bad';
        g.badgeText = t('viz.badBadge', { k: g.diffCount });
      } else if (g.rep.status === 'warn') {
        g.priority = 2;
        g.diffCount = 0;
        g.badgeCls = 'badge-warn';
        g.badgeText = t('viz.warnBadge', {
          extra: g.rep.cmp ? g.rep.cmp.extra.length : 0,
          missing: g.rep.cmp ? g.rep.cmp.missing.length : 0
        });
      } else {
        g.priority = 3;
        g.diffCount = 0;
        g.badgeCls = 'badge-ok';
        g.badgeText = t('viz.okBadge', { n: g.cols.length });
      }
    });

    groups.sort(function (a, b) {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return b.diffCount - a.diffCount;
    });

    groups.forEach(function (g, i) {
      g.letter = String.fromCharCode(65 + i);
    });
    return groups;
  }

  function buildVisualMapping(srcCol, dstCol) {
    var cmp = Orderings.compareOrders(srcCol.names, dstCol.names);
    var srcOcc = Object.create(null);
    var dstOcc = Object.create(null);
    var dstByKey = Object.create(null);
    var srcByKey = Object.create(null);
    var itemByKey = Object.create(null);

    var rightItems = dstCol.names.map(function (name, j) {
      var occ = (dstOcc[name] = (dstOcc[name] || 0) + 1);
      var key = name + '::' + occ;
      var item = {
        key: key,
        name: name,
        srcIdx: null,
        dstIdx: j,
        joint: dstCol.seq[j],
        kind: 'only-right'
      };
      dstByKey[key] = item;
      itemByKey[key] = item;
      return item;
    });

    var leftItems = srcCol.names.map(function (name, i) {
      var occ = (srcOcc[name] = (srcOcc[name] || 0) + 1);
      var key = name + '::' + occ;
      var match = dstByKey[key];
      var kind;
      if (!match) {
        kind = 'only-left';
      } else if (cmp.misordered[name]) {
        kind = 'bad';
      } else if (i !== match.dstIdx) {
        kind = 'shift';
      } else {
        kind = 'ok';
      }
      var item = {
        key: key,
        name: name,
        srcIdx: i,
        dstIdx: match ? match.dstIdx : null,
        joint: srcCol.seq[i],
        kind: kind
      };
      if (match) {
        match.srcIdx = i;
        match.kind = kind;
      }
      srcByKey[key] = item;
      itemByKey[key] = item;
      return item;
    });

    var diffItems = leftItems.filter(function (it) { return it.kind !== 'ok'; }).length +
                    rightItems.filter(function (it) { return it.kind === 'only-right'; }).length;
    var totalUnion = leftItems.length +
                     rightItems.filter(function (it) { return it.kind === 'only-right'; }).length;

    return {
      leftItems: leftItems,
      rightItems: rightItems,
      itemByKey: itemByKey,
      diffCount: diffItems,
      totalUnion: totalUnion
    };
  }

  function formatDelta(d) {
    return d === 0 ? '0' : (d > 0 ? '+' + d : String(d));
  }

  function padIdx(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function readoutHtmlFor(item) {
    if (!item) return esc(t('viz.hint'));
    if (item.kind === 'only-left') {
      return '<b>' + esc(item.name) + '</b> · #' + padIdx(item.srcIdx) + ' → — · ' + esc(t('viz.readoutOnlyLeft'));
    }
    if (item.kind === 'only-right') {
      return '<b>' + esc(item.name) + '</b> · — → #' + padIdx(item.dstIdx) + ' · ' + esc(t('viz.readoutOnlyRight'));
    }
    var d = item.dstIdx - item.srcIdx;
    var statusCls = item.kind === 'ok' ? 'r-ok' : item.kind === 'shift' ? 'r-shift' : 'r-bad';
    var statusText = item.kind === 'ok'
      ? t('viz.readoutSame')
      : t(item.kind === 'shift' ? 'viz.readoutShift' : 'viz.readoutDiff', { delta: formatDelta(d) });
    return '<b>' + esc(item.name) + '</b> · #' + padIdx(item.srcIdx) + ' → #' + padIdx(item.dstIdx) +
           ' · <span class="' + statusCls + '">' + esc(statusText) + '</span>';
  }

  function deltaBadgeHtml(item, side) {
    if (item.kind === 'only-left') return '<span class="slot-delta sd-na">' + esc(t('viz.onlyLeftTag')) + '</span>';
    if (item.kind === 'only-right') return '<span class="slot-delta sd-na">' + esc(t('viz.onlyRightTag')) + '</span>';
    if (side === 'left') return '';
    var d = item.dstIdx - item.srcIdx;
    var cls = item.kind === 'ok' ? 'sd-ok' : item.kind === 'shift' ? 'sd-shift' : 'sd-bad';
    return '<span class="slot-delta ' + cls + '">' + esc(formatDelta(d)) + '</span>';
  }

  function renderVisualFlow(srcCol, dstCol, mapping) {
    var visLeft = state.visualOnlyDiff
      ? mapping.leftItems.filter(function (it) { return it.kind !== 'ok'; })
      : mapping.leftItems;
    var visRight = state.visualOnlyDiff
      ? mapping.rightItems.filter(function (it) { return it.kind !== 'ok'; })
      : mapping.rightItems;

    if (state.visualOnlyDiff && !visLeft.length && !visRight.length) {
      return '<div class="viz-empty-ok">' + esc(t('viz.allMatch', { n: mapping.leftItems.length })) + '</div>';
    }

    var maxRows = Math.max(visLeft.length, visRight.length, 1);
    var compact = maxRows > 16;
    var rowH = compact ? 26 : 32;
    var svgH = maxRows * rowH;

    var leftY = Object.create(null);
    var rightY = Object.create(null);
    visLeft.forEach(function (it, idx) { leftY[it.key] = idx * rowH + rowH / 2; });
    visRight.forEach(function (it, idx) { rightY[it.key] = idx * rowH + rowH / 2; });

    var activeKey = state.visualLockedKey || state.visualHoverKey;
    if (activeKey && !mapping.itemByKey[activeKey]) activeKey = null;

    var leftSlots = visLeft.map(function (it) {
      var fixedCls = it.joint && !URDF.isMovable(it.joint) ? ' slot-fixed' : '';
      var hiCls = activeKey ? (activeKey === it.key ? ' is-hi' : ' is-dim') : '';
      return '<div class="ribbon-slot' + hiCls + '" tabindex="0" role="button" data-vkey="' + esc(it.key) + '">' +
        '<span class="slot-idx">' + padIdx(it.srcIdx) + '</span>' +
        '<span class="slot-name' + fixedCls + '" title="' + esc(it.name) + '">' + esc(it.name) + '</span>' +
        deltaBadgeHtml(it, 'left') +
        '</div>';
    }).join('');

    var rightSlots = visRight.map(function (it) {
      var fixedCls = it.joint && !URDF.isMovable(it.joint) ? ' slot-fixed' : '';
      var hiCls = activeKey ? (activeKey === it.key ? ' is-hi' : ' is-dim') : '';
      return '<div class="ribbon-slot' + hiCls + '" tabindex="0" role="button" data-vkey="' + esc(it.key) + '">' +
        deltaBadgeHtml(it, 'right') +
        '<span class="slot-name' + fixedCls + '" title="' + esc(it.name) + '">' + esc(it.name) + '</span>' +
        '<span class="slot-idx">' + padIdx(it.dstIdx) + '</span>' +
        '</div>';
    }).join('');

    var paths = [];
    visLeft.forEach(function (it) {
      var y1 = leftY[it.key];
      var isHi = activeKey === it.key;
      if (it.kind === 'only-left') {
        var opL = activeKey ? (isHi ? '1' : '0.16') : '0.7';
        paths.push(
          '<g class="ribbon-path" data-vkey="' + esc(it.key) + '" data-kind="only-left" opacity="' + opL + '">' +
            '<line x1="0" y1="' + y1 + '" x2="46" y2="' + y1 + '" stroke="var(--ink-muted)" stroke-width="' + (isHi ? '2.2' : '1.5') + '" stroke-dasharray="3 3"/>' +
            '<circle cx="48" cy="' + y1 + '" r="2.8" fill="var(--bg)" stroke="var(--ink-muted)" stroke-width="1.5"/>' +
          '</g>'
        );
        return;
      }
      var y2 = rightY[it.key];
      if (y2 === undefined) return;
      var color = it.kind === 'ok' ? 'var(--ok)' : it.kind === 'shift' ? 'var(--warn)' : 'var(--bad)';
      var baseOp = it.kind === 'ok' ? '0.52' : '0.8';
      var op = activeKey ? (isHi ? '1' : '0.12') : baseOp;
      var sw = isHi ? '2.7' : (it.kind === 'ok' ? '1.45' : '1.75');
      paths.push(
        '<path class="ribbon-path" data-vkey="' + esc(it.key) + '" data-kind="' + it.kind + '"' +
        ' d="M 0 ' + y1 + ' C 95 ' + y1 + ', 125 ' + y2 + ', 220 ' + y2 + '"' +
        ' stroke="' + color + '" stroke-width="' + sw + '" opacity="' + op + '"/>'
      );
    });

    visRight.forEach(function (it) {
      if (it.kind !== 'only-right') return;
      var y2 = rightY[it.key];
      var isHi = activeKey === it.key;
      var opR = activeKey ? (isHi ? '1' : '0.16') : '0.7';
      paths.push(
        '<g class="ribbon-path" data-vkey="' + esc(it.key) + '" data-kind="only-right" opacity="' + opR + '">' +
          '<line x1="220" y1="' + y2 + '" x2="174" y2="' + y2 + '" stroke="var(--ink-muted)" stroke-width="' + (isHi ? '2.2' : '1.5') + '" stroke-dasharray="3 3"/>' +
          '<circle cx="172" cy="' + y2 + '" r="2.8" fill="var(--bg)" stroke="var(--ink-muted)" stroke-width="1.5"/>' +
        '</g>'
      );
    });

    return '<div class="ribbon-scroll" tabindex="0" role="region" aria-labelledby="compareTableHeading">' +
      '<div class="ribbon-inner' + (compact ? ' is-compact' : '') + '">' +
        '<div class="ribbon-head">' +
          '<div>' + esc(fwLabel(srcCol)) + '</div>' +
          '<div class="ribbon-head-flow">' + esc(t('viz.flowTitle')) + '</div>' +
          '<div>' + esc(fwLabel(dstCol)) + '</div>' +
        '</div>' +
        '<div class="ribbon-grid">' +
          '<div class="ribbon-col ribbon-col-left">' + leftSlots + '</div>' +
          '<div class="ribbon-svg-cell">' +
            '<svg class="ribbon-svg" style="height:' + svgH + 'px" viewBox="0 0 220 ' + svgH + '" preserveAspectRatio="none" aria-hidden="true">' +
              paths.join('') +
            '</svg>' +
          '</div>' +
          '<div class="ribbon-col ribbon-col-right">' + rightSlots + '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderVisual() {
    var host = $('#visualWrap');
    var a = state.analysis;
    if (!host || !a) return;

    if (a.available.length < 2) {
      visualCtx = null;
      host.innerHTML = '<div class="viz-empty-info">' + esc(t('viz.singleCol')) + '</div>';
      return;
    }

    var sel = ensureVisualSelection(a);
    var srcCol = sel.srcCol, dstCol = sel.dstCol;
    var clusters = buildVisualClusters(a);
    var mapping = buildVisualMapping(srcCol, dstCol);
    visualCtx = { mapping: mapping };

    var clustersHtml = clusters.map(function (g) {
      var selected = g.cols.some(function (c) { return c.id === dstCol.id; });
      var fwsText = g.cols.map(fwLabel).join(' · ');
      return '<button type="button" class="viz-cluster' + (selected ? ' is-selected' : '') + '"' +
        ' data-viz-rep="' + esc(g.rep.id) + '" aria-pressed="' + String(selected) + '">' +
        '<span class="viz-cluster-top">' +
          '<span class="viz-cluster-id">' + esc(t('viz.groupLabel', { id: g.letter })) + '</span>' +
          '<span class="th-badge ' + g.badgeCls + '">' + esc(g.badgeText) + '</span>' +
        '</span>' +
        '<span class="viz-cluster-fws">' + esc(fwsText) + '</span>' +
        '<span class="viz-cluster-sub">' + esc(t(selected ? 'viz.activeTarget' : 'viz.clickCompare')) + '</span>' +
      '</button>';
    }).join('');

    var fwOpts = function (activeId) {
      return a.available.map(function (c) {
        return '<option value="' + esc(c.id) + '"' + (c.id === activeId ? ' selected' : '') + '>' + esc(fwLabel(c)) + '</option>';
      }).join('');
    };

    var activeKey = state.visualLockedKey || state.visualHoverKey;
    var activeItem = activeKey ? mapping.itemByKey[activeKey] : null;

    host.innerHTML =
      '<div class="viz-clusters">' + clustersHtml + '</div>' +
      '<div class="viz-toolbar">' +
        '<label class="viz-ctrl">' +
          '<span class="viz-ctrl-label">' + esc(t('viz.srcLabel')) + '</span>' +
          '<select id="vizSrcSelect">' + fwOpts(srcCol.id) + '</select>' +
        '</label>' +
        '<label class="viz-ctrl">' +
          '<span class="viz-ctrl-label">' + esc(t('viz.dstLabel')) + '</span>' +
          '<select id="vizDstSelect">' + fwOpts(dstCol.id) + '</select>' +
        '</label>' +
        '<div class="viz-ctrl-btn">' +
          '<button type="button" class="btn btn-sm viz-btn-toggle' + (state.visualOnlyDiff ? ' is-active' : '') + '" id="vizOnlyDiff" aria-pressed="' + String(state.visualOnlyDiff) + '">' +
            esc(t('viz.onlyDiff', { n: mapping.diffCount, total: mapping.totalUnion })) +
          '</button>' +
        '</div>' +
        '<div class="viz-ctrl-btn">' +
          '<button type="button" class="btn btn-ghost btn-sm" id="vizSyncExport">' + esc(t('viz.syncExport')) + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="viz-readout-bar">' +
        '<span class="viz-readout" id="vizReadout">' + readoutHtmlFor(activeItem) + '</span>' +
        '<span class="legend-bar viz-legend">' +
          '<span class="legend-item"><span class="legend-swatch legend-ok"></span><span>' + esc(t('table.legendOk')) + '</span></span>' +
          '<span class="legend-item"><span class="legend-swatch legend-bad"></span><span>' + esc(t('table.legendBad')) + '</span></span>' +
          '<span class="legend-item"><span class="legend-swatch legend-shift"></span><span>' + esc(t('table.legendShift')) + '</span></span>' +
          '<span class="legend-item"><span class="legend-swatch legend-na"></span><span>' + esc(t('table.legendNa')) + '</span></span>' +
        '</span>' +
      '</div>' +
      renderVisualFlow(srcCol, dstCol, mapping);
  }

  function updateVisualHighlight() {
    var host = $('#visualWrap');
    if (!host || !visualCtx) return;
    var activeKey = state.visualLockedKey || state.visualHoverKey;
    var item = activeKey ? visualCtx.mapping.itemByKey[activeKey] : null;
    if (activeKey && !item) activeKey = null;

    host.querySelectorAll('.ribbon-slot[data-vkey]').forEach(function (el) {
      var match = el.getAttribute('data-vkey') === activeKey;
      el.classList.toggle('is-hi', Boolean(activeKey && match));
      el.classList.toggle('is-dim', Boolean(activeKey && !match));
    });

    host.querySelectorAll('.ribbon-path[data-vkey]').forEach(function (el) {
      var kind = el.getAttribute('data-kind');
      var match = el.getAttribute('data-vkey') === activeKey;
      var baseOp = kind === 'ok' ? '0.52' : (kind === 'only-left' || kind === 'only-right' ? '0.7' : '0.8');
      el.setAttribute('opacity', activeKey ? (match ? '1' : '0.12') : baseOp);
      if (el.tagName && el.tagName.toLowerCase() === 'path') {
        el.setAttribute('stroke-width', activeKey && match ? '2.7' : (kind === 'ok' ? '1.45' : '1.75'));
      } else {
        var line = el.querySelector('line');
        if (line) line.setAttribute('stroke-width', activeKey && match ? '2.2' : '1.5');
      }
    });

    var readout = $('#vizReadout');
    if (readout) {
      readout.innerHTML = readoutHtmlFor(item);
    }
  }

  function initVisualEvents() {
    var host = $('#visualWrap');
    if (!host) return;

    host.addEventListener('change', function (e) {
      if (e.target.id === 'vizSrcSelect') {
        state.visualSrcId = e.target.value;
        state.visualHoverKey = null;
        state.visualLockedKey = null;
        renderVisual();
      } else if (e.target.id === 'vizDstSelect') {
        state.visualDstId = e.target.value;
        state.visualHoverKey = null;
        state.visualLockedKey = null;
        renderVisual();
      }
    });

    host.addEventListener('click', function (e) {
      var clusterBtn = e.target.closest && e.target.closest('[data-viz-rep]');
      if (clusterBtn) {
        if (state.analysis && state.analysis.reference) {
          state.visualSrcId = state.analysis.reference.id;
        }
        state.visualDstId = clusterBtn.getAttribute('data-viz-rep');
        state.visualHoverKey = null;
        state.visualLockedKey = null;
        renderVisual();
        return;
      }

      if (e.target.closest && e.target.closest('#vizOnlyDiff')) {
        state.visualOnlyDiff = !state.visualOnlyDiff;
        renderVisual();
        return;
      }

      if (e.target.closest && e.target.closest('#vizSyncExport')) {
        if (state.visualSrcId && state.visualDstId) {
          $('#mapFrom').value = state.visualSrcId;
          $('#mapTo').value = state.visualDstId;
          renderCode();
        }
        var exp = $('#exportSection');
        if (exp) exp.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      var vEl = e.target.closest && e.target.closest('[data-vkey]');
      if (vEl) {
        var k = vEl.getAttribute('data-vkey');
        state.visualLockedKey = state.visualLockedKey === k ? null : k;
        updateVisualHighlight();
      }
    });

    host.addEventListener('pointerover', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      var vEl = e.target.closest && e.target.closest('[data-vkey]');
      var k = vEl ? vEl.getAttribute('data-vkey') : null;
      if (state.visualHoverKey !== k) {
        state.visualHoverKey = k;
        updateVisualHighlight();
      }
    });

    host.addEventListener('pointerout', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      if (e.relatedTarget && host.contains(e.relatedTarget) && e.relatedTarget.closest && e.relatedTarget.closest('[data-vkey]')) return;
      if (state.visualHoverKey) {
        state.visualHoverKey = null;
        updateVisualHighlight();
      }
    });

    host.addEventListener('focusin', function (e) {
      var vEl = e.target.closest && e.target.closest('[data-vkey]');
      if (vEl) {
        state.visualHoverKey = vEl.getAttribute('data-vkey');
        updateVisualHighlight();
      }
    });

    host.addEventListener('focusout', function (e) {
      if (e.relatedTarget && host.contains(e.relatedTarget) && e.relatedTarget.closest && e.relatedTarget.closest('[data-vkey]')) return;
      if (state.visualHoverKey) {
        state.visualHoverKey = null;
        updateVisualHighlight();
      }
    });

    host.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.visualLockedKey) {
        state.visualLockedKey = null;
        updateVisualHighlight();
        return;
      }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.hasAttribute && e.target.hasAttribute('data-vkey')) {
        e.preventDefault();
        var k = e.target.getAttribute('data-vkey');
        state.visualLockedKey = state.visualLockedKey === k ? null : k;
        updateVisualHighlight();
      }
    });
  }

  function tableByIndex() {
    var a = state.analysis;
    var ref = a.reference;
    var rows = '';

    for (var i = 0; i < a.maxLen; i++) {
      var cells = a.columns.map(function (col) {
        if (!col.names) return '<td class="cell cell-na">—</td>';
        var name = col.names[i];
        if (name === undefined) return '<td class="cell cell-na"></td>';

        var joint = col.seq[i];
        var fixedCls = URDF.isMovable(joint) ? '' : ' cell-fixed';
        var cls;
        // Red is reserved for a joint that actually moved relative to the
        // others; a joint sitting at a different index only because the column
        // holds a different set of joints is a shift, not an ordering bug.
        if (col.status === 'ref') cls = 'cell';
        else if (!ref || !col.cmp) cls = 'cell';
        else if (col.cmp.misordered[name]) cls = 'cell cell-bad';
        else if (ref.names[i] === name) cls = 'cell cell-ok';
        else cls = 'cell cell-shift';

        return '<td class="' + cls + fixedCls + '">' + esc(name) + '</td>';
      }).join('');
      rows += '<tr><td class="col-idx">' + i + '</td>' + cells + '</tr>';
    }

    return '<table class="tbl"><thead><tr><th class="col-idx">' + t('table.idx') + '</th>' +
           headerCells() + '</tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function tableByJoint() {
    var a = state.analysis;
    var m = state.model;
    var rows = a.allNames.map(function (name) {
      var joint = m.jointByName[name];
      var cells = a.columns.map(function (col) {
        if (!col.names) return '<td class="cell cell-na">—</td>';
        var idx = col.names.indexOf(name);
        if (idx === -1) return '<td class="cell cell-na">—</td>';
        var refIdx = a.reference ? a.reference.names.indexOf(name) : -1;
        var cls = 'cell cell-idx';
        if (col.status !== 'ref' && col.cmp && col.cmp.misordered[name]) {
          cls += ' cell-bad';
        } else if (col.status !== 'ref' && refIdx !== -1 && refIdx !== idx) {
          cls += ' cell-shift';
        } else if (col.status !== 'ref') {
          cls += ' cell-ok';
        }
        var delta = (col.status !== 'ref' && refIdx !== -1 && refIdx !== idx)
          ? '<span class="delta">(' + (idx > refIdx ? '+' : '') + (idx - refIdx) + ')</span>' : '';
        return '<td class="' + cls + '">' + idx + delta + '</td>';
      }).join('');
      return '<tr><td class="cell">' + esc(name) + '</td>' +
             '<td class="cell">' + esc(joint ? joint.type : '?') + '</td>' +
             '<td class="col-idx">' + (joint ? URDF.dofOf(joint.type) : '?') + '</td>' + cells + '</tr>';
    }).join('');

    return '<table class="tbl"><thead><tr><th>' + t('table.joint') + '</th><th>' + t('table.type') +
           '</th><th class="col-idx">' + t('table.dof') + '</th>' + headerCells() +
           '</tr></thead><tbody>' + rows + '</tbody></table>';
  }

  /* ── Unified order ─────────────────────────────────────────────── */

  /* The rewritten text is only offered after it has been parsed back and
     checked against the original: same links, same joints, nothing left
     disagreeing. A file that fails that is never handed out. */
  function computeUnify() {
    var rec = Unify.recommend(state.model, state.tree);
    if (rec.status !== 'found') return rec;
    try {
      var text = Unify.rewriteUrdf(state.text, state.model, rec);
      if (!Unify.verifyRewrite(state.model, URDF.parseUrdf(text), rec)) throw new Error('self-check failed');
      rec.text = text;
    } catch (e) {
      rec.fileError = String(e && e.message || e);
    }
    return rec;
  }

  function unifiedFileName() {
    var s = state.source || {};
    var sample = currentSample();
    var base = s.kind === 'file' && s.name ? s.name
      : sample && sample.file ? sample.file
      : state.model.robotName || 'robot';
    return base.replace(/\.[^.]*$/, '').replace(/_unified$/, '') + '_unified.urdf';
  }

  function unifyBox(kind, mark, title, body) {
    return '<div class="unify-status unify-' + kind + '"><span class="unify-mark">' + mark + '</span>' +
           '<div><h3>' + esc(title) + '</h3>' + body + '</div></div>';
  }

  function fwLabelById(id) {
    var fw = Orderings.FRAMEWORKS.filter(function (f) { return f.id === id; })[0];
    return fw ? Orderings.labelOf(fw, lang(), format()) : id;
  }

  /* "Gazebo, PyBullet (counting fixed joints)" — each column once, qualified
     by the setting it disagrees under when that is not the default view. */
  function conflictList(list) {
    var ids = [], modes = {};
    list.forEach(function (c) {
      if (!modes[c.id]) { modes[c.id] = []; ids.push(c.id); }
      modes[c.id].push(c);
    });
    return ids.map(function (id) {
      var m = modes[id];
      var any = function (f) { return m.some(f); };
      var qual = any(function (c) { return !c.showFixed && c.ros2cMode === 'urdf'; }) ? ''
        : any(function (c) { return c.ros2cMode === 'urdf'; }) ? t('unify.qual.fixed')
        : t('unify.qual.tag');
      return '<b>' + esc(fwLabelById(id)) + '</b>' + qual;
    }).join(lang() === 'zh' ? '、' : ', ');
  }

  function renderUnify() {
    var host = $('#unifyOut');
    var u = state.unify;
    if (!u) { host.innerHTML = ''; return; }

    if (u.status === 'na') {
      host.innerHTML = unifyBox('na', 'i', t('unify.na.title'),
        '<p>' + t('unify.na.' + u.reason, { list: u.list ? joinNames(u.list) : '' }) + '</p>');
      return;
    }
    if (u.status === 'already') {
      host.innerHTML = unifyBox('ok', '✓', t('unify.already.title'), '<p>' + t('unify.already.desc') + '</p>');
      return;
    }
    if (u.status === 'none') {
      var s = u.split;
      var body = '<p>' + t('unify.none.desc') + '</p>';
      if (s) {
        body += '<p>' + t(s.link ? 'unify.none.where' : 'unify.none.whereNoLink', {
          i: s.index, dfs: esc(s.dfs), bfs: esc(s.bfs), link: esc(s.link || '')
        });
        if (s.forcedBy === 'branches') {
          body += ' ' + t('unify.none.branches', { link: esc(s.link), k: s.branches });
        } else if (s.forcedBy === 'alphabetical') {
          body += ' ' + t('unify.none.alpha', { link: esc(s.link), deep: esc(s.deep), next: esc(s.next) });
        }
        body += '</p>';
      }
      if (!s || u.after.some(function (c) { return c.id !== 'isaacsim'; })) {
        body += '<p>' + t('unify.none.generic', { list: conflictList(u.after) }) + '</p>';
      }
      body += '<p>' + t('unify.none.advice') + '</p>';
      host.innerHTML = unifyBox('bad', '✕', t('unify.none.title'), body);
      return;
    }

    // found
    var actions = [];
    if (u.moved) actions.push(t('unify.found.joints', { n: u.moved }));
    if (u.ros2Changed) actions.push(t('unify.found.ros2', { n: u.ros2Changed }));
    var act = actions.join(t('unify.found.join'));
    act = act.charAt(0).toUpperCase() + act.slice(1);

    var body2 = '<p>' + t('unify.found.desc', { actions: act, m: u.movable }) + '</p>' +
                '<p class="unify-before">' + t('unify.found.before', { list: conflictList(u.before) }) + '</p>';
    if (!u.tagModeOk) body2 += '<p class="unify-before">' + t('unify.found.tagNote') + '</p>';

    var actionsHtml = u.text
      ? '<div class="unify-actions">' +
          '<button type="button" class="btn btn-primary btn-sm" data-unify="download">' + t('unify.download') + '</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-unify="reload">' + t('unify.reload') + '</button>' +
        '</div>'
      : '<div class="msg msg-warn"><span class="msg-icon">!</span><span>' + t('unify.fileError') + '</span></div>';

    host.innerHTML = unifyBox('ok', '✓', t('unify.found.title'), body2) + actionsHtml + unifyTable(u);
  }

  /* The new file order, with each joint's index in the unified vector and
     where it sat before. */
  function unifyTable(u) {
    var freeBase = {};
    Orderings.freeBaseJoints(u.model, u.tree).forEach(function (j) { freeBase[j.name] = true; });
    var vec = 0;
    var rows = u.order.map(function (name, i) {
      var j = u.model.jointByName[name];
      var inVec = URDF.isMovable(j) && !freeBase[name];
      var old = state.model.jointByName[name].docIndex;
      var moved = old !== i;
      return '<tr><td class="col-idx">' + (inVec ? vec++ : '—') + '</td>' +
             '<td class="cell' + (URDF.isMovable(j) ? '' : ' cell-fixed') + '">' + esc(name) + '</td>' +
             '<td>' + esc(j.type) + '</td>' +
             '<td class="cell cell-idx' + (moved ? ' cell-shift' : '') + '">' +
             (moved ? old + ' → ' + i : i) + '</td></tr>';
    }).join('');
    return '<div class="table-scroll unify-list" tabindex="0" role="region" aria-labelledby="unifyHeading"><table class="tbl tbl-sm"><thead><tr>' +
           '<th class="col-idx">' + t('unify.col.idx') + '</th><th>' + t('table.joint') + '</th>' +
           '<th>' + t('table.type') + '</th><th>' + t('unify.col.pos') + '</th>' +
           '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function initUnify() {
    $('#unifyOut').addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('[data-unify]');
      var u = state.unify;
      if (!btn || !u || !u.text) return;
      if (btn.getAttribute('data-unify') === 'download') {
        download(unifiedFileName(), 'application/xml', u.text);
      } else {
        load(u.text, { kind: 'file', name: unifiedFileName() });
      }
    });
  }

  /* ── Export / remap ────────────────────────────────────────────── */
  var exportBound = false;

  function renderExport() {
    var a = state.analysis;
    var opts = a.available.map(function (c) {
      return '<option value="' + c.id + '">' + esc(fwLabel(c)) + '</option>';
    }).join('');

    var from = $('#mapFrom'), to = $('#mapTo');
    var prevFrom = from.value, prevTo = to.value;
    from.innerHTML = opts;
    to.innerHTML = opts;

    var ids = a.available.map(function (c) { return c.id; });
    from.value = ids.indexOf(prevFrom) !== -1 ? prevFrom : (ids.indexOf('isaacsim') !== -1 ? 'isaacsim' : ids[0]);
    to.value = ids.indexOf(prevTo) !== -1 ? prevTo : (ids.indexOf('mujoco') !== -1 ? 'mujoco' : ids[ids.length - 1]);

    if (!exportBound) {
      exportBound = true;
      from.addEventListener('change', renderCode);
      to.addEventListener('change', renderCode);
      $('#copyCode').addEventListener('click', copyCode);
      $('#dlCsv').addEventListener('click', downloadCsv);
      $('#dlJson').addEventListener('click', downloadJson);
    }
    renderCode();
  }

  function colById(id) {
    return state.analysis.columns.filter(function (c) { return c.id === id; })[0] || null;
  }

  function buildRemap() {
    var src = colById($('#mapFrom').value);
    var dst = colById($('#mapTo').value);
    if (!src || !dst || !src.names || !dst.names) return null;

    var srcSet = {};
    src.names.forEach(function (n, i) { srcSet[n] = i; });
    var targets = dst.names.filter(function (n) { return srcSet[n] !== undefined; });
    var idx = targets.map(function (n) { return srcSet[n]; });
    var dropped = dst.names.filter(function (n) { return srcSet[n] === undefined; });

    return {
      src: src, dst: dst, targets: targets, idx: idx, dropped: dropped,
      complete: targets.length === src.names.length && targets.length === dst.names.length
    };
  }

  function renderCode() {
    var r = buildRemap();
    var out = $('#codeOut').querySelector('code');
    if (!r) { out.textContent = ''; return; }

    var srcName = fwLabel(r.src), dstName = fwLabel(r.dst);
    var robot = state.model.robotName;
    var txt;

    if (state.codeLang === 'json') {
      var dump = {
        robot: robot,
        format: state.model.format,
        generated_by: 'Robot_Joint_Order_Check_Tool_Online',
        options: state.opts,
        orders: {},
        remap: { from: r.src.id, to: r.dst.id, target_joints: r.targets, target_from_source: r.idx }
      };
      state.analysis.columns.forEach(function (c) {
        dump.orders[c.id] = c.names;
      });
      txt = JSON.stringify(dump, null, 2);
    } else if (state.codeLang === 'cpp') {
      txt = '// ' + robot + ':  ' + srcName + '  ->  ' + dstName + '\n' +
            '// dst[i] = src[kTargetFromSource[i]]\n' +
            (r.dropped.length ? '// skipped (absent in source): ' + r.dropped.join(', ') + '\n' : '') +
            'constexpr std::size_t kNumJoints = ' + r.idx.length + ';\n' +
            'constexpr std::array<int, kNumJoints> kTargetFromSource = {\n' +
            wrapList(r.idx.map(String), '    ') + '\n};\n\n' +
            'const std::array<const char*, kNumJoints> kTargetJointNames = {\n' +
            wrapList(r.targets.map(function (n) { return '"' + n + '"'; }), '    ') + '\n};';
    } else {
      txt = '# ' + robot + ':  ' + srcName + '  ->  ' + dstName + '\n' +
            '# q_target = q_source[..., TARGET_FROM_SOURCE]\n' +
            (r.dropped.length ? '# skipped (absent in source): ' + r.dropped.join(', ') + '\n' : '') +
            'SOURCE_JOINTS = [\n' + wrapList(r.src.names.map(quote), '    ') + '\n]\n\n' +
            'TARGET_JOINTS = [\n' + wrapList(r.targets.map(quote), '    ') + '\n]\n\n' +
            'TARGET_FROM_SOURCE = [\n' + wrapList(r.idx.map(String), '    ') + '\n]\n\n' +
            '# numpy / torch:\n' +
            '#   q_target = q_source[..., TARGET_FROM_SOURCE]\n' +
            '# safer, order-independent version:\n' +
            '#   TARGET_FROM_SOURCE = [SOURCE_JOINTS.index(n) for n in TARGET_JOINTS]';
    }
    out.textContent = txt;
  }

  function quote(s) { return "'" + s + "'"; }

  function wrapList(items, indent) {
    var lines = [], cur = indent;
    items.forEach(function (it, i) {
      var piece = it + (i === items.length - 1 ? '' : ', ');
      if (cur.length + piece.length > 92 && cur.trim()) { lines.push(cur.replace(/\s+$/, '')); cur = indent; }
      cur += piece;
    });
    if (cur.trim()) lines.push(cur.replace(/\s+$/, ''));
    return lines.join('\n');
  }

  function copyCode() {
    var txt = $('#codeOut').textContent;
    var btn = $('#copyCode');
    var done = function () {
      btn.textContent = t('export.copied');
      btn.classList.add('is-copied');
      setTimeout(function () {
        btn.textContent = t('export.copy');
        btn.classList.remove('is-copied');
      }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done, fallbackCopy);
    } else {
      fallbackCopy();
    }
    function fallbackCopy() {
      var ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ }
      document.body.removeChild(ta);
    }
  }

  function download(name, mime, content) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 0);
  }

  function csvCell(s) {
    s = String(s === undefined || s === null ? '' : s);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function downloadCsv() {
    var a = state.analysis;
    var cols = a.columns.filter(function (c) { return c.names; });
    var lines = [['index'].concat(cols.map(function (c) { return fwLabel(c); })).map(csvCell).join(',')];
    for (var i = 0; i < a.maxLen; i++) {
      lines.push([i].concat(cols.map(function (c) { return c.names[i] || ''; })).map(csvCell).join(','));
    }
    download(state.model.robotName + '_joint_order.csv', 'text/csv;charset=utf-8', '﻿' + lines.join('\n'));
  }

  function downloadJson() {
    var a = state.analysis;
    var dump = {
      robot: state.model.robotName,
      format: state.model.format,
      source: sourceLabel(),
      generated_by: 'Robot_Joint_Order_Check_Tool_Online',
      options: state.opts,
      verdict: a.verdict,
      reference: a.reference ? a.reference.id : null,
      joints: state.model.joints.map(function (j) {
        return { name: j.name, type: j.type, dof: URDF.dofOf(j.type), parent: j.parent, child: j.child, mimic: j.mimic };
      }),
      orders: {},
      comparison: {}
    };
    a.columns.forEach(function (c) {
      dump.orders[c.id] = c.names;
      dump.comparison[c.id] = c.cmp
        ? {
            status: c.status,
            order_match: c.cmp.orderMatch,
            missing: c.cmp.missing,
            extra: c.cmp.extra,
            // Both are measured on the joints this column shares with the
            // reference, so a differing joint set does not inflate them.
            misordered: Object.keys(c.cmp.misordered),
            diff_positions_in_common: c.cmp.diffPositions
          }
        : { status: c.status };
    });
    download(state.model.robotName + '_joint_order.json', 'application/json', JSON.stringify(dump, null, 2));
  }

  /* ── Tree & joint list ─────────────────────────────────────────── */

  /* Sticks across reloads and language switches: someone who expanded the tree
     once is reading it that way, and re-collapsing on every parse is a fight. */
  var treeExpanded = false;

  function syncTreeExpand() {
    var pre = $('#treeOut');
    var btn = $('#treeExpand');
    // Offer the toggle only when the cap actually clips this tree, which is a
    // question about the collapsed box — so measure there, then restore.
    pre.classList.remove('is-expanded');
    var clipped = pre.scrollHeight > pre.clientHeight + 1;
    pre.classList.toggle('is-expanded', treeExpanded);
    btn.hidden = !clipped;
    var key = treeExpanded ? 'tree.collapse' : 'tree.expand';
    btn.setAttribute('data-i18n', key);
    btn.textContent = t(key);
  }

  function initTree() {
    $('#treeExpand').addEventListener('click', function () {
      treeExpanded = !treeExpanded;
      syncTreeExpand();
      // Collapsing from far down the tree would otherwise leave the viewport
      // parked below the box, on whatever follows it.
      if (!treeExpanded) $('#treeOut').scrollIntoView({ block: 'nearest' });
    });
  }

  function renderTreeView() {
    var lines = URDF.renderTree(state.model, state.tree, { siblingOrder: state.opts.siblingOrder });
    $('#treeOut').innerHTML = lines.map(function (l) {
      if (l.kind === 'gap') return '';
      if (l.kind === 'link') return '<b>' + esc(l.text) + '</b>';
      // A weld edge is not an element in the file — it is named after the body
      // it holds, so print the tag alone instead of repeating the name.
      if (l.type === 'weld') {
        return esc(l.text) + '<span class="t-fixed">[weld]</span> → ' + esc(l.child);
      }
      var cls = URDF.dofOf(l.type) > 0 ? 't-joint' : 't-fixed';
      return esc(l.text) + '<span class="' + cls + '">' + esc(l.joint) + '</span>' +
             '<span class="t-type"> [' + esc(l.type) + ']</span> → ' + esc(l.child);
    }).join('\n');
    syncTreeExpand();
  }

  function renderJointsTable() {
    var m = state.model;
    var head = '<thead><tr><th>' + t('table.joint') + '</th><th>' + t('table.type') +
               '</th><th class="col-idx">' + t('table.dof') + '</th><th>' + t('table.chain') + '</th></tr></thead>';
    var body = m.joints.map(function (j) {
      return '<tr><td class="cell">' + esc(j.name) + (j.mimic ? ' <span class="delta">mimic→' + esc(j.mimic) + '</span>' : '') + '</td>' +
             '<td>' + esc(j.type) + '</td>' +
             '<td class="col-idx">' + URDF.dofOf(j.type) + '</td>' +
             '<td class="cell">' + esc(j.parent) + ' → ' + esc(j.child) + '</td></tr>';
    }).join('');
    $('#jointsTable').innerHTML = head + '<tbody>' + body + '</tbody>';
  }

  /* ── Rules reference ───────────────────────────────────────────── */

  /* The component order is the one thing worth seeing without expanding all
     ten cards, so it doubles as a chip on the summary line. */
  function quatChip(doc) {
    if (!doc.quat) return '';
    return '<span class="quat-chip quat-' + doc.quat.order + '">' +
           esc(Orderings.quatChipOf(doc, lang())) + '</span>';
  }

  function quatBlock(doc) {
    var q = doc.quat;
    if (!q) return '';
    return '<div class="rule-verify rule-quat">' +
           '<span class="rule-verify-label">' + t('rules.quat') + quatChip(doc) + '</span>' +
           '<pre><code>' + esc(q.code) + '</code></pre>' +
           '<div class="rule-quat-note">' + (q.note[lang()] || q.note.en) + '</div></div>';
  }

  function renderRules() {
    var host = $('#rulesList');
    // Driven by FRAMEWORKS so the rule cards always match the table's column order.
    host.innerHTML = Orderings.FRAMEWORKS.map(function (fw) {
      var doc = Orderings.RULE_DOCS.filter(function (d) { return d.id === fw.id; })[0];
      if (!doc) return '';
      var verify = doc.verify
        ? '<div class="rule-verify"><span class="rule-verify-label">' + t('rules.verify') + '</span>' +
          '<pre><code>' + esc(doc.verify) + '</code></pre></div>'
        : '';
      return '<details class="rule"><summary>' + esc(Orderings.labelOf(fw, lang())) +
             ' <span class="rule-key">' + esc(Orderings.ruleOf(fw, lang())) + '</span>' +
             quatChip(doc) + '</summary>' +
             '<div class="rule-body">' + (doc.body[lang()] || doc.body.en) +
             verify + quatBlock(doc) + '</div></details>';
    }).join('');
    var toggleAll = $('#toggleAllRules');
    if (toggleAll) {
      toggleAll.setAttribute('aria-expanded', 'false');
    }
  }

  function setAllRulesOpen(expand) {
    var list = $('#rulesList');
    var btn = $('#toggleAllRules');
    if (!list) return;
    list.querySelectorAll(':scope > details').forEach(function (details) {
      details.open = expand;
    });
    if (btn) {
      btn.setAttribute('aria-expanded', String(expand));
    }
  }

  function initRulesAccordion() {
    document.addEventListener('command', function (e) {
      if (e.command !== '--toggle-all' || !e.target || e.target.id !== 'rulesList') return;
      var btn = e.source || $('#toggleAllRules');
      var expand = !btn || btn.getAttribute('aria-expanded') !== 'true';
      setAllRulesOpen(expand);
    }, { capture: true });

    if (!Object.hasOwn(HTMLButtonElement.prototype, 'commandForElement')) {
      var toggleBtn = $('#toggleAllRules');
      if (toggleBtn) {
        toggleBtn.addEventListener('click', function () {
          var expand = toggleBtn.getAttribute('aria-expanded') !== 'true';
          setAllRulesOpen(expand);
        });
      }
    }

    document.addEventListener('toggle', function (e) {
      var target = e.target;
      if (!target || !target.matches || !target.matches('#rulesList > details')) return;
      var btn = $('#toggleAllRules');
      if (!btn) return;
      var items = target.parentElement.querySelectorAll(':scope > details');
      var allOpen = items.length > 0 && Array.prototype.every.call(items, function (d) { return d.open; });
      btn.setAttribute('aria-expanded', String(allOpen));
    }, { capture: true });
  }

  /* ── Boot ──────────────────────────────────────────────────────── */
  function init() {
    initTheme();
    initInput();
    initVisualEvents();
    initTree();
    initUnify();
    initRulesAccordion();
    initLang();
    global.I18N.applyStatic();
    global.requestAnimationFrame(function () {
      global.requestAnimationFrame(function () {
        document.documentElement.classList.add('m-enter-done');
        document.documentElement.classList.remove('m-enter');
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
