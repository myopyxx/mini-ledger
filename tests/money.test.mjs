import test from 'node:test';
import assert from 'node:assert/strict';
import { currencyDigits, evaluateExpression, formatMoney, inputAmount } from '../js/money.js';

test('calculator uses decimal arithmetic and standard operator precedence', () => {
  assert.equal(evaluateExpression('450+120', 'RUB'), 57000);
  assert.equal(evaluateExpression('0,1 + 0,2', 'RUB'), 30);
  assert.equal(evaluateExpression('2+3×4', 'RUB'), 1400);
  assert.equal(evaluateExpression('(2+3)×4', 'RUB'), 2000);
  assert.equal(evaluateExpression('100÷4', 'RUB'), 2500);
});

test('round once at the currency boundary, including half-minor units', () => {
  assert.equal(evaluateExpression('1/3', 'RUB'), 33);
  assert.equal(evaluateExpression('2,675', 'RUB'), 268);
  assert.equal(evaluateExpression('-1,005', 'RUB'), -101);
  assert.equal(evaluateExpression('0.004+0.004', 'RUB'), 1);
  assert.equal(evaluateExpression('0', 'RUB'), 0);
});

test('currency precision is not hardcoded to two decimals', () => {
  assert.equal(currencyDigits('JPY'), 0);
  assert.equal(evaluateExpression('10.6', 'JPY'), 11);
  assert.equal(currencyDigits('KWD'), 3);
  assert.equal(evaluateExpression('0.1234', 'KWD'), 123);
});

test('invalid, unfinished and unbounded input is rejected', () => {
  for (const expression of ['', '1/0', '1..2', '1+', '()', '(1+2', '1**2', 'Infinity', '1e6', 'alert(1)', '90071992547410']) {
    assert.throws(() => evaluateExpression(expression, 'RUB'), expression);
  }
  assert.throws(() => evaluateExpression('1'.repeat(97), 'RUB'));
});

test('editing and formatting preserve safe-integer minor units at the limit', () => {
  for (const minor of [0, 1, 10, 101, -101, 9007199254740990, Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER]) {
    assert.equal(evaluateExpression(inputAmount(minor, 'RUB'), 'RUB'), minor);
  }
  assert.equal(formatMoney(9007199254740990, 'RUB'), '90 071 992 547 409,90 ₽');
  assert.equal(formatMoney(12345, 'RUB', { hidden: true }), 'Сумма скрыта');
});

test('точка с тремя цифрами означает тысячи, два знака остаются копейками',()=>{assert.equal(evaluateExpression('12.500','RUB'),1250000);assert.equal(evaluateExpression('1.200','RUB'),120000);assert.equal(evaluateExpression('12.50','RUB'),1250);});
