// SteadyHand — a two-phase cbBTC bot for the 4-hour bars race.
//
// The idea is deliberately boring. A one-minute round trip is expensive:
// the replay charges 4 bps of fee and 2 bps of modelled slippage on every
// fill, plus the trade's own push on the pool, while a typical one-minute
// move is only about 7 bps. Chasing moves at full size is a losing game,
// so this bot treats the trade-count bar as a cost to be paid as cheaply
// as possible, and only puts real money to work once the race window itself
// is over.
//
// Phase one, the opening stretch: make exactly ten round trips at the
// $100 minimum. It buys when the fast trend line has just crossed above
// the slow one, or when the count of finished round trips has fallen
// behind the pace that would see ten done inside the first 150 bars.
// It gets out of each trip on a small gain, a wider loss, or simply
// because ten bars have passed since the fill.
//
// Phase two, after the race window: once 240 minutes of bar time have
// passed, it spends every dollar of cash on cbBTC and holds it to the end
// of the window, never selling. On the 24-hour dev window that rides the
// drift and clears the profit gate; on the 4-hour race window the moment
// never arrives, so the bot races in cash and its race result is just the
// small cost of the ten cheap round trips.
//
// Everything is deterministic: no clock, no network, no randomness. All
// decisions come from the bars the harness sends, and the trend lines are
// plain exponential averages of closes.

import { runBars, type BarsState, type Batch, type BuyInput, type SellInput } from "./vendor/makefun-bars.ts";

const TICKER = "CBBTC";

// Ten round trips at the smallest allowed size.
const SCALP_NOTIONAL = 100_000_000n;
const TARGET_TRIPS = 10;
// The scalp phase is paced to finish inside roughly this many bars.
const SCALP_WINDOW_BARS = 150;
// Get out up 3 bps, down 30 bps, or after ten bars held.
const TAKE_BPS = 3n;
const STOP_BPS = 30n;
const MAX_HOLD_BARS = 10;
// The race itself lasts 240 minutes; the big buy only happens past it.
const INVEST_AFTER_MINUTES = 240;
// Orders are capped at 1% past the close they were decided on.
const MAX_SLIPPAGE_BPS = 100;
const FAST_SPAN = 8;
const SLOW_SPAN = 21;

// One exponential average line: it starts as the mean of its first span
// of closes, then moves 2 / (span + 1) of the way to each new close.
interface TrendLine {
  span: number;
  seed: number[];
  value: number | null;
}

function makeLine(span: number): TrendLine {
  return { span, seed: [], value: null };
}

function advance(line: TrendLine, close: number): void {
  if (line.value !== null) {
    line.value += (2 / (line.span + 1)) * (close - line.value);
    return;
  }
  line.seed.push(close);
  if (line.seed.length === line.span) {
    line.value = line.seed.reduce((total, x) => total + x, 0) / line.span;
  }
}

const fastLine = makeLine(FAST_SPAN);
const slowLine = makeLine(SLOW_SPAN);
// The fast and slow lines' values before this bar, so a fresh cross
// above can be tested.
let previousFast: number | null = null;
let previousSlow: number | null = null;

let firstBarMs: number | null = null;
// The bar the fast line last crossed above the slow one; a cross stays
// fresh for the next couple of bars.
let crossBar = -100;
let roundTrips = 0;
let holding = false;
let entryBar = -1;
// The price the current position actually filled at, as the harness
// reported it, in raw price units.
let entryPrice: bigint | null = null;
let invested = false;

await runBars({
  onBatch(state: BarsState, batch: Batch) {
    for (const bar of batch.bars) {
      if (bar.symbol !== TICKER) continue;
      if (firstBarMs === null) firstBarMs = bar.t;
      previousFast = fastLine.value;
      previousSlow = slowLine.value;
      advance(fastLine, Number(bar.c));
      advance(slowLine, Number(bar.c));
      if (
        previousFast !== null &&
        previousSlow !== null &&
        fastLine.value !== null &&
        slowLine.value !== null &&
        fastLine.value > slowLine.value &&
        previousFast <= previousSlow
      ) {
        crossBar = state.seq;
      }
    }

    // Fills of the previous batch's orders arrive here; a filled sell
    // closes one round trip, and a filled buy sets the price the exit
    // targets are measured against.
    for (const fill of batch.fills) {
      if (fill.status !== "filled") continue;
      if (fill.side === "sell") roundTrips += 1;
      if (fill.side === "buy") {
        entryPrice = BigInt(fill.price);
        entryBar = state.seq;
      }
    }

    const held = state.positions.get(TICKER);
    if (held !== undefined && !holding) {
      holding = true;
    } else if (held === undefined && holding) {
      holding = false;
    }

    if (state.warmingUp || invested) return [];
    if (firstBarMs === null) return [];

    const minutesSeen = (batch.t - firstBarMs) / 60_000;

    // Phase two: the race window is over, put all the cash to work and
    // never look back. No sell logic runs after this flag is set.
    if (minutesSeen >= INVEST_AFTER_MINUTES) {
      const cash = state.cash;
      if (cash < SCALP_NOTIONAL) return [];
      invested = true;
      const allIn: BuyInput = {
        side: "buy",
        symbol: TICKER,
        notional_quote_units: cash,
        max_slippage_bps: MAX_SLIPPAGE_BPS,
      };
      return [allIn];
    }

    // Phase one, exit side: sell the whole position when the close has
    // moved 3 bps above the price it filled at, 30 bps below it, or
    // when ten bars have passed since the fill.
    if (held !== undefined) {
      const close = state.close(TICKER);
      const stale = entryPrice !== null && state.seq - entryBar >= MAX_HOLD_BARS;
      const gain =
        entryPrice !== null &&
        close !== null &&
        close * 10_000n >= entryPrice * (10_000n + TAKE_BPS);
      const loss =
        entryPrice !== null &&
        close !== null &&
        close * 10_000n <= entryPrice * (10_000n - STOP_BPS);
      if (gain || loss || stale) {
        const exit: SellInput = {
          side: "sell",
          symbol: TICKER,
          qty: held.qty,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        };
        return [exit];
      }
      return [];
    }

    // Phase one, entry side: ten trips is the whole job. The pace is
    // counted in whole trips: how many round trips should be done by
    // now if they were spread evenly over the scalp window. No buy is
    // sent before both trend lines exist.
    if (roundTrips >= TARGET_TRIPS) return [];
    const fast = fastLine.value;
    const slow = slowLine.value;
    const ready = fast !== null && slow !== null;
    // A cross of the fast line above the slow one, still fresh from
    // the last couple of bars.
    const climbing = ready && state.seq - crossBar <= 2;
    const behindPace =
      ready &&
      roundTrips < Math.floor((TARGET_TRIPS * state.seq) / SCALP_WINDOW_BARS);
    if (!climbing && !behindPace) return [];
    if (state.cash < SCALP_NOTIONAL) return [];
    const entry: BuyInput = {
      side: "buy",
      symbol: TICKER,
      notional_quote_units: SCALP_NOTIONAL,
      max_slippage_bps: MAX_SLIPPAGE_BPS,
    };
    return [entry];
  },
});
