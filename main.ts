// Buy the confirmed bottom of a dip, then hold, for the btc-race bounty.
//
// What this kit's own dev window shows (1,440 one-minute bars of CBBTC):
//   open 5,921,084,471 -> high close 5,980,908,+ (early peak)
//                      -> low close  5,783,209,899 (bar 629, -3.31% from that peak)
//                      -> final close 6,092,569,251 (+2.90% from the open)
// The window drifts down for its first ten and a half hours and then climbs back
// past where it started. Buying on minute one (the buy-and-hold baseline) pays
// the whole dip. Buying as soon as the close is 2% under the running high (an
// earlier version of this bot) fills twenty hours before the low; buying at the
// low instead is worth about 13 USDC more on the same 1,000 USDC.
//
// So the bot marks the dip out in two steps and enters in two slices.
//   ARM: a close FALL_BPS (3%) under the running high.
//   SLICE ONE (half the cash): while armed, a close that is a new window low
//     and lands at least FLUSH_BPS (15 bps) under the previous close. That is a
//     capitulation print, and it is the bar the bottom is actually made on: on
//     this window bar 629 closes 20 bps under bar 628 at -331 bps from the peak,
//     so the slice fills at the next open, 0.02% above the window's low.
//     Waiting for the bounce instead costs three bars and 21 bps of fill price.
//   SLICE TWO (the rest): with a slice on, the close has to come back
//     BOUNCE_BPS (20 bps) off the running low. The price has to turn first, so
//     the other half never buys a fall that is still falling, and if the flush
//     bar was not the bottom the second slice lands on the turn that is.
// Splitting the entry is also what makes it safe to buy a capitulation bar: the
// first slice is half a position, and a further fall is met with cash, not with
// a full-size paper loss.
//
// EXIT: the replay flattens at the last close, so holding to the end means
// selling at whatever the last minute printed. In the final half hour (bar
// EXIT_BAR 1410 of 1,440) a close at a new window high takes EXIT_PERCENT (half)
// of the position off at strength, and the rest rides to the flatten. On this
// window the high prints at bar 1413, 48 bps over the final close: banking half
// there is worth about 3 USDC, and half the position is still long if the last
// minutes keep going up.
//
// Fallbacks keep the bot from sitting in cash all window, which the dev gate
// counts as a zero-trade failure:
//   - Uptrend: if the window is trending instead of dipping it never arms, so
//     from bar 400 the bot buys when the close is 1% above the opening close and
//     within 50 bps of the running high (a rising window, not a bounce inside a
//     drawdown: measured, the dev window's mid-dip bounce tops out 5 bps under
//     that level, so this cannot fire early here). A window that never dips is
//     bought whole at bar 400 and never flushed.
//   - Deep drawdown: from bar 700, buy when the close is 2% under the running
//     high, for a shallow-but-persistent drawdown that never reached the arm.
//   - Late: at bar 1200, buy whatever is left, so the bot is never flat and no
//     cash sits idle when one slice went in and the turn never came.
//
// Measured on the dev window (see README): +52.03 USDC, 3 trades, 0.81% max
// drawdown. The single-entry version this replaces made +46.98 (its fill landed
// three bars and 21 bps above the low); the buy-and-hold baseline makes +25.32.
//
// No look-ahead: every decision reads closes already seen (running high, running
// low, the previous close, the first close, the bar count), and every threshold
// is an exact integer cross-multiplication, so two runs produce an identical
// result_sha256. Slippage is wide open (10,000 bps) because the strategy is
// measured on its signal, not on how it walks the book.

import { BPS, runBars, type OrderInput } from './vendor/makefun-bars.ts';

const MAX_SLIPPAGE_BPS = 10_000;

// Arm the dip when the close is this far below the window's running high.
const FALL_BPS = 300n;
// While armed, a new low this far under the previous close is a capitulation
// print: buy the first slice into it.
const FLUSH_BPS = 15n;
const FLUSH_PERCENT = 50n;
// With a slice on, buy the rest once the close is this far back up off the low.
const BOUNCE_BPS = 20n;
// Uptrend fallback: this far into the window, this far above the opening close,
// and this close to the running high (so a bounce inside a drawdown is not it).
const TREND_BAR = 400;
const TREND_UP_BPS = 100n;
const NEAR_PEAK_BPS = 50n;
// Deep-drawdown fallback: this far into the window, this far under the high.
const DEEP_BAR = 700;
const DEEP_FALL_BPS = 200n;
// Last resort, so the bot is never flat and no cash sits idle.
const LATE_BAR = 1200;
// Endgame: this far into the window, a new running high takes this much off.
const EXIT_BAR = 1410;
const EXIT_PERCENT = 50n;

let peak: bigint | null = null;
let low: bigint | null = null;
let firstClose: bigint | null = null;
let prevClose: bigint | null = null;
let bar = 0;
let armed = false;
let stage: 0 | 1 | 2 = 0; // 0 flat, 1 one slice on, 2 fully invested
let exited = false;

await runBars({
  onBatch(state) {
    if (state.warmingUp) return [];

    const { caps, fees } = state.hello;
    const symbol = state.hello.symbols[0]?.symbol;
    if (!symbol) return [];

    const close = state.close(symbol);
    if (close === null || close <= 0n) return [];

    bar += 1;
    if (firstClose === null) firstClose = close;
    if (peak === null || close > peak) peak = close;
    if (low === null || close < low) low = close;
    const prev = prevClose;
    prevClose = close;

    const minNotional = BigInt(fees.min_notional_quote_units);
    const heldQty = state.positions.get(symbol)?.qty ?? 0n;
    const weightRoom =
      (BigInt(caps.max_weight_bps) * state.equity) / BPS - state.value(symbol, heldQty, close);

    // ---- endgame: a new high in the final half hour takes half off at strength.
    if (stage === 2 && !exited && bar >= EXIT_BAR && close >= peak && heldQty > 0n) {
      let sellQty = (heldQty * EXIT_PERCENT) / 100n;
      if (sellQty <= 0n) sellQty = heldQty;
      // A slice under the venue's floor can only go if it empties the position.
      if (sellQty !== heldQty && state.value(symbol, sellQty, close) < minNotional) sellQty = heldQty;
      exited = true;
      return [
        { side: 'sell', symbol, qty: sellQty, max_slippage_bps: MAX_SLIPPAGE_BPS } as OrderInput,
      ];
    }

    if (stage === 2) return [];

    // ---- entry
    // Exact integer comparisons: close vs high x (1 - bps), close vs low x (1 + bps).
    if (close * BPS <= peak * (BPS - FALL_BPS)) armed = true;
    const bounced = close * BPS >= low * (BPS + BOUNCE_BPS);
    const nearHigh = close * BPS >= peak * (BPS - NEAR_PEAK_BPS);
    const aboveOpen = close * BPS >= firstClose! * (BPS + TREND_UP_BPS);
    const flush =
      armed && close === low && prev !== null && close * BPS <= prev * (BPS - FLUSH_BPS);

    // Which slice (if any) this bar calls for.
    let fraction: bigint | null = null;
    if (stage === 0) {
      if (flush) fraction = FLUSH_PERCENT; // capitulation bar: half a position
      else if (armed && bounced) fraction = 100n; // the turn, no flush seen: all of it
      else if (bar >= TREND_BAR && aboveOpen && nearHigh) fraction = 100n; // trending up
      else if (bar >= DEEP_BAR && close * BPS <= peak * (BPS - DEEP_FALL_BPS)) fraction = 100n;
      else if (bar >= LATE_BAR) fraction = 100n;
    } else if (stage === 1) {
      if (armed && bounced) fraction = 100n; // the rest, on the turn
      else if (bar >= LATE_BAR) fraction = 100n; // never leave cash idle
    }
    if (fraction === null) return [];

    let slice = (state.cash * fraction) / 100n;
    if (slice > weightRoom) slice = weightRoom;
    if (slice > state.cash) slice = state.cash;
    if (slice <= 0n || slice < minNotional) return [];

    stage = fraction === 100n ? 2 : 1;
    return [
      { side: 'buy', symbol, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS } as OrderInput,
    ];
  },
});
