/* ============================================================================
 *  engine.js — محرّك حسابي مكتوب من الصفر بالكامل (بدون أي مكتبة خارجية).
 *
 *  المكوّنات:
 *    1) Tokenizer  : يحوّل النص إلى رموز (أرقام، أسماء، عمليات، أقواس).
 *    2) Parser     : تحليل هبوطي تكراري (Recursive Descent) يبني شجرة تعبير.
 *    3) Evaluator  : تنفيذ الشجرة باستخدام نوع number المدمج في JavaScript.
 *    4) Formatters : تنسيق النتائج للعرض أو للنسخ.
 *
 *  ملاحظة مهمة: لا يُستخدم eval ولا new Function — التحليل يدوي بالكامل،
 *  لذلك المحرّك آمن ولا ينفّذ أي شيفرة قادمة من المستخدم.
 * ==========================================================================*/
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CalcEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ==========================================================================
   * 1) الأخطاء
   * ========================================================================*/
  function CalcError(message, position) {
    var err = Error.call(this, message);
    this.name = 'CalcError';
    this.message = message;
    this.position = typeof position === 'number' ? position : -1;
    this.stack = err.stack;
  }
  CalcError.prototype = Object.create(Error.prototype);
  CalcError.prototype.constructor = CalcError;

  function fail(message, position) {
    throw new CalcError(message, position);
  }

  /* ==========================================================================
   * 2) الثوابت
   * ========================================================================*/
  var PHI = (1 + Math.sqrt(5)) / 2;

  var CONSTANTS = {
    pi: Math.PI,
    e: Math.E,
    tau: Math.PI * 2,
    phi: PHI
  };

  /* الحروف اليونانية ⇢ أسماء ثوابت (بدون أي تعديل على طول النص) */
  var GREEK = {
    'π': 'pi',
    'τ': 'tau',
    'φ': 'phi'
  };

  /* ==========================================================================
   * 3) أدوات مساعدة
   * ========================================================================*/
  function isDigit(ch) {
    return ch >= '0' && ch <= '9';
  }

  function isLetter(ch) {
    return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z');
  }

  function isIdentPart(ch) {
    return isLetter(ch) || isDigit(ch) || ch === '_';
  }

  /* تنقية النتيجة من ضوضاء الفاصلة العائمة: 0.1+0.2 → 0.3 */
  function clean(value) {
    if (value === 0) return 0;
    return Number(value.toPrecision(15));
  }

  /* تقريب الرقم إلى عدد خانات معنوية */
  function roundTo(value, digits) {
    if (value === 0 || !isFinite(value)) return value;
    return Number(value.toPrecision(digits));
  }

  /* ==========================================================================
   * 4) دوال رياضية مساعدة
   * ========================================================================*/
  var LANCZOS = [
    676.5203681218851,
    -1259.1392167224028,
    771.3234287776531,
    -176.6150291621406,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7
  ];

  /* دالة غاما (تقريب لانشوز) — تسمح بحساب مضروب الأعداد غير الصحيحة */
  function gamma(z) {
    if (z < 0.5) {
      return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
    }
    z -= 1;
    var x = 0.99999999999980993;
    for (var i = 0; i < LANCZOS.length; i++) {
      x += LANCZOS[i] / (z + i + 1);
    }
    var t = z + LANCZOS.length - 0.5;
    return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
  }

  function factorial(n) {
    if (n < 0 && Number.isInteger(n)) {
      fail('المضروب غير معرّف للأعداد السالبة');
    }
    if (Number.isInteger(n)) {
      if (n > 170) fail('الناتج كبير جدًا');
      var result = 1;
      for (var i = 2; i <= n; i++) result *= i;
      return result;
    }
    var g = gamma(n + 1);
    if (!isFinite(g)) fail('الناتج خارج النطاق');
    return g;
  }

  function gcd(a, b) {
    a = Math.abs(a);
    b = Math.abs(b);
    while (b) {
      var t = b;
      b = a % b;
      a = t;
    }
    return a;
  }

  /* ---------------------------------------------------------------- المثلثات
   * نستخدم "لقطة" للزوايا التي تمثل مضاعفات دقيقة لـ π/2 حتى تعطي
   * sin(180°) صفرًا تامًا بدل 1.2246e-16.
   * ---------------------------------------------------------------------- */
  function trigSnap(angleRad) {
    var quarter = angleRad / (Math.PI / 2);
    var near = Math.round(quarter);
    if (Math.abs(quarter - near) < 1e-12) {
      return ((near % 4) + 4) % 4;
    }
    return -1;
  }

  var SIN_TABLE = [0, 1, 0, -1];
  var COS_TABLE = [1, 0, -1, 0];

  function sinOf(x, ctx) {
    var r = x * ctx.toRad;
    var q = trigSnap(r);
    if (q !== -1) return SIN_TABLE[q];
    return Math.sin(r);
  }

  function cosOf(x, ctx) {
    var r = x * ctx.toRad;
    var q = trigSnap(r);
    if (q !== -1) return COS_TABLE[q];
    return Math.cos(r);
  }

  function tanOf(x, ctx) {
    var r = x * ctx.toRad;
    var q = trigSnap(r);
    if (q !== -1) {
      if (q === 1 || q === 3) fail('ظل هذه الزاوية غير معرّف');
      return 0;
    }
    return Math.tan(r);
  }

  /* ==========================================================================
   * 5) جدول الدوال
   * ========================================================================*/
  var FUNCTIONS = {
    /* مثلثية (usesCtx: تحتاج وحدة الزوايا الحالية) */
    sin: { min: 1, max: 1, usesCtx: true, fn: sinOf },
    cos: { min: 1, max: 1, usesCtx: true, fn: cosOf },
    tan: { min: 1, max: 1, usesCtx: true, fn: tanOf },
    asin: { min: 1, max: 1, usesCtx: true, alias: ['arcsin'], fn: checkUnit(function (x, c) { return Math.asin(x) * c.fromRad; }) },
    acos: { min: 1, max: 1, usesCtx: true, alias: ['arccos'], fn: checkUnit(function (x, c) { return Math.acos(x) * c.fromRad; }) },
    atan: { min: 1, max: 1, usesCtx: true, alias: ['arctan'], fn: function (x, c) { return Math.atan(x) * c.fromRad; } },
    atan2: { min: 2, max: 2, usesCtx: true, fn: function (y, x, c) { return Math.atan2(y, x) * c.fromRad; } },
    sinh: { min: 1, max: 1, fn: function (x) { return Math.sinh(x); } },
    cosh: { min: 1, max: 1, fn: function (x) { return Math.cosh(x); } },
    tanh: { min: 1, max: 1, fn: function (x) { return Math.tanh(x); } },
    asinh: { min: 1, max: 1, fn: function (x) { return Math.asinh(x); } },
    acosh: { min: 1, max: 1, fn: function (x) { return Math.acosh(x); } },
    atanh: { min: 1, max: 1, fn: function (x) { return Math.atanh(x); } },

    /* لوغاريتمية */
    ln: { min: 1, max: 1, fn: positive(function (x) { return Math.log(x); }) },
    log: { min: 1, max: 2, alias: ['log10'], fn: positive(function (x, base) {
      if (base === undefined) return Math.log10(x);
      return Math.log(x) / Math.log(base);
    }) },
    log2: { min: 1, max: 1, fn: positive(function (x) { return Math.log2(x); }) },
    exp: { min: 1, max: 1, fn: function (x) { return Math.exp(x); } },

    /* جذور وقوى */
    sqrt: { min: 1, max: 1, fn: function (x) {
      if (x < 0) fail('الجذر التربيعي لعدد سالب غير معرّف');
      return Math.sqrt(x);
    } },
    cbrt: { min: 1, max: 1, fn: function (x) { return Math.cbrt(x); } },
    root: { min: 2, max: 2, fn: function (x, n) {
      if (n === 0) fail('درجة الجذر لا يمكن أن تكون صفرًا');
      if (x < 0 && Math.abs(n % 2) === 1) return -Math.pow(-x, 1 / n);
      if (x < 0) fail('جذر زوجي لعدد سالب غير معرّف');
      return Math.pow(x, 1 / n);
    } },
    pow: { min: 2, max: 2, fn: function (a, b) { return Math.pow(a, b); } },
    hypot: { min: 1, max: Infinity, fn: function () {
      return Math.hypot.apply(null, Array.prototype.slice.call(arguments));
    } },

    /* عامة */
    abs: { min: 1, max: 1, fn: function (x) { return Math.abs(x); } },
    sign: { min: 1, max: 1, fn: function (x) { return Math.sign(x); } },
    floor: { min: 1, max: 1, fn: function (x) { return Math.floor(x); } },
    ceil: { min: 1, max: 1, fn: function (x) { return Math.ceil(x); } },
    round: { min: 1, max: 2, fn: function (x, digits) {
      var d = digits === undefined ? 0 : Math.trunc(digits);
      var factor = Math.pow(10, d);
      return Math.round(x * factor) / factor;
    } },
    trunc: { min: 1, max: 1, fn: function (x) { return Math.trunc(x); } },
    fract: { min: 1, max: 1, fn: function (x) { return x - Math.trunc(x); } },
    mod: { min: 2, max: 2, fn: function (a, b) {
      if (b === 0) fail('لا يمكن إجراء باقي القسمة على صفر');
      return ((a % b) + b) % b;
    } },
    min: { min: 1, max: Infinity, fn: function () {
      return Math.min.apply(null, Array.prototype.slice.call(arguments));
    } },
    max: { min: 1, max: Infinity, fn: function () {
      return Math.max.apply(null, Array.prototype.slice.call(arguments));
    } },
    gcd: { min: 2, max: Infinity, fn: function () {
      var args = Array.prototype.slice.call(arguments);
      return args.reduce(function (a, b) { return gcd(a, b); });
    } },
    lcm: { min: 2, max: Infinity, fn: function () {
      var args = Array.prototype.slice.call(arguments);
      return args.reduce(function (a, b) {
        if (a === 0 || b === 0) return 0;
        return Math.abs(a * b) / gcd(a, b);
      });
    } },

    /* توافيق ومضاريب */
    fact: { min: 1, max: 1, fn: factorial },
    gamma: { min: 1, max: 1, fn: function (x) {
      var g = gamma(x);
      if (!isFinite(g) || Number.isNaN(g)) fail('قيمة غير معرّفة عند هذه النقطة');
      return g;
    } },
    ncr: { min: 2, max: 2, fn: function (n, r) {
      if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0) fail('التوافيق تتطلب أعدادًا صحيحة موجبة');
      return Math.round(factorial(n) / (factorial(r) * factorial(n - r)));
    } },
    npr: { min: 2, max: 2, fn: function (n, r) {
      if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0) fail('التباديل تتطلب أعدادًا صحيحة موجبة');
      return Math.round(factorial(n) / factorial(n - r));
    } },

    /* عشوائي */
    rand: { min: 0, max: 0, fn: function () { return Math.random(); }, impure: true },
    randint: { min: 2, max: 2, fn: function (a, b) {
      var lo = Math.ceil(Math.min(a, b));
      var hi = Math.floor(Math.max(a, b));
      return Math.floor(Math.random() * (hi - lo + 1)) + lo;
    }, impure: true }
  };

  /* تسجيل الأسماء البديلة (arcsin = asin ...) */
  Object.keys(FUNCTIONS).forEach(function (name) {
    var spec = FUNCTIONS[name];
    if (spec.alias) {
      spec.alias.forEach(function (alt) {
        if (!FUNCTIONS[alt]) FUNCTIONS[alt] = spec;
      });
    }
  });

  /* تغليف: يمنع القيم خارج النطاق [-1, 1] لدوال الجيب المعكوسة */
  function checkUnit(fn) {
    return function (x, ctx) {
      if (x < -1 || x > 1) fail('النطاق المسموح لهذه الدالة هو ما بين -1 و 1');
      return fn(x, ctx);
    };
  }

  /* تغليف: يمنع القيم غير الموجبة لدوال اللوغاريتم */
  function positive(fn) {
    return function (x, base) {
      if (x <= 0) fail('اللوغاريتم معرّف للأعداد الموجبة فقط');
      if (base !== undefined && (base <= 0 || base === 1)) fail('أساس اللوغاريتم غير صالح');
      return fn(x, base);
    };
  }

  /* ==========================================================================
   * 6) المُحلِّل اللغوي (Tokenizer)
   * ========================================================================*/
  /* تحويل 1:1 فقط حتى تبقى مواقع الرموز صحيحة لرسائل الخطأ */
  var CHAR_MAP = {
    '×': '*', '⋅': '*', '·': '*', '∗': '*', '∙': '*', '✕': '*',
    '÷': '/', '∕': '/', '⁄': '/',
    '−': '-', '–': '-', '—': '-', '‑': '-',
    '（': '(', '）': ')',
    '［': '[', '］': ']',
    '،': ','
  };

  function tokenize(source) {
    var src = '';
    for (var k = 0; k < source.length; k++) {
      var c = source.charAt(k);
      src += Object.prototype.hasOwnProperty.call(CHAR_MAP, c) ? CHAR_MAP[c] : c;
    }

    var tokens = [];
    var i = 0;
    var n = src.length;

    while (i < n) {
      var ch = src.charAt(i);

      /* فراغات */
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\u00a0') {
        i++;
        continue;
      }

      /* أرقام */
      if (isDigit(ch) || ch === '.') {
        var start = i;
        var seenDot = false;
        while (i < n) {
          var d = src.charAt(i);
          if (isDigit(d)) {
            i++;
          } else if (d === '_') {
            i++;
          } else if (d === '.' && !seenDot) {
            seenDot = true;
            i++;
          } else {
            break;
          }
        }
        /* الأس العلمي: 2e5 أو 3.4e-7 (يُقبل فقط إذا تبعه رقم) */
        if (i < n && (src.charAt(i) === 'e' || src.charAt(i) === 'E')) {
          var j = i + 1;
          if (j < n && (src.charAt(j) === '+' || src.charAt(j) === '-')) j++;
          if (j < n && isDigit(src.charAt(j))) {
            while (j < n && isDigit(src.charAt(j))) j++;
            i = j;
          }
        }
        var raw = src.slice(start, i).split('_').join('');
        if (src.charAt(i) === '.') fail('رقم غير صالح: ' + raw + '.', start);
        var value = Number(raw);
        if (!isFinite(value)) fail('رقم غير صالح: ' + raw, start);
        tokens.push({ type: 'num', value: value, raw: raw, pos: start });
        continue;
      }

      /* حروف يونانية */
      if (Object.prototype.hasOwnProperty.call(GREEK, ch)) {
        tokens.push({ type: 'ident', name: GREEK[ch], raw: ch, pos: i });
        i++;
        continue;
      }

      /* أسماء الدوال والثوابت */
      if (isLetter(ch)) {
        var nameStart = i;
        while (i < n && isIdentPart(src.charAt(i))) i++;
        var name = src.slice(nameStart, i);
        tokens.push({ type: 'ident', name: name.toLowerCase(), raw: name, pos: nameStart });
        continue;
      }

      /* الأقواس والفواصل */
      if (ch === '(' || ch === '[') { tokens.push({ type: 'lparen', pos: i }); i++; continue; }
      if (ch === ')' || ch === ']') { tokens.push({ type: 'rparen', pos: i }); i++; continue; }
      if (ch === ',') { tokens.push({ type: 'comma', pos: i }); i++; continue; }

      /* العمليات */
      if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^' || ch === '&') {
        tokens.push({ type: 'op', op: ch === '&' ? '*' : ch, pos: i });
        i++;
        continue;
      }

      /* عمليات لاحقة */
      if (ch === '!' || ch === '%' || ch === '²' || ch === '³') {
        tokens.push({ type: 'postfix', op: ch, pos: i });
        i++;
        continue;
      }

      /* دوال بادئة رمزية */
      if (ch === '√') { tokens.push({ type: 'ident', name: 'sqrt', raw: ch, pos: i }); i++; continue; }
      if (ch === '∛') { tokens.push({ type: 'ident', name: 'cbrt', raw: ch, pos: i }); i++; continue; }
      if (ch === 'π') { tokens.push({ type: 'ident', name: 'pi', raw: ch, pos: i }); i++; continue; }

      fail('رمز غير معروف: ' + ch, i);
    }

    return tokens;
  }

  /* ==========================================================================
   * 7) الباني (Parser) — Recursive Descent
   *
   *    expression  → additive
   *    additive    → multiplicative (('+' | '-') multiplicative)*
   *    multiplicative → unary (('*' | '/' | ضرب ضمني) unary)*
   *    unary       → ('-' | '+') unary | power
   *    power       → postfix ('^' unary)?            (يمينية الترابط)
   *    postfix     → primary ('!' | '%' | '²' | '³')*
   *    primary     → رقم | ثابت | دالة | '(' expression ')'
   * ========================================================================*/
  function parse(source) {
    var tokens = tokenize(source);
    var pos = 0;

    function peek() { return tokens[pos]; }
    function next() { return tokens[pos++]; }

    function startsPrimary(tok) {
      return tok && (tok.type === 'num' || tok.type === 'ident' || tok.type === 'lparen');
    }

    function parseExpression() {
      return parseAdditive();
    }

    function parseAdditive() {
      var left = parseMultiplicative();
      for (;;) {
        var tok = peek();
        if (!tok || tok.type !== 'op' || (tok.op !== '+' && tok.op !== '-')) break;
        next();
        var right = parseMultiplicative();
        if (right.type === 'percent') {
          /* 200 + 10%  →  200 + (200 × 10/100) */
          right = { type: 'percentOf', base: left, arg: right.arg };
        }
        left = { type: 'binary', op: tok.op, left: left, right: right, pos: tok.pos };
      }
      return left;
    }

    function parseMultiplicative() {
      var left = parseUnary();
      for (;;) {
        var tok = peek();
        if (tok && tok.type === 'op' && (tok.op === '*' || tok.op === '/')) {
          next();
          left = { type: 'binary', op: tok.op, left: left, right: parseUnary(), pos: tok.pos };
          continue;
        }
        /* ضرب ضمني: 2π، 3(4+1)، 2sin(30) */
        if (startsPrimary(tok)) {
          left = { type: 'binary', op: '*', left: left, right: parseUnary(), implicit: true, pos: tok.pos };
          continue;
        }
        break;
      }
      return left;
    }

    function parseUnary() {
      var tok = peek();
      if (tok && tok.type === 'op' && (tok.op === '-' || tok.op === '+')) {
        next();
        var arg = parseUnary();
        return tok.op === '-' ? { type: 'unary', op: '-', arg: arg, pos: tok.pos } : arg;
      }
      return parsePower();
    }

    function parsePower() {
      var base = parsePostfix();
      var tok = peek();
      if (tok && tok.type === 'op' && tok.op === '^') {
        next();
        return { type: 'binary', op: '^', left: base, right: parseUnary(), pos: tok.pos };
      }
      return base;
    }

    function parsePostfix() {
      var node = parsePrimary();
      for (;;) {
        var tok = peek();
        if (!tok || tok.type !== 'postfix') break;
        next();
        if (tok.op === '!') {
          node = { type: 'call', name: 'fact', args: [node], pos: tok.pos };
        } else if (tok.op === '²') {
          node = { type: 'binary', op: '^', left: node, right: { type: 'num', value: 2 }, pos: tok.pos };
        } else if (tok.op === '³') {
          node = { type: 'binary', op: '^', left: node, right: { type: 'num', value: 3 }, pos: tok.pos };
        } else {
          node = { type: 'percent', arg: node, pos: tok.pos };
        }
      }
      return node;
    }

    function parseArgs(name, spec, openPos) {
      var args = [];
      if (peek() && peek().type === 'rparen') {
        next();
      } else {
        args.push(parseExpression());
        while (peek() && peek().type === 'comma') {
          next();
          args.push(parseExpression());
        }
        var close = peek();
        if (!close || close.type !== 'rparen') fail('قوس غير مغلق', openPos);
        next();
      }
      if (args.length < spec.min || args.length > spec.max) {
        fail('عدد الوسائط غير صحيح للدالة ' + name, openPos);
      }
      return args;
    }

    function parsePrimary() {
      var tok = peek();
      if (!tok) fail('التعبير غير مكتمل', source.length);

      if (tok.type === 'num') {
        next();
        return { type: 'num', value: tok.value, pos: tok.pos };
      }

      if (tok.type === 'lparen') {
        next();
        var inner = parseExpression();
        var close = peek();
        if (!close || close.type !== 'rparen') fail('قوس غير مغلق', tok.pos);
        next();
        if (peek() && peek().type === 'postfix') {
          /* (2+3)² تُعالج في parsePostfix لأن الأقواس ترجع للطبقة الأعلى */
          return { type: 'group', arg: inner, pos: tok.pos };
        }
        return inner;
      }

      if (tok.type === 'ident') {
        next();
        var spec = FUNCTIONS[tok.name];
        if (spec) {
          var nextTok = peek();
          if (nextTok && nextTok.type === 'lparen') {
            next();
            return { type: 'call', name: tok.name, args: parseArgs(tok.name, spec, nextTok.pos), pos: tok.pos };
          }
          /* دالة بدون أقواس: sin 30 أو √9 */
          var single = parsePower();
          if (spec.min > 1) fail('الدالة ' + tok.raw + ' تحتاج أكثر من وسيط واحد', tok.pos);
          return { type: 'call', name: tok.name, args: [single], pos: tok.pos };
        }
        if (Object.prototype.hasOwnProperty.call(CONSTANTS, tok.name)) {
          return { type: 'num', value: CONSTANTS[tok.name], pos: tok.pos };
        }
        fail('اسم غير معروف: ' + tok.raw, tok.pos);
      }

      fail('رمز غير متوقع', tok.pos);
    }

    var ast = parseExpression();
    if (pos < tokens.length) fail('تعبير غير صالح قرب الرمز ' + (tokens[pos].raw || ''), tokens[pos].pos);
    return ast;
  }

  /* ==========================================================================
   * 8) المُنفِّذ (Evaluator)
   * ========================================================================*/
  function evaluateNode(node, ctx) {
    switch (node.type) {
      case 'num':
        return node.value;

      case 'group':
        return evaluateNode(node.arg, ctx);

      case 'unary':
        return -evaluateNode(node.arg, ctx);

      case 'percent':
        return evaluateNode(node.arg, ctx) / 100;

      case 'percentOf':
        return evaluateNode(node.base, ctx) * evaluateNode(node.arg, ctx) / 100;

      case 'binary': {
        var a = evaluateNode(node.left, ctx);
        var b = evaluateNode(node.right, ctx);
        switch (node.op) {
          case '+': return a + b;
          case '-': return a - b;
          case '*': return a * b;
          case '/':
            if (b === 0) fail('القسمة على صفر غير معرّفة', node.pos);
            return a / b;
          case '^': {
            var r = Math.pow(a, b);
            if (Number.isNaN(r)) fail('ناتج غير معرّف', node.pos);
            return r;
          }
          default:
            fail('عملية غير معروفة: ' + node.op, node.pos);
        }
        break;
      }

      case 'call': {
        var spec = FUNCTIONS[node.name];
        if (!spec) fail('دالة غير معروفة: ' + node.name, node.pos);
        var args = node.args.map(function (arg) { return evaluateNode(arg, ctx); });
        var callArgs = spec.usesCtx ? args.concat([ctx]) : args;
        var result = spec.fn.apply(null, callArgs);
        if (Number.isNaN(result)) fail('ناتج غير معرّف من الدالة ' + node.name, node.pos);
        if (!isFinite(result)) fail('الناتج خارج النطاق المسموح', node.pos);
        return result;
      }

      default:
        fail('عقدة غير معروفة في شجرة التعبير');
    }
  }

  /* ==========================================================================
   * 9) الواجهة العامة
   * ========================================================================*/
  var ANGLE_MODES = ['deg', 'rad', 'grad'];

  function createContext(angleMode) {
    var toRad;
    if (angleMode === 'deg') toRad = Math.PI / 180;
    else if (angleMode === 'grad') toRad = Math.PI / 200;
    else toRad = 1;
    return { angleMode: angleMode || 'rad', toRad: toRad, fromRad: 1 / toRad };
  }

  function evaluate(source, options) {
    var opts = options || {};
    var ctx = createContext(opts.angleMode);
    var text = String(source == null ? '' : source).trim();
    if (!text) fail('لا يوجد تعبير لحسابه');
    var ast = parse(text);
    var value = evaluateNode(ast, ctx);
    if (typeof value !== 'number' || Number.isNaN(value)) fail('الناتج غير معرّف');
    if (!isFinite(value)) fail('الناتج خارج النطاق المسموح');
    return clean(value);
  }

  /* ------------------------------------------------------------------ التنسيق */
  function groupDigits(str) {
    var negative = str.charAt(0) === '-';
    if (negative) str = str.slice(1);
    var parts = str.split('.');
    var intPart = parts[0];
    var out = '';
    var count = 0;
    for (var i = intPart.length - 1; i >= 0; i--) {
      out = intPart.charAt(i) + out;
      count++;
      if (count % 3 === 0 && i > 0) out = ',' + out;
    }
    return (negative ? '-' : '') + out + (parts.length > 1 ? '.' + parts[1] : '');
  }

  /* تنسيق رقم للعرض البشري */
  function formatNumber(value, options) {
    var opts = options || {};
    var digits = opts.digits || 12;
    var grouping = opts.grouping !== false;

    if (typeof value !== 'number' || Number.isNaN(value)) return 'غير معرّف';
    if (!isFinite(value)) return value > 0 ? '∞' : '-∞';
    if (value === 0) return '0';

    /* الأعداد الصحيحة تُعرض بدقتها الكاملة، والكسور تُقرَّب لتفادي ضوضاء الفاصلة العائمة */
    var v = Number.isInteger(value) ? value : roundTo(value, digits);
    var abs = Math.abs(v);
    var str;

    if (abs >= 1e15) {
      var parts = v.toExponential(11).split('e');
      var mantissa = parts[0];
      while (mantissa.length > 1 && mantissa.charAt(mantissa.length - 1) === '0') {
        mantissa = mantissa.slice(0, -1);
      }
      if (mantissa.charAt(mantissa.length - 1) === '.') mantissa = mantissa.slice(0, -1);
      str = mantissa + 'e' + parts[1];
    } else {
      str = String(v);
      if (grouping && str.indexOf('e') === -1) str = groupDigits(str);
    }
    return str;
  }

  /* تنسيق رقم جاهز للنسخ أو لإعادة الإدخال (بدون فواصل) */
  function toRaw(value) {
    if (typeof value !== 'number' || !isFinite(value)) return '0';
    if (value === 0) return '0';
    return String(Number(value.toPrecision(15)));
  }

  return {
    evaluate: evaluate,
    parse: parse,
    tokenize: tokenize,
    formatNumber: formatNumber,
    toRaw: toRaw,
    clean: clean,
    CalcError: CalcError,
    constants: CONSTANTS,
    functions: FUNCTIONS,
    angleModes: ANGLE_MODES
  };
});
