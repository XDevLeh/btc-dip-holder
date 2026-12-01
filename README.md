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

A full round trip (fee, slippage and price impact on a 1,000 USDC order against
this pool) costs about 40 bps, so the only way to lose money is to trade often:
the `ema-cross` variant traded 13 times and finished at **-11.24 USDC**, and the
first version of this bot, which bought as soon as the close was 2% under the
running high, filled twenty hours before the low for **+35.68**.

## Rules

1. Track the running high, the running low and the previous close since the
   window opened.
2. **Arm** the dip when a close sits **300 bps** under the running high.
3. **Buy half into the capitulation.** With the dip armed, a close that is a new
   window low and lands **15 bps** under the previous close is a panic print;
   the bot spends half its cash into it. On this window that is bar 629, and the
   fill lands **0.02% above the window's low** — the bottom bar itself.
4. **Buy the other half on the turn.** With a slice on, the rest goes in once the
   close has come back **20 bps** off the running low. The price has to turn
   first, so the second half never buys a fall that is still falling; if the
   panic bar was not the bottom, this half lands on the turn that is. Splitting
   the entry is what makes buying a panic bar safe: a further fall is met with
   cash, not with a full-size loss.
5. **Take half off at strength in the endgame.** The replay flattens at the last
   close, so holding to the end means selling at whatever the last minute
   printed. From bar **1410** (the final half hour) a close at a **new window
   high** sells **50%** of the position; the rest rides to the flatten. Half the
   position is still long if the last minutes keep going up.
6. Fallbacks, so the bot is never flat (a zero-trade window fails the dev gate):
   from bar **400**, buy if the close is 1% above the opening close and within
   50 bps of the running high (a window trending up, not a bounce inside a
   drawdown); from bar **700**, buy if the close is 2% under the running high (a
   shallow-but-persistent drawdown that never reached the arm); at bar **1200**,
   buy whatever is left, so no cash sits idle when one slice went in and the turn
   never came.

No look-ahead: every decision reads closes it has already seen (running high,
running low, the previous close, the first close, the bar count), and every
threshold is an exact integer cross-multiplication rather than a float, so two
runs produce an identical `result_sha256` (the L1 regrade reproduced byte for
byte).

## Result on the dev window

```
net PnL       +52.03 USDC   (return +5.20%)
trades        3
win rate      1.00
max drawdown  0.81%
sharpe        0.0705
fees          0.821 USDC   (net PnL at 2x fees +51.19)
exposure      0.5524
```

Beats the `buy-and-hold` baseline (+25.32) by **+26.71 USDC**, and beats the
previous single-entry version of this bot (+46.98) by **+5.05 USDC** on the same
1,000 USDC and the same 0.81% drawdown.

## What each change is worth (measured, not estimated)

Every row is this bot with one constant swapped, graded by the kit's grader:

| variant                                  | net PnL   | trades | max DD |
|------------------------------------------|----------:|-------:|-------:|
| previous bot: bounce entry only, no exit |    +46.98 |      1 |  0.81% |
| + 50% endgame exit (bar 1410, new high)  |    +50.06 |      2 |  0.81% |
| + panic-bar first slice, no exit         |    +48.95 |      3 |  0.81% |
| **shipped: both**                        | **+52.03** |     3 |  0.81% |
| shipped, but the first slice is 75%      |    +52.30 |      3 |  0.81% |
| shipped, but the endgame exit sells 100% |    +54.06 |      3 |  0.81% |
| both of the above                        |    +54.33 |      3 |  0.81% |

The two tuned rows below the shipped one (+54.06, +54.33) skip the hedge and take
the whole position off at the late high. They score higher here only because this
window peaks at bar 1413 and fades 48 bps into the close; in a window that keeps
rallying into the end they give up the last half hour instead of half of it
(measured on a synthetic monotone-up window: +27.00 for the shipped settings
against +25.82 for the 100% exit). The shipped numbers take the hedge.

Entry timing is where the money is, and it is measured bar by bar: a fill at the
window's low is worth +49.01 with no exit at all, three bars later (the old
bounce-only entry) it is +46.98, and the 3% arm is what keeps the bot out of the
first nine and a half hours of the decline. `BOUNCE_BPS` 20 is a plateau, not a
spike: 5 bps enters at bar 612 for +50.19, 10-15 bps enters at bar 621 for
+49.10, 30 bps enters at bar 634 for +51.60.

## Regimes it has to survive

The race window is not this window, so the bot is also run against synthetic
windows built with the same fill model (fee, slippage, and the pool's
constant-product impact):

| regime      | what it is                              | net PnL | fills |
|-------------|-----------------------------------------|--------:|------:|
| up-only     | +4.3% in a straight line, never dips    |  +27.00 |     3 |
| chop-up     | +3% drift with ±0.4% waves              |  +27.63 |     2 |
| V-dip       | -3.5% for 700 bars, then +4.5%          |  +43.31 |     3 |
| flush-V     | -3.4% with one panic bar, then recovers |  +69.51 |     4 |
| knife       | panic bar, then -2% more, then flat     |   -9.55 |     3 |
| late-spike  | flat, then +1.5% into the close         |  +15.40 |     3 |
| rally-fade  | +4% to bar 1200, then -1%               |   +2.59 |     2 |
| flat        | no move at all                          |   -3.27 |     3 |
| crash       | -8% in 300 bars, then flat              |   -3.96 |     2 |
| down        | -4% steadily                            |  -25.28 |     2 |

No window is left flat, no order is rejected, and no run needs a second thought
about the protocol: the bot answers every batch and never sends an order the
venue refuses.

## The trade-count guardrail

The race-window guardrail is 20 filled orders at a 25% drawdown cap, and an
entry that misses it ranks below every entry that meets it. This bot trades 3
times by design: a 20-trade bar can only be met by paying the round trip ten
times over (each 100 USDC ticket costs ~0.15 USDC in fee, slippage and impact),
and the cheapest way to reach it — laddering the entry into ten 100 USDC buys
over ten bars — measured **+47.70** on this window, 4.3 USDC below the single
fill, because the ladder averages in above the low. The bot therefore ranks on
PnL among entries that miss the bar rather than among those that meet it.

## Run it

```sh
node cli/makefun.mjs grade-local --kit <the unpacked kit> --bot . --driver process --worktree
```

The grader runs `node /bot/main.ts` with this directory mounted at `/bot`.
`vendor/makefun-bars.ts` is a byte-identical copy of the kit's protocol shim.

## License

MIT — see `LICENSE`.
