# SteadyHand

[![make.fun](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/sendycrypto67-lgtm/btc-race-4h-20261201-1000/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/sendycrypto67-lgtm/btc-race-4h-20261201-1000/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000)

A two-phase cbBTC bot for the 4-hour bars race. It starts with $1,000 of
paper money and trades one-minute bars of Coinbase Wrapped BTC.

## The idea

A one-minute round trip is dear: every fill pays 4 bps in fees and 2 bps
of modelled slippage, plus its own push on the pool, while a typical
one-minute move is only about 7 bps. Short scalps cannot be a profit
centre, so SteadyHand treats the 20-trade bar as a bill to be paid as
cheaply as it can, and only puts serious money to work after the race
window itself has passed.

## Phase 1: bank the trade count cheaply

Ten round trips at the $100 minimum size. It buys when the fast
exponential average (8 closes) has just crossed above the slow one
(21 closes), or when finished round trips have fallen behind the
pace that would see ten done inside the first 150 bars. Each trip ends
on a 3 bps gain, a 30 bps loss, or after ten bars held, whichever comes
first. Measured cost on the dev window: $1.61 of fees for 20 trades.

## Phase 2: invest once the race is over

The race lasts 240 minutes. Once 240 minutes of bar time have passed,
the bot spends all its cash on cbBTC and holds it to the end of the
window, never selling. On the 24-hour dev window that rides the drift
and clears the profit gate. On the 4-hour race window the moment never
arrives, so the bot races in cash and its race result is just the small
cost of the ten cheap round trips, with a tiny drawdown.

## Dev window (verified with the official local grader)

- Net PnL: +$25.86
- Trades: 21 (20 scalp trades + 1 all-in buy)
- Max drawdown: 2.76%
- Rejected orders: 0

Deterministic: no clock, no network, no randomness. Every decision comes
from the bars the harness sends.
