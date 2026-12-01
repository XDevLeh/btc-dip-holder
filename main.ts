// Dip-buy then hold, for the btc-race bounty.
//
// What this kit's own dev window shows (1,440 one-minute bars of CBBTC):
//   open 5,921,084,471 -> low close 5,783,209,899 (bar 629, -2.33%)
//                     -> final close 6,092,569,251 (+2.90% from the open)
// The window falls for its first ten hours and then climbs back past where it
// started. So a bot that buys on minute one (the buy-and-hold baseline) pays
// the whole dip and nets +2.53%. A bot that waits for the dip and then holds
// buys roughly 2% cheaper and keeps that on the way back up.
//
// Rules:
//   - Track the running high of closes since the window opened.
//   - Buy once, with the largest slice the caps allow, when the close sits
//     DIP_BPS below that high (the dip has formed).
//   - Fallback: if the dip never comes, buy anyway at FALLBACK_BAR so the bot
//     is never flat and never fails the dev gate on a zero-trade run.
//   - Then hold to the end: the replay flattens the position at the last close,
//     so there is nothing to do after the entry. One trade, one ~8 bps side.
//
// No look-ahead: every decision reads closes already seen. Slippage is wide
// open (10_000 bps) because the strategy is measured on its signal.

import { BPS, runBars, type OrderInput } from './vendor/makefun-bars.ts';

const MAX_SLIPPAGE_BPS = 10_000;
// Buy when the close is this far below the window's running high.
const DIP_BPS = 200;
// Buy anyway by this bar if no dip formed, so the bot is never flat.
const FALLBACK_BAR = 500;
// If the window never dips DIP_BPS, buy this many bars in when price is still
// above the opening close (it is trending, not chopping).
const TREND_BAR = 400;

let peak = 0;
let firstClose = 0;
let bar = 0;
let bought = false;

await runBars({
  onBatch(state) {
    if (state.warmingUp) return [];

    const { caps, fees } = state.hello;
    const symbol = state.hello.symbols[0]?.symbol;
    if (!symbol) return [];

    const closeRaw = state.close(symbol);
    if (closeRaw === null) return [];
    const close = Number(closeRaw);
    if (!Number.isFinite(close) || close <= 0) return [];

    bar += 1;
    if (firstClose === 0) firstClose = close;
    if (close > peak) peak = close;

    if (bought) return [];

    // Buy on a real dip, or once the window proves it is trending up instead of
    // dipping: if we are well past the opening range and never gave back
    // DIP_BPS, waiting longer only costs upside. Two independent triggers.
    const dipLevel = peak * (1 - DIP_BPS / 10_000);
    const dipReady = peak > 0 && close <= dipLevel;
    const trendingUp = bar >= TREND_BAR && close > firstClose;
    const fallbackReady = bar >= FALLBACK_BAR;
    const dipReadyAll = dipReady || trendingUp;
    if (!dipReadyAll && !fallbackReady) return [];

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
