# btc-minute-reversal

[![make.fun · btc-race-4h-20261201-1000](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/XDevLeh/btc-dip-holder/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/XDevLeh/btc-dip-holder/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

A deterministic, long-only minute-bar bot for the make.fun CBBTC/USDC replay. It starts with 1,000 USDC, reads only completed bars, and submits orders for the following bar's open.

## Strategy

The bot tracks running peak and trough, the opening close, and the previous close using integer arithmetic. After a 2.8% drawdown from the observed peak, it waits for evidence of exhaustion: either a fresh low on a down-flush (deploying half the cash) or a 25-bps rebound from the running trough (deploying available cash). A remaining cash balance can be deployed after the recovery confirmation or at the late-window fallback.

For a window that rises instead of dipping, a fallback enters after bar 360 when price is at least 0.9% above the opening close and within 35 bps of the observed peak. A final time-based entry at bar 1180 prevents staying entirely in cash. The bot may take half the position off at a new high after bar 1410, then lets remaining inventory be flattened by the replay.

Orders use a 500-bps maximum slippage bound, the venue's minimum notional, and the current position-weight cap. The thresholds are deterministic integer cross-multiplications; all signals depend only on bars already delivered. No clock, randomness, or future-bar data is used.

## Replay costs

The kit models 4 bps venue fees per fill, 4 bps pool swap fee, 2 bps modeled slippage, and size-dependent pool impact. A round trip of a 1,000 USDC position is approximately 26 bps at the stated pool depth, so frequent trading can erase small directional gains.

## Local grading

```sh
node cli/makefun.mjs grade-local --kit <kit-directory> --bot <repository> --driver process --worktree
```

The grader runs the bot twice on the frozen 1,440-bar development window and checks that the action logs are deterministic.

Latest local process-driver result on the development window:

```
net PnL       +48.979120 USDC
trades        3
max drawdown  0.8115553%
fees          0.819760 USDC
rejected      0
```

The action log reproduced byte for byte on regrade. The 20-trade race-window guardrail was not met; the dev gate is based on net PnL, which is positive.

## License

MIT — see `LICENSE`.
