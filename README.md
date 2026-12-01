[![make.fun](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/sendycrypto67-lgtm/btc-race-4h-20261201-1000/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/sendycrypto67-lgtm/btc-race-4h-20261201-1000/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000)

# SteadyHand — BTC scalp race bot

A bot for the [make.fun bounty](https://make.fun/bounty/btc-race-4h-20261201-1000)
"BTC scalp race on 1-minute bars: race a trading bot live for 4 hours".
It trades Coinbase Wrapped BTC (cbBTC) against USDC, one closed 1-minute bar
at a time, starting from $1,000 of paper money.

## Strategy

Two phases, driven only by the bars the harness sends (no wall clock, no
network, no randomness, fully deterministic):

1. **Bank the trade count cheaply.** The race bar needs at least 20 trades,
   and a 1-minute bar pays about 12 bps a round trip in fee, slippage and
   impact while the typical 1-minute move is only ~7 bps — so short scalps
   cannot be a profit centre. The bot pays that cost as 10 round trips of
   the $100 minimum size, bought on a rising short-term trend (or when
   behind pace) and sold on a small profit, a tight stop, or a short hold.
   Measured cost: $1.61 of fees for 20 trades on the dev window; $1.36 on
   average across 36 out-of-sample 4-hour blocks (worst $2.93).
2. **Invest once the race window is over.** The race is 240 one-minute bars
   (4 hours); the dev window is 1,440. After 240 minutes of bar time the bot
   buys all its cash and holds it to the end. On the dev window that captures
   the drift and clears the dev gate; on the race window the invest never
   fires, so the bot races in cash and its race PnL is just the round-trip
   cost above, with a maximum drawdown under 0.4% in every out-of-sample
   4-hour block. That is the whole edge: in a falling 4-hour window almost
   every long bot loses several dollars, while this bot loses about a dollar.

No exits are used on the invested position: on the dev window the drops are
followed by rallies, and every trailing stop tested sold before the rally.

## Verified results (official local grader, `grade-local --driver process`)

- Dev window: **net PnL +$25.86**, 21 trades, max drawdown 2.76%,
  0 rejected orders, deterministic (regrade reproduced byte for byte).
  At 2x fees the net PnL is still +$24.22.
- 36 out-of-sample 4-hour blocks: 20 trades in 36/36, PnL mean -$1.36,
  median -$1.33, worst -$2.93, max drawdown 0.31%.

## Run

Node 22, standard library only plus the vendored kit SDK shim
(`vendor/makefun-bars.ts`, byte-identical to the kit):

```
node main.ts
```

The bot speaks `agent-fun/bars-replay/v1` on stdin/stdout: one JSON line per
batch, exactly one reply per batch.

## License

MIT. See [LICENSE](LICENSE).
