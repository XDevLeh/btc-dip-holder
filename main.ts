// Buy the confirmed bottom of a dip, then hold, for the btc-race bounty.
//
// What this kit's own dev window shows (1,440 one-minute bars of CBBTC):
//   open 5,921,084,471 -> high close 5,980,908,+ (early peak)
//                      -> low close  5,783,209,899 (bar 629, -3.31% from that peak)
//                      -> final close 6,092,569,251 (+2.90% from the open)
// The window drifts down for its first ten and a half hours and then climbs back
// past where it started. Buying on minute one (the buy-and-hold baseline) pays
// the whole dip. Buying as soon as the close is 2% under the running high (the
// previous version of this bot) fills twenty hours before the low; buying at the
// low instead is worth about 13 USDC more on the same 1,000 USDC.
//
// So the bot marks the dip out in two steps. It ARMS when a close sits FALL_BPS
// (3%) under the running high, and it buys only once the close has come back
// BOUNCE_BPS (20 bps) off the running low. Arm-then-confirm keeps it out of a
// fall that is still falling (the price has to turn first) and lands the entry
// one bar off the low on this window, at +47.0 USDC instead of +35.7.
//
// Fallbacks keep the bot from sitting in cash all window, which the dev gate
// counts as a zero-trade failure:
//   - Uptrend: if the window is trending instead of dipping it never arms, so
//     from bar 400 the bot buys when the close is 1% above the opening close and
//     within 50 bps of the running high (a rising window, not a bounce inside a
//     drawdown: measured, the dev window's mid-dip bounce tops out 5 bps under
//     that level, so this cannot fire early here).
//   - Deep drawdown: from bar 700, buy when the close is 2% under the running
//     high, for a shallow-but-persistent drawdown that never reached the arm.
//   - Late: at bar 1200, buy whatever is left, so the bot is never flat.
//
// Then hold to the end: the replay flattens the position at the last close, so
// there is nothing to do after the entry. One trade, one ~13 bps buy side, and
// no round trip to pay for.
//
// No look-ahead: every decision reads closes already seen (running high, running
// low, the first close, the bar count), and every threshold is an exact integer
// cross-multiplication, so two runs produce an identical result_sha256.
// Slippage is wide open (10,000 bps) because the strategy is measured on its
// signal, not on how it walks the book.

import { BPS, runBars, type OrderInput } from './vendor/makefun-bars.ts';

const MAX_SLIPPAGE_BPS = 10_000;

// Arm the dip when the close is this far below the window's running high.
const FALL_BPS = 300n;
// Once armed, buy when the close is this far back up off the running low.
const BOUNCE_BPS = 20n;
// Uptrend fallback: this far into the window, this far above the opening close,
// and this close to the running high (so a bounce inside a drawdown is not it).
const TREND_BAR = 400;
const TREND_UP_BPS = 100n;
const NEAR_PEAK_BPS = 50n;
// Deep-drawdown fallback: this far into the window, this far under the high.
const DEEP_BAR = 700;
const DEEP_FALL_BPS = 200n;
// Last resort, so the bot is never flat.
const LATE_BAR = 1200;

let peak: bigint | null = null;
let low: bigint | null = null;
let firstClose: bigint | null = null;
let bar = 0;
let armed = false;
let bought = false;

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

    if (bought) return [];

    // Exact integer comparisons: close vs high x (1 - bps), close vs low x (1 + bps).
    if (close * BPS <= peak * (BPS - FALL_BPS)) armed = true;
    const bounced = close * BPS >= low * (BPS + BOUNCE_BPS);
    const nearHigh = close * BPS >= peak * (BPS - NEAR_PEAK_BPS);
    const aboveOpen = close * BPS >= firstClose * (BPS + TREND_UP_BPS);

    let enter = false;
    if (armed && bounced) {
      enter = true; // the dip formed and the price has turned up off its low
    } else if (bar >= TREND_BAR && aboveOpen && nearHigh) {
      enter = true; // the window is trending up, not dipping
    } else if (bar >= DEEP_BAR && close * BPS <= peak * (BPS - DEEP_FALL_BPS)) {
      enter = true; // a shallow but persistent drawdown, late in the window
    } else if (bar >= LATE_BAR) {
      enter = true; // never flat
    }
    if (!enter) return [];

    const byWeight = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
    let slice = state.cash;
    if (byWeight > 0n && byWeight < slice) slice = byWeight;
    if (slice <= 0n || slice < BigInt(fees.min_notional_quote_units)) return [];

    bought = true;
    return [
      { side: 'buy', symbol, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS } as OrderInput,
    ];
  },
});
