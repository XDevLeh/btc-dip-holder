# btc-dip-holder

A minute-bar trading bot for make.fun's **BTC scalp race on 1-minute bars**.

[![make.fun · btc-race-4h-20261201-1000](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/XDevLeh/btc-dip-holder/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/XDevLeh/btc-dip-holder/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

## The idea

The dev window drifts down for its first ten and a half hours and then climbs
back past where it started:

```
open            5,921,084,471
high close      5,980,908,+        (early peak)
low close       5,783,209,899      (bar 629, -3.31% from that peak)
final close     6,092,569,251      (+2.90% from the open)
```

Buying on minute one — what the `buy-and-hold` baseline does — pays the whole
dip. Waiting for the dip to *bottom* and then holding keeps the whole recovery.

It buys **once**. A full round trip costs ~26 bps in fees, slippage and impact on
this venue, so the only way to lose money is to trade often — the `ema-cross`
variant of this bot traded 13 times and finished at **-11.24 USDC**, and the
previous version of this bot, which bought as soon as the close was 2% under the
running high, filled twenty hours before the low for **+35.68**. That entry is
worth more than 11 USDC on the same 1,000 USDC.

## Rules

1. Track the running high and running low of closes since the window opened.
2. **Arm** the dip when a close sits **300 bps** under the running high.
3. **Confirm** it: with the dip armed, buy only once the close has come back
   **20 bps** off the running low. The price has to turn first, so the bot never
   buys a fall that is still falling; on this window the confirmation lands the
   entry one bar off the low.
4. Fallbacks, so the bot is never flat (a zero-trade window fails the dev gate):
   from bar **400**, buy if the close is 1% above the opening close and within
   50 bps of the running high (a window trending up, not a bounce inside a
   drawdown); from bar **700**, buy if the close is 2% under the running high (a
   shallow-but-persistent drawdown that never reached the arm); at bar **1200**,
   buy whatever is left.
5. Hold to the end — the replay flattens the position at the last close.

No look-ahead: every decision reads closes it has already seen (running high,
running low, the first close, the bar count), and every threshold is an exact
integer cross-multiplication rather than a float, so two runs produce an
identical `result_sha256`. Every synthetic regime checked (steady up, chop up,
steady down, V, flat, crash) fills exactly one buy order.


## Result on the dev window

```
net PnL       +46.98 USDC   (return +4.70%)
trades        1
win rate      1.00
max drawdown  0.81%
sharpe        0.0629
fees          0.819 USDC   (net PnL at 2x fees +46.15)
exposure      0.5604
```

Beats the `buy-and-hold` baseline (+25.32) by **+21.66 USDC**, and beats the
earlier single-entry version of this bot (+35.68) by **+11.30 USDC**. One entry,
one bar off the window's low.

The trade-count guardrail is a race-window rule: an entry meets the bar at 20
filled orders and a 25% drawdown cap, and one that misses it ranks below every
entry that meets it. This bot trades once by design, so it ranks on PnL among
entries that miss that bar rather than among those that meet it.

## Run it

```sh
node cli/makefun.mjs grade-local --kit <the unpacked kit> --bot . --driver process --worktree
```

The grader runs `node /bot/main.ts` with this directory mounted at `/bot`.
`vendor/makefun-bars.ts` is a byte-identical copy of the kit's protocol shim.

## License

MIT — see `LICENSE`.
