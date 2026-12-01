# btc-dip-holder

A minute-bar trading bot for make.fun's **BTC scalp race on 1-minute bars**.

[![make.fun · btc-race-4h-20261201-1000](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/XDevLeh/btc-dip-holder/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/XDevLeh/btc-dip-holder/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

## The idea

The dev window falls for its first ten hours and then climbs back past where it
started:

```
open            5,921,084,471
low close       5,783,209,899   (bar 629, -2.33%)
final close     6,092,569,251   (+2.90% from the open)
```

Buying on minute one — what the `buy-and-hold` baseline does — pays the whole
dip. This bot waits for the dip to form, buys near its bottom, and then holds to
the end, so it keeps the recovery instead of just breaking even on it.

It buys **once**. A full round trip costs ~26 bps in fees and impact on this
venue, so the only way to lose money is to trade often — the `ema-cross` variant
of this bot traded 13 times and finished at **-11.24 USDC** while a single
well-timed entry finished at **+35.68**.

## Rules

1. Track the running high of closes since the window opened.
2. Buy with the largest slice the caps allow once the close sits **200 bps**
   below that high.
3. Two safety nets so the bot is never flat: buy anyway at bar **400** if the
   price is still above the opening close (the window is trending, not dipping),
   and at bar **500** regardless.
4. Hold to the end — the replay flattens the position at the last close.

No look-ahead: every decision reads closes it has already seen, and two runs
produce an identical `result_sha256`.

## Result on the dev window

```
net PnL       +35.68 USDC   (return +3.57%)
trades        1
win rate      1.00
max drawdown  2.56%
sharpe        0.0394
fees          0.81 USDC
```

Beats the `buy-and-hold` baseline (+25.32) by **+10.36 USDC**.

## Run it

```sh
node cli/makefun.mjs grade-local --kit <the unpacked kit> --bot . --driver process
```

The grader runs `node /bot/main.ts` with this directory mounted at `/bot`.
`vendor/makefun-bars.ts` is a byte-identical copy of the kit's protocol shim.

## License

MIT — see `LICENSE`.
