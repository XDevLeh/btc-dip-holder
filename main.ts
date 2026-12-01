import { BPS, runBars, type OrderInput } from './vendor/makefun-bars.ts';

const MAX_SLIPPAGE_BPS = 500;
const DIP_ARM_BPS = 280n;
const REVERSAL_BPS = 25n;
const EARLY_TREND_BAR = 360;
const FALLBACK_BAR = 1180;
const TAKE_PROFIT_BAR = 1410;
const TAKE_PROFIT_BPS = 50n;

let count = 0;
let peak: bigint | null = null;
let trough: bigint | null = null;
let opening: bigint | null = null;
let previous: bigint | null = null;
let dipArmed = false;
let entered = false;
let scaled = false;
let tookProfit = false;

await runBars({
  onBatch(state) {
    if (state.warmingUp) return [];
    const symbol = state.hello.symbols[0]?.symbol;
    if (!symbol) return [];
    const close = state.close(symbol);
    if (close === null || close <= 0n) return [];

    count += 1;
    opening ??= close;
    peak = peak === null || close > peak ? close : peak;
    trough = trough === null || close < trough ? close : trough;
    const prior = previous;
    previous = close;

    const held = state.positions.get(symbol)?.qty ?? 0n;
    const minimum = BigInt(state.hello.fees.min_notional_quote_units);
    if (entered && !tookProfit && count >= TAKE_PROFIT_BAR && close === peak && held > 0n) {
      const part = held / 2n;
      const qty = part > 0n && state.value(symbol, part, close) >= minimum ? part : held;
      tookProfit = true;
      return [{ side: 'sell', symbol, qty, max_slippage_bps: MAX_SLIPPAGE_BPS } as OrderInput];
    }
    if (entered && scaled) return [];

    if (close * BPS <= peak * (BPS - DIP_ARM_BPS)) dipArmed = true;
    const reversed = close * BPS >= trough * (BPS + REVERSAL_BPS);
    const fallingFlush = dipArmed && close === trough && prior !== null && close * BPS <= prior * (BPS - 12n);
    const risingFallback = count >= EARLY_TREND_BAR && close * BPS >= opening! * (BPS + 90n) && close * BPS >= peak * (BPS - 35n);
    const lateFallback = count >= FALLBACK_BAR;

    let spend: bigint | null = null;
    if (!entered && fallingFlush) spend = state.cash / 2n;
    else if (!entered && dipArmed && reversed) spend = state.cash;
    else if (!entered && (risingFallback || lateFallback)) spend = state.cash;
    else if (entered && !scaled && dipArmed && reversed) spend = state.cash;
    else if (entered && !scaled && lateFallback) spend = state.cash;
    if (spend === null || spend < minimum) return [];

    const room = state.weightRoom(symbol);
    if (spend > room) spend = room;
    if (spend > state.cash) spend = state.cash;
    if (spend < minimum) return [];
    if (!entered) entered = true;
    else scaled = true;
    return [{ side: 'buy', symbol, notional_quote_units: spend, max_slippage_bps: MAX_SLIPPAGE_BPS } as OrderInput];
  },
});
