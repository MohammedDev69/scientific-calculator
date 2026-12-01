/* ============================================================================
 *  اختبارات محرّك الحساب — تعمل بمُشغّل Node المدمج فقط (بدون أي مكتبة).
 *  التشغيل:  node tests/engine.test.js
 * ==========================================================================*/
'use strict';

const assert = require('node:assert');
const engine = require('../engine.js');
const { evaluate, formatNumber, toRaw, CalcError } = engine;

let passed = 0;
let failed = 0;
const failures = [];

function ok(label, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failed++;
    failures.push(label + '  →  ' + err.message);
  }
}

/** يقارن رقماً بناتج المحرّك بتسامح دقيق */
function value(input, expected, options) {
  ok(`${input} = ${expected}`, function () {
    const actual = evaluate(input, options);
    assert.ok(
      Math.abs(actual - expected) <= 1e-11 * Math.max(1, Math.abs(expected)),
      `المتوقع ${expected} والناتج ${actual}`
    );
  });
}

function throws(input, options) {
  ok(`${input} → خطأ متوقع`, function () {
    assert.throws(function () { evaluate(input, options); }, CalcError);
  });
}

/* ------------------------------------------------------------ الحساب الأساسي */
value('1+1', 2);
value('2+3*4', 14);
value('(2+3)*4', 20);
value('10/4', 2.5);
value('2^10', 1024);
value('2^3^2', 512);            // يمينية الترابط
value('-2^2', -4);
value('(-2)^2', 4);
value('10-4-3', 3);             // يسارية الترابط
value('100/10/2', 5);
value('0.1+0.2', 0.3);
value('mod(7, 4)', 3);
value('7 * 4', 28);
value('1_000 + 1', 1001);
value('2e3', 2000);
value('1e-3', 0.001);

/* ------------------------------------------------------------ عمليات لاحقة */
value('5!', 120);
value('0!', 1);
value('3²', 9);
value('2³', 8);
value('(2+3)²', 25);
value('2^3²', 512);

/* ------------------------------------------------------------ النسبة المئوية */
value('50%', 0.5);
value('200+10%', 220);
value('200-10%', 180);
value('200*10%', 20);
value('200/10%', 2000);

/* ------------------------------------------------------------ الضرب الضمني */
value('2π', Math.PI * 2);
value('3(4+1)', 15);
value('2sin(30)', 1, { angleMode: 'deg' });
value('(1+1)(2+2)', 8);

/* ------------------------------------------------------------ الدوال */
value('sqrt(16)', 4);
value('√81', 9);
value('∛27', 3);
value('abs(-7)', 7);
value('ln(e)', 1);
value('log(1000)', 3);
value('log(8, 2)', 3);
value('log2(1024)', 10);
value('exp(1)', Math.E);
value('floor(2.9)', 2);
value('ceil(2.1)', 3);
value('round(2.345, 2)', 2.35);
value('mod(10, 3)', 1);
value('mod(-1, 5)', 4);
value('min(3, 1, 2)', 1);
value('max(3, 1, 2)', 3);
value('hypot(3, 4)', 5);
value('gcd(12, 18)', 6);
value('lcm(4, 6)', 12);
value('ncr(5, 2)', 10);
value('npr(5, 2)', 20);
value('root(27, 3)', 3);
value('gamma(5)', 24);
value('fact(5)', 120);

/* ------------------------------------------------------------ الزوايا */
value('sin(30)', 0.5, { angleMode: 'deg' });
value('sin(180)', 0, { angleMode: 'deg' });
value('cos(180)', -1, { angleMode: 'deg' });
value('tan(45)', 1, { angleMode: 'deg' });
value('sin(π/2)', 1, { angleMode: 'rad' });
value('asin(1)', 90, { angleMode: 'deg' });
value('acos(1)', 0, { angleMode: 'deg' });
value('atan(1)', 45, { angleMode: 'deg' });
value('sin(100)', 1, { angleMode: 'grad' });

/* الدوال بدون أقواس */
value('sin 30', 0.5, { angleMode: 'deg' });
value('√9 + 1', 4);

/* ------------------------------------------------------------ الحالات الحدّية */
value('sin(30)+cos(60)', 1, { angleMode: 'deg' });
value('1/3', 0.333333333333333);
value('0.1*3', 0.3);
value('2^-2', 0.25);
value('(1/3)*3', 1);

throws('1/0');
throws('0^0.5-1/1+√(-1)');
throws('tan(90)', { angleMode: 'deg' });
throws('log(0)');
throws('log(-5)');
throws('asin(2)');
throws('sqr(4)');
throws('1+');
throws('(1+2');
throws('1 2 +');
throws('mod(5, 0)');
throws('');
throws('()');
throws('1..2');
throws('1000!');

/* ------------------------------------------------------------ تنسيق النتائج */
ok('تنسيق 1234567.891', function () {
  assert.strictEqual(formatNumber(1234567.891), '1,234,567.891');
});
ok('تنسيق 0.3', function () {
  assert.strictEqual(formatNumber(0.3), '0.3');
});
ok('تنسيق 0', function () {
  assert.strictEqual(formatNumber(0), '0');
});
ok('تنسيق 1/3 بعد 12 خانة', function () {
  assert.strictEqual(formatNumber(1 / 3), '0.333333333333');
});
ok('الصيغة الخام قابلة لإعادة الإدخال', function () {
  const raw = toRaw(evaluate('1/3'));
  assert.ok(!raw.includes(','), 'يجب ألا تحتوي على فواصل');
  assert.ok(Math.abs(evaluate(raw) - 1 / 3) < 1e-14);
});
ok('تنسيق الأعداد الصغيرة جدًا', function () {
  assert.strictEqual(formatNumber(1e-12), '1e-12');
});

/* ------------------------------------------------------------ عدد الأقواس */
value('((((1))))', 1);
value('sqrt(sqrt(16))', 2);

/* ------------------------------------------------------------ التقرير */
console.log('');
console.log('  اختبارات المحرّك');
console.log('  ────────────────────────────');
console.log('  ناجح : ' + passed);
console.log('  فاشل : ' + failed);
if (failed) {
  console.log('');
  failures.forEach(function (line) { console.log('   ✗ ' + line); });
}
console.log('');
process.exitCode = failed ? 1 : 0;
