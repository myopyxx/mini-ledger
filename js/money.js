const MAX_MINOR = BigInt(Number.MAX_SAFE_INTEGER);

export function currencyDigits(currency = 'RUB') {
  return new Intl.NumberFormat('ru-RU', { style: 'currency', currency })
    .resolvedOptions().maximumFractionDigits;
}

export function currencySymbol(currency = 'RUB') {
  const parts = new Intl.NumberFormat('ru-RU', { style: 'currency', currency })
    .formatToParts(0);
  return parts.find((part) => part.type === 'currency')?.value || currency;
}

export function formatNumber(minor, currency = 'RUB', options = {}) {
  if (!Number.isSafeInteger(minor)) throw new RangeError('Некорректная сумма');
  if (options.hidden) return '••••';
  const digits = currencyDigits(currency);
  if (options.compact) return new Intl.NumberFormat('ru-RU', {
    notation: 'compact', maximumFractionDigits: 1,
  }).format(minor / (10 ** digits));
  const absolute = BigInt(minor < 0 ? -minor : minor);
  const scale = 10n ** BigInt(digits);
  const remainder = absolute % scale;
  const whole = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(absolute / scale);
  return `${minor < 0 ? '−' : ''}${whole}${remainder ? `,${String(remainder).padStart(digits, '0')}` : ''}`;
}

export function formatMoney(minor, currency = 'RUB', options = {}) {
  if (options.hidden) return 'Сумма скрыта';
  return `${formatNumber(minor, currency, options)} ${currencySymbol(currency)}`;
}

export function inputAmount(minor, currency = 'RUB') {
  if (!Number.isSafeInteger(minor)) throw new RangeError('Некорректная сумма');
  const digits = currencyDigits(currency);
  const absolute = BigInt(minor < 0 ? -minor : minor);
  const scale = 10n ** BigInt(digits);
  const remainder = absolute % scale;
  const fraction = remainder ? `.${String(remainder).padStart(digits, '0').replace(/0+$/, '')}` : '';
  return `${minor < 0 ? '-' : ''}${absolute / scale}${fraction}`;
}

function gcd(a, b) {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a || 1n;
}

function rational(numerator, denominator = 1n) {
  if (denominator === 0n) throw new Error('На ноль делить нельзя');
  if (denominator < 0n) {
    numerator = -numerator;
    denominator = -denominator;
  }
  const divisor = gcd(numerator, denominator);
  return { n: numerator / divisor, d: denominator / divisor };
}

function combine(left, right, operator) {
  if (operator === '+') return rational(left.n * right.d + right.n * left.d, left.d * right.d);
  if (operator === '-') return rational(left.n * right.d - right.n * left.d, left.d * right.d);
  if (operator === '*') return rational(left.n * right.n, left.d * right.d);
  return rational(left.n * right.d, left.d * right.n);
}

/** Parse exact decimal arithmetic, then round once to currency minor units. */
export function evaluateExpression(source, currency = 'RUB') {
  const grouped = currencyDigits(currency)<3 ? String(source).replace(/\b[1-9]\d{0,2}(?:\.\d{3})+(?![\d.])/g, value => value.replaceAll('.', '')) : String(source);
  const text = grouped.trim().replaceAll(',', '.').replaceAll('×', '*')
    .replaceAll('÷', '/').replaceAll('−', '-').replaceAll(/\s/g, '');
  if (!text) throw new Error('Введите сумму');
  if (text.length > 96) throw new Error('Выражение слишком длинное');
  if (!/^[\d.+\-*/()]+$/.test(text)) throw new Error('Используйте цифры и знаки калькулятора');
  const tokens = text.match(/\d*\.\d+|\d+\.?|[()+\-*/]/g) || [];
  if (tokens.join('') !== text) throw new Error('Проверьте десятичную запятую');
  let position = 0;

  function primary() {
    const token = tokens[position++];
    if (token === '+' || token === '-') {
      const value = primary();
      return token === '-' ? rational(-value.n, value.d) : value;
    }
    if (token === '(') {
      const value = sum();
      if (tokens[position++] !== ')') throw new Error('Закройте скобку');
      return value;
    }
    if (!token || !/^(?:\d*\.\d+|\d+\.?)$/.test(token)) {
      throw new Error('Завершите выражение');
    }
    const [whole = '0', fraction = ''] = token.split('.');
    if (fraction.length > 9 || whole.length > 16) throw new Error('Сумма слишком большая или точная');
    return rational(BigInt((whole || '0') + fraction), 10n ** BigInt(fraction.length));
  }

  function product() {
    let value = primary();
    while (tokens[position] === '*' || tokens[position] === '/') {
      const operator = tokens[position++];
      value = combine(value, primary(), operator);
    }
    return value;
  }

  function sum() {
    let value = product();
    while (tokens[position] === '+' || tokens[position] === '-') {
      const operator = tokens[position++];
      value = combine(value, product(), operator);
    }
    return value;
  }

  const value = sum();
  if (position !== tokens.length) throw new Error('Проверьте знаки калькулятора');
  const scaled = value.n * (10n ** BigInt(currencyDigits(currency)));
  const negative = scaled < 0n;
  const absolute = negative ? -scaled : scaled;
  const rounded = (absolute / value.d) + ((absolute % value.d) * 2n >= value.d ? 1n : 0n);
  if (rounded > MAX_MINOR) throw new Error('Сумма превышает допустимый предел');
  return Number(negative ? -rounded : rounded);
}
