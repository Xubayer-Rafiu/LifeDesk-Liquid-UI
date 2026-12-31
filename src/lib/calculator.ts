/**
 * Pure decimal-safe arithmetic for Standard Calculator (no eval)
 * and Cash-Out Charge Calculator (strictly independent of Money Management).
 */

function stripFloatNoise(val: number): number {
  if (!Number.isFinite(val)) return val;
  return Number.parseFloat(val.toPrecision(12));
}

export function evaluateExpression(raw: string): { ok: true; value: number; formatted: string } | { ok: false; error: string } {
  const expr = raw.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '').trim();
  if (!expr) return { ok: false, error: 'Empty expression' };

  // Tokenize numbers, operators, parentheses, and trailing %
  const tokens: string[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = '';
      let dots = 0;
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        if (expr[i] === '.') dots++;
        if (dots > 1) return { ok: false, error: 'Invalid decimal number' };
        num += expr[i++];
      }
      tokens.push(num);
      continue;
    }
    if ('+-*/()%'.includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }
    return { ok: false, error: 'Unsupported character' };
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parsePrimary = (): number => {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end');
    if (tok === '(') {
      consume();
      const val = parseAddSub();
      if (consume() !== ')') throw new Error('Unmatched parenthesis');
      return val;
    }
    if (tok === '-') {
      consume();
      return -parsePrimary();
    }
    if (tok === '+') {
      consume();
      return parsePrimary();
    }
    const n = Number(consume());
    if (!Number.isFinite(n)) throw new Error('Invalid number');
    return n;
  };

  const parsePostfix = (): number => {
    let val = parsePrimary();
    while (peek() === '%') {
      consume();
      val = stripFloatNoise(val / 100);
    }
    return val;
  };

  const parseMulDiv = (): number => {
    let left = parsePostfix();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parsePostfix();
      if (op === '*') {
        left = stripFloatNoise(left * right);
      } else {
        if (right === 0) throw new Error('Cannot divide by zero');
        left = stripFloatNoise(left / right);
      }
    }
    return left;
  };

  const parseAddSub = (): number => {
    let left = parseMulDiv();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseMulDiv();
      left = op === '+' ? stripFloatNoise(left + right) : stripFloatNoise(left - right);
    }
    return left;
  };

  try {
    const value = stripFloatNoise(parseAddSub());
    if (pos !== tokens.length) return { ok: false, error: 'Invalid expression' };
    if (!Number.isFinite(value)) return { ok: false, error: 'Cannot divide by zero' };
    const formatted = Number.isInteger(value)
      ? value.toLocaleString('en-US')
      : String(value);
    return { ok: true, value, formatted };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Calculation error' };
  }
}

// --- Cash-Out Charge Calculator ---
export type CashOutChargeMode = 'per_1000' | 'percent';
export type CashOutFeeRule = 'proportional' | 'per_started_1000';
export type CashOutRounding = 'exact' | 'floor_1' | 'floor_10' | 'floor_100' | 'floor_500' | 'floor_1000';

export interface CashOutConfig {
  availableBalance: number;
  chargeMode: CashOutChargeMode;
  chargeValue: number; // Either BDT per 1000 or percentage (e.g. 1.395)
  feeRule: CashOutFeeRule;
  minimumFee: number;
  rounding: CashOutRounding;
  incrementUnit: number; // 0 = no custom increment, otherwise e.g. 10, 50, 100, 500
}

export interface CashOutResult {
  availableBalance: number;
  cashOutAmount: number;
  estimatedCharge: number;
  totalDeducted: number;
  remainingBalance: number;
  effectiveRatePercent: number;
  formulaText: string;
}

function roundPaisa(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function floorPaisa(n: number): number {
  return Math.floor(n * 100 + 1e-9) / 100;
}

function computeFee(amount: number, rate: number, feeRule: CashOutFeeRule, minFee: number): number {
  if (amount <= 0) return 0;
  const rawFee =
    feeRule === 'per_started_1000'
      ? Math.ceil(amount / 1000) * (rate * 1000)
      : amount * rate;
  return roundPaisa(Math.max(minFee, rawFee));
}

function getEffectiveStep(rounding: CashOutRounding, incrementUnit: number): number {
  if (incrementUnit > 0) return incrementUnit;
  switch (rounding) {
    case 'floor_1':
      return 1;
    case 'floor_10':
      return 10;
    case 'floor_100':
      return 100;
    case 'floor_500':
      return 500;
    case 'floor_1000':
      return 1000;
    default:
      return 0;
  }
}

export function calculateCashOut(config: CashOutConfig): CashOutResult {
  const available = Math.max(0, roundPaisa(Number(config.availableBalance) || 0));
  const chargeVal = Math.max(0, Number(config.chargeValue) || 0);
  const minFee = Math.max(0, roundPaisa(Number(config.minimumFee) || 0));
  const rate = config.chargeMode === 'per_1000' ? chargeVal / 1000 : chargeVal / 100;
  const effectiveRatePercent = stripFloatNoise(rate * 100);
  const step = getEffectiveStep(config.rounding, Number(config.incrementUnit) || 0);

  if (available <= 0) {
    return {
      availableBalance: 0,
      cashOutAmount: 0,
      estimatedCharge: 0,
      totalDeducted: 0,
      remainingBalance: 0,
      effectiveRatePercent,
      formulaText: 'Enter an available balance greater than 0 to calculate.',
    };
  }

  let candidate = 0;

  if (config.feeRule === 'per_started_1000') {
    const feePer1000 = roundPaisa(rate * 1000);
    // Find maximum withdrawal where amount + max(minFee, ceil(amount/1000)*feePer1000) <= available
    const maxChunks = feePer1000 > 0 ? Math.floor(available / (1000 + feePer1000)) + 2 : Math.ceil(available / 1000) + 1;
    for (let k = Math.max(1, maxChunks); k >= 1; k--) {
      const feeForK = roundPaisa(Math.max(minFee, k * feePer1000));
      const maxForK = Math.min(k * 1000, floorPaisa(available - feeForK));
      if (maxForK <= 0) continue;
      const adjusted = step > 0 ? Math.floor(maxForK / step + 1e-9) * step : maxForK;
      if (adjusted > 0 && adjusted > (k - 1) * 1000 && roundPaisa(adjusted + feeForK) <= available + 1e-9) {
        candidate = adjusted;
        break;
      }
      if (adjusted > 0 && roundPaisa(adjusted + computeFee(adjusted, rate, config.feeRule, minFee)) <= available + 1e-9) {
        candidate = Math.max(candidate, adjusted);
      }
    }
  } else {
    // Proportional fee: Amount * (1 + rate) <= available
    candidate = floorPaisa(available / (1 + rate));

    // Apply minimum fee constraint if fee at candidate is below minimumFee
    if (minFee > 0 && roundPaisa(candidate * rate) < minFee) {
      candidate = Math.max(0, floorPaisa(available - minFee));
    }

    if (step > 0) {
      candidate = Math.floor(candidate / step + 1e-9) * step;
    }

    // Safety decrement in case rounding pushed total over available balance
    const dec = step > 0 ? step : 0.01;
    let guard = 0;
    while (candidate > 0 && guard++ < 100) {
      const fee = computeFee(candidate, rate, config.feeRule, minFee);
      if (roundPaisa(candidate + fee) <= available + 1e-9) break;
      candidate = Math.max(0, roundPaisa(candidate - dec));
    }
  }

  const estimatedCharge = candidate > 0 ? computeFee(candidate, rate, config.feeRule, minFee) : 0;
  const totalDeducted = roundPaisa(candidate + estimatedCharge);
  const remainingBalance = Math.max(0, roundPaisa(available - totalDeducted));

  const rateDesc =
    config.chargeMode === 'per_1000'
      ? `৳${chargeVal} / ৳1,000 (${effectiveRatePercent}%)`
      : `${chargeVal}%`;

  const formulaText =
    config.feeRule === 'per_started_1000'
      ? `Fee = ceil(Cash-Out / 1,000) × ৳${roundPaisa(rate * 1000)}${minFee > 0 ? ` (min ৳${minFee})` : ''}${step > 0 ? ` · Rounded down to ৳${step}` : ''}`
      : `Max Cash-Out = Available Balance ÷ (1 + ${rate.toFixed(6)}) = ৳${available} ÷ ${(1 + rate).toFixed(6)} [${rateDesc}]${minFee > 0 ? ` · Min fee ৳${minFee}` : ''}${step > 0 ? ` · Rounded down to ৳${step}` : ''}`;

  return {
    availableBalance: available,
    cashOutAmount: roundPaisa(candidate),
    estimatedCharge,
    totalDeducted,
    remainingBalance,
    effectiveRatePercent,
    formulaText,
  };
}
