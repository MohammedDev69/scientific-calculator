/* ============================================================================
 *  app.js — طبقة الواجهة التفاعلية لآلة Calc Pro
 *  تعتمد على window.CalcEngine فقط، بدون أي مكتبة خارجية.
 * ==========================================================================*/
(function () {
  'use strict';

  var Engine = window.CalcEngine;
  if (!Engine) return;

  var FUNCTIONS = Engine.functions;
  var STORE_KEY = 'calc-pro.state.v1';
  var HISTORY_LIMIT = 60;

  /* ------------------------------------------------------------- العناصر */
  var els = {
    root: document.documentElement,
    input: document.getElementById('expression'),
    preview: document.getElementById('preview'),
    historyLine: document.getElementById('history-line'),
    memoryChip: document.getElementById('memory-chip'),
    angleChip: document.getElementById('angle-chip'),
    angleLabel: document.getElementById('angle-label'),
    secondChip: document.getElementById('second-chip'),
    sciChip: document.getElementById('sci-chip'),
    sciPad: document.getElementById('sci-pad'),
    copyBtn: document.getElementById('copy-btn'),
    themeBtn: document.getElementById('theme-btn'),
    display: document.querySelector('.display'),
    historyPanel: document.getElementById('history-panel'),
    historyList: document.getElementById('history-list'),
    historyEmpty: document.getElementById('history-empty'),
    historyClear: document.getElementById('history-clear'),
    historyBtn: document.getElementById('history-btn'),
    historyClose: document.getElementById('history-close'),
    helpBtn: document.getElementById('help-btn'),
    modal: document.getElementById('help-modal'),
    toast: document.getElementById('toast'),
    scrim: document.getElementById('scrim')
  };

  /* -------------------------------------------------------------- الحالة */
  var state = {
    expression: '',
    angleMode: 'deg',
    second: false,
    sci: true,
    theme: 'dark',
    memory: 0,
    memoryActive: false,
    history: [],
    lastAnswer: 0
  };

  var toastTimer = null;

  /* ------------------------------------------------- أدوات مساعدة صغيرة */
  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function save() {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify({
        expression: els.input.value,
        angleMode: state.angleMode,
        sci: state.sci,
        theme: state.theme,
        memory: state.memory,
        memoryActive: state.memoryActive,
        history: state.history.slice(0, HISTORY_LIMIT),
        lastAnswer: state.lastAnswer
      }));
    } catch (err) {
      /* التخزين غير متاح (وضع التصفح الخاص) — نتجاهل بهدوء */
    }
  }

  function load() {
    var raw = null;
    try {
      raw = window.localStorage.getItem(STORE_KEY);
    } catch (err) {
      raw = null;
    }
    if (raw) {
      try {
        var data = JSON.parse(raw);
        if (data && typeof data === 'object') {
          if (typeof data.expression === 'string') state.expression = data.expression;
          if (data.angleMode === 'deg' || data.angleMode === 'rad' || data.angleMode === 'grad') state.angleMode = data.angleMode;
          if (typeof data.sci === 'boolean') state.sci = data.sci;
          if (data.theme === 'dark' || data.theme === 'light') state.theme = data.theme;
          if (typeof data.memory === 'number' && isFinite(data.memory)) state.memory = data.memory;
          if (typeof data.memoryActive === 'boolean') state.memoryActive = data.memoryActive;
          if (typeof data.lastAnswer === 'number' && isFinite(data.lastAnswer)) state.lastAnswer = data.lastAnswer;
          if (Array.isArray(data.history)) state.history = data.history.slice(0, HISTORY_LIMIT);
          return;
        }
      } catch (err) {
        /* بيانات تالفة — نبدأ من جديد */
      }
    }
    /* لا توجد حالة محفوظة: نبدأ بقيم تناسب حجم الشاشة */
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
      state.theme = 'light';
    }
    state.sci = window.innerWidth > 700;
  }

  /* ---------------------------------------------------------------- تنبيه */
  function toast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('is-visible');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      els.toast.classList.remove('is-visible');
    }, 1900);
  }

  /* ------------------------------------------------------------ الشاشة */
  function currentValueOrNull() {
    var text = els.input.value.trim();
    if (!text) return state.lastAnswer;
    try {
      return Engine.evaluate(text, { angleMode: state.angleMode });
    } catch (err) {
      return null;
    }
  }

  function fitInput() {
    var length = els.input.value.length;
    var width = window.innerWidth;
    var height = window.innerHeight;
    var base = width <= 360 ? 1.5 : width <= 480 ? 1.72 : width <= 860 ? 1.95 : 2.15;
    if (width > 860) {
      if (height < 700) base = 1.7;
      else if (height < 800) base = 1.9;
    }
    var size = base;
    if (length > 42) size = base * 0.5;
    else if (length > 32) size = base * 0.6;
    else if (length > 24) size = base * 0.72;
    else if (length > 17) size = base * 0.85;
    els.input.style.fontSize = size.toFixed(2) + 'rem';
  }

  function setCaret(position) {
    try {
      els.input.setSelectionRange(position, position);
    } catch (err) {
      /* بعض المتصفحات القديمة — نتجاهل */
    }
  }

  function updatePreview() {
    var text = els.input.value.trim();
    els.preview.classList.remove('is-error');
    if (!text) {
      els.preview.textContent = '';
      return;
    }
    var value;
    try {
      value = Engine.evaluate(text, { angleMode: state.angleMode });
    } catch (err) {
      els.preview.textContent = '';
      return;
    }
    var raw = Engine.toRaw(value);
    if (text === raw) {
      els.preview.textContent = '';
      return;
    }
    els.preview.textContent = '= ' + Engine.formatNumber(value);
  }

  function refresh() {
    updatePreview();
    fitInput();
    save();
  }

  function showError(message) {
    els.preview.textContent = message;
    els.preview.classList.add('is-error');
    els.display.classList.remove('is-error');
    /* إعادة تشغيل حركة الاهتزاز */
    void els.display.offsetWidth;
    els.display.classList.add('is-error');
    window.setTimeout(function () {
      els.display.classList.remove('is-error');
    }, 340);
  }

  /* ------------------------------------------------------------ الإدخال */
  var WRAP_BEFORE = { '√': true, '∛': true };
  var WRAP_AFTER = { '!': true, '²': true, '³': true, '%': true };
  var OPERATORS = { '+': true, '−': true, '-': true, '×': true, '÷': true, '^': true };

  function insert(text) {
    var input = els.input;
    var focused = document.activeElement === input;
    var start;
    var end;

    if (focused) {
      start = input.selectionStart;
      end = input.selectionEnd;
      if (start === null || start === undefined) start = end = input.value.length;
    } else {
      start = end = input.value.length;
    }

    var selected = input.value.slice(start, end);
    var body = text;

    if (selected) {
      if (text.charAt(text.length - 1) === '(') {
        body = text + selected + ')';
      } else if (has(WRAP_BEFORE, text)) {
        body = text + '(' + selected + ')';
      } else if (has(WRAP_AFTER, text)) {
        body = '(' + selected + ')' + text;
      } else if (has(OPERATORS, text)) {
        body = selected + text;
      }
    }

    input.value = input.value.slice(0, start) + body + input.value.slice(end);

    var caret = start + body.length;
    if (body.charAt(body.length - 1) === ')' && selected && text.charAt(text.length - 1) === '(') {
      caret = start + body.length;
    }
    setCaret(caret);

    if (focused) input.focus();
    refresh();
  }

  function clearAll() {
    els.input.value = '';
    els.preview.textContent = '';
    els.preview.classList.remove('is-error');
    els.historyLine.textContent = '';
    els.historyLine.title = '';
    refresh();
    els.input.focus();
  }

  function backspace() {
    var input = els.input;
    var focused = document.activeElement === input;
    var start = focused ? input.selectionStart : input.value.length;
    var end = focused ? input.selectionEnd : input.value.length;

    if (start === null || start === undefined) {
      start = end = input.value.length;
    }

    if (start === end) {
      if (start === 0) return;
      var head = input.value.slice(0, start - 1);
      var tail = input.value.slice(start);
      /* اسم دالة كامل يُحذف دفعة واحدة */
      var match = head.match(/[A-Za-z]*$/);
      var word = match ? match[0] : '';
      if (word.length > 1 && has(FUNCTIONS, word)) {
        head = head.slice(0, head.length - word.length);
      }
      input.value = head + tail;
      setCaret(head.length);
    } else {
      input.value = input.value.slice(0, start) + input.value.slice(end);
      setCaret(start);
    }
    if (focused) input.focus();
    refresh();
  }

  function toggleSign() {
    var input = els.input;
    var value = input.value.trim();
    if (!value) {
      insert('−');
      return;
    }
    if (value.charAt(0) === '−' || value.charAt(0) === '-') {
      input.value = value.slice(1);
    } else if (isPlainNumber(value)) {
      input.value = '−' + value;
    } else {
      input.value = '−(' + value + ')';
    }
    setCaret(input.value.length);
    refresh();
  }

  function isPlainNumber(text) {
    var seenDigit = false;
    var seenDot = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch >= '0' && ch <= '9') {
        seenDigit = true;
      } else if (ch === '.') {
        if (seenDot) return false;
        seenDot = true;
      } else {
        return false;
      }
    }
    return seenDigit;
  }

  function reciprocal() {
    var input = els.input;
    var focused = document.activeElement === input;
    var start = focused ? input.selectionStart : input.value.length;
    var end = focused ? input.selectionEnd : input.value.length;
    var selected = input.value.slice(start, end);

    if (selected) {
      input.value = input.value.slice(0, start) + '1/(' + selected + ')' + input.value.slice(end);
      setCaret(start + selected.length + 5);
    } else if (input.value.trim()) {
      input.value = '1/(' + input.value.trim() + ')';
      setCaret(input.value.length);
    } else {
      insert('1/(');
      return;
    }
    refresh();
  }

  /* ------------------------------------------------------------ الحساب */
  function equals() {
    var text = els.input.value.trim();
    if (!text) return;

    var value;
    try {
      value = Engine.evaluate(text, { angleMode: state.angleMode });
    } catch (err) {
      showError(err && err.message ? err.message : 'تعبير غير صالح');
      return;
    }

    state.lastAnswer = value;
    var raw = Engine.toRaw(value);

    state.history.unshift({ expr: text, result: Engine.formatNumber(value), raw: raw });
    if (state.history.length > HISTORY_LIMIT) state.history.length = HISTORY_LIMIT;
    renderHistory();

    els.historyLine.textContent = text + ' =';
    els.historyLine.title = text + ' =';

    els.input.value = raw;
    setCaret(raw.length);
    els.preview.textContent = '';
    els.preview.classList.remove('is-error');
    refresh();

    var box = els.input.parentElement;
    box.classList.remove('is-fresh');
    void box.offsetWidth;
    box.classList.add('is-fresh');
    window.setTimeout(function () {
      box.classList.remove('is-fresh');
    }, 380);
  }

  function renderHistory() {
    var list = els.historyList;
    list.textContent = '';

    if (!state.history.length) {
      els.historyEmpty.hidden = false;
      list.hidden = true;
      return;
    }
    els.historyEmpty.hidden = true;
    list.hidden = false;

    state.history.forEach(function (item) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'history__item';
      btn.title = 'اضغط لاستعادة التعبير';

      var expr = document.createElement('span');
      expr.className = 'history__expr';
      expr.textContent = item.expr;

      var result = document.createElement('span');
      result.className = 'history__result';
      result.textContent = item.result;

      btn.appendChild(expr);
      btn.appendChild(result);
      btn.addEventListener('click', function () {
        els.input.value = item.expr;
        setCaret(item.expr.length);
        els.preview.textContent = '';
        refresh();
        closeHistory();
        els.input.focus();
      });

      li.appendChild(btn);
      list.appendChild(li);
    });
  }

  /* ------------------------------------------------------------ الذاكرة */
  function updateMemoryChip() {
    els.memoryChip.hidden = !state.memoryActive;
    els.memoryChip.title = 'الذاكرة: ' + Engine.formatNumber(state.memory);
  }

  function memoryAction(kind) {
    if (kind === 'clear') {
      state.memory = 0;
      state.memoryActive = false;
      updateMemoryChip();
      save();
      toast('تم مسح الذاكرة');
      return;
    }

    if (kind === 'recall') {
      if (!state.memoryActive) {
        toast('الذاكرة فارغة');
        return;
      }
      insert(Engine.toRaw(state.memory));
      return;
    }

    var value = currentValueOrNull();
    if (value === null) {
      toast('لا يوجد تعبير صالح لحسابه');
      return;
    }

    if (kind === 'store') state.memory = value;
    else if (kind === 'add') state.memory += value;
    else if (kind === 'sub') state.memory -= value;

    state.memoryActive = true;
    updateMemoryChip();
    save();
    toast('الذاكرة: ' + Engine.formatNumber(state.memory));
  }

  /* ------------------------------------------------------------ النسخ */
  function copyResult() {
    var value = currentValueOrNull();
    if (value === null) {
      toast('لا يوجد ناتج صالح للنسخ');
      return;
    }
    var text = Engine.toRaw(value);

    function fallback() {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', 'readonly');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (err) {
        ok = false;
      }
      document.body.removeChild(area);
      toast(ok ? 'تم نسخ الناتج: ' + text : 'تعذّر النسخ');
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('تم نسخ الناتج: ' + text);
      })['catch'](fallback);
    } else {
      fallback();
    }
  }

  /* ------------------------------------------------------------ الواجهة */
  function applyTheme() {
    els.root.setAttribute('data-theme', state.theme);
    var meta = document.getElementById('theme-color');
    if (meta) meta.setAttribute('content', state.theme === 'dark' ? '#070810' : '#e6eaf1');
    els.themeBtn.title = state.theme === 'dark' ? 'تبديل إلى المظهر الفاتح' : 'تبديل إلى المظهر الداكن';
  }

  function applyAngle() {
    var labels = { deg: 'DEG', rad: 'RAD', grad: 'GRAD' };
    els.angleLabel.textContent = labels[state.angleMode];
    els.angleChip.title = 'وحدة الزوايا: ' + labels[state.angleMode];
    refresh();
  }

  function applySecond() {
    els.secondChip.setAttribute('aria-pressed', state.second ? 'true' : 'false');
    var keys = els.sciPad.querySelectorAll('[data-alt-insert]');
    for (var i = 0; i < keys.length; i++) {
      var btn = keys[i];
      if (!btn.getAttribute('data-insert-primary')) {
        btn.setAttribute('data-insert-primary', btn.getAttribute('data-insert'));
        btn.setAttribute('data-text-primary', btn.textContent);
      }
      if (state.second) {
        btn.setAttribute('data-insert', btn.getAttribute('data-alt-insert'));
        btn.textContent = btn.getAttribute('data-alt-text');
      } else {
        btn.setAttribute('data-insert', btn.getAttribute('data-insert-primary'));
        btn.textContent = btn.getAttribute('data-text-primary');
      }
    }
  }

  function applySci() {
    els.sciPad.hidden = !state.sci;
    els.sciChip.setAttribute('aria-pressed', state.sci ? 'true' : 'false');
  }

  function openHistory() {
    els.historyPanel.classList.remove('is-closed');
    if (window.innerWidth <= 1000) els.scrim.hidden = false;
  }

  function closeHistory() {
    if (window.innerWidth > 1000) return;
    els.historyPanel.classList.add('is-closed');
    els.scrim.hidden = true;
  }

  function openHelp() {
    els.modal.hidden = false;
    var closeBtn = els.modal.querySelector('[data-close-modal]');
    if (closeBtn) closeBtn.focus();
  }

  function closeHelp() {
    els.modal.hidden = true;
  }

  /* ------------------------------------------------------------ الأحداث */
  function runAction(action) {
    switch (action) {
      case 'clear': clearAll(); break;
      case 'backspace': backspace(); break;
      case 'equals': equals(); break;
      case 'sign': toggleSign(); break;
      case 'reciprocal': reciprocal(); break;
      case 'ans': insert(Engine.toRaw(state.lastAnswer)); break;
      case 'angle':
        state.angleMode = state.angleMode === 'deg' ? 'rad' : state.angleMode === 'rad' ? 'grad' : 'deg';
        applyAngle();
        save();
        break;
      case 'mem-clear': memoryAction('clear'); break;
      case 'mem-recall': memoryAction('recall'); break;
      case 'mem-add': memoryAction('add'); break;
      case 'mem-sub': memoryAction('sub'); break;
      case 'mem-store': memoryAction('store'); break;
      default: break;
    }
  }

  function onPadClick(event) {
    var btn = event.target.closest ? event.target.closest('button') : null;
    if (!btn) return;
    if (btn.hasAttribute('data-action')) {
      runAction(btn.getAttribute('data-action'));
    } else if (btn.hasAttribute('data-insert')) {
      insert(btn.getAttribute('data-insert'));
    }
  }

  var KEYMAP = {
    '0': '0', '1': '1', '2': '2', '3': '3', '4': '4',
    '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
    '.': '.', ',': '.', '+': '+', '-': '−', '*': '×',
    '/': '÷', '^': '^', '%': '%', '(': '(', ')': ')', '!': '!'
  };

  function flash(key) {
    if (!key) return;
    var el = document.querySelector('[data-keys="' + key + '"]');
    if (!el) return;
    el.classList.add('is-active');
    window.setTimeout(function () {
      el.classList.remove('is-active');
    }, 130);
  }

  function onKeyDown(event) {
    if (!els.modal.hidden) {
      if (event.key === 'Escape') closeHelp();
      return;
    }

    var inInput = event.target === els.input;

    if (inInput) {
      if (event.key === 'Enter') {
        event.preventDefault();
        equals();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        els.input.blur();
        return;
      }
      return; /* نترك الكتابة الطبيعية */
    }

    if (event.ctrlKey || event.metaKey || event.altKey) {
      if ((event.ctrlKey || event.metaKey) && (event.key === 'c' || event.key === 'C')) copyResult();
      return;
    }

    if (event.key === 'Enter' || event.key === '=') {
      event.preventDefault();
      flash('Enter');
      equals();
      return;
    }
    if (event.key === 'Backspace') {
      event.preventDefault();
      flash('Backspace');
      backspace();
      return;
    }
    if (event.key === 'Delete') {
      event.preventDefault();
      flash('Delete');
      clearAll();
      return;
    }
    if (event.key === 'Escape') {
      clearAll();
      return;
    }
    if (has(KEYMAP, event.key)) {
      event.preventDefault();
      insert(KEYMAP[event.key]);
      flash(event.key);
    }
  }

  /* ------------------------------------------------------------ التشغيل */
  function bind() {
    document.querySelector('.app').addEventListener('click', onPadClick);

    els.input.addEventListener('input', refresh);
    els.input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        equals();
      }
    });

    els.copyBtn.addEventListener('click', copyResult);

    els.themeBtn.addEventListener('click', function () {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      save();
    });

    els.secondChip.addEventListener('click', function () {
      state.second = !state.second;
      applySecond();
    });

    els.sciChip.addEventListener('click', function () {
      state.sci = !state.sci;
      applySci();
      save();
    });

    els.historyBtn.addEventListener('click', function () {
      if (els.historyPanel.classList.contains('is-closed')) openHistory();
      else closeHistory();
    });
    els.historyClose.addEventListener('click', closeHistory);
    els.scrim.addEventListener('click', closeHistory);

    els.historyClear.addEventListener('click', function () {
      if (!state.history.length) return;
      state.history = [];
      renderHistory();
      save();
      toast('تم مسح السجل');
    });

    els.helpBtn.addEventListener('click', openHelp);
    var closers = els.modal.querySelectorAll('[data-close-modal]');
    for (var i = 0; i < closers.length; i++) {
      closers[i].addEventListener('click', closeHelp);
    }

    /* إبقاء التركيز في حقل الإدخال عند الضغط على الأزرار */
    document.addEventListener('mousedown', function (event) {
      var target = event.target;
      if (target.closest && target.closest('.key, .chip--button, .icon-btn, .history__item')) {
        event.preventDefault();
      }
    });

    document.addEventListener('keydown', onKeyDown);

    window.addEventListener('resize', fitInput);
    window.addEventListener('orientationchange', fitInput);
  }

  function init() {
    load();
    bind();

    els.input.value = state.expression || '';

    applyTheme();
    applySecond();
    applySci();
    applyAngle();
    renderHistory();
    updateMemoryChip();
    refresh();

    if (window.innerWidth <= 1000) els.historyPanel.classList.add('is-closed');

    /* لا نفتح لوحة المفاتيح تلقائيًا على الهاتف */
    if (window.innerWidth > 860) {
      els.input.focus();
      setCaret(els.input.value.length);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
