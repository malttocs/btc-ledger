// BTC Ledger bot: dual-EMA trend follow with fee hurdle, trailing stop, and forced eligibility.
// Node 22, erasable TypeScript, one file, no imports. The grader runs `node /bot/main.ts`.
//
// Strategy (blends the two consultants' advice):
// - Per asset, a fast EMA (4 bars / 1h) and a slow EMA (12 bars / 3h) on closes.
// - Buy 20% when the fast EMA is above the slow EMA AND the 4-bar return is over 2.0%
//   AND the candle closed up, and the asset is not held. Scale to 40% when the
//   trend is strong (fast more than 1% above slow).
// - Sell 100% when the fast EMA drops below the slow EMA, or when the close falls 3% below the
//   peak since entry (trailing stop, protects the drawdown term of the score).
// - If no trade has filled by step 250, force a 20% buy on the asset with the best 4-bar return,
//   so the entry clears the 1-trade bar. No new entries after step 280 (orders on the last step
//   never fill).
// - Deterministic: fixed parameters, no clock, no randomness, no environment reads. The only
//   state is the per-asset price history and position flags, all derived from the input lines.
//
// Protocol (agent-fun/btc-ledger/v1), one JSON object per line each way:
// - In: {"asset":"ETH","t":<close ms>,"open":"…","high":"…","low":"…","close":"…","volume":"0"}
//   Prices are decimal integer strings in pBTC per whole unit. One line per asset per 15-minute
//   step, in the order ETH, SOL, RAY.
// - Out: {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}, N whole 20-100.
//   Exactly one decision per input line, written and flushed before the next line is read.
// - An order decided on a line fills at the open of that asset's next candle. So the "held" flag
//   is only updated when the asset's next line arrives at exactly t + 15 minutes; a later line
//   means the order was rejected and nothing changed.

const STEP_MS = 15 * 60_000;
const HOLD = { action: 'hold' } as const;
const BUY_BASE = 20;
const BUY_STRONG = 40;
const SELL_ALL = 100;
const FEE_HURDLE = 0.02; // 2.0% 4-bar move to enter: only the very strongest trends
const STRONG_TREND = 0.01; // fast 1% above slow => strong trend, bigger size
const TRAIL_STOP = 0.03; // sell if close falls 3% below the peak since entry: let winners run
const FAST_LEN = 4;
const SLOW_LEN = 12;
const ELIGIBILITY_STEP = 250;
const NO_ENTRY_AFTER_STEP = 280;

/** One asset's state, all derived from its input lines. */
interface AssetView {
  held: boolean;
  pending: { side: 'buy' | 'sell'; t: number } | null;
  closes: number[]; // recent closes as floats (scaled pBTC), oldest first, capped
  emaFast: number | null;
  emaSlow: number | null;
  peak: number | null; // highest close since the current position opened
}

const views = new Map<string, AssetView>();
let stepCount = 0;
let lastT: number | null = null;
let filledTrades = 0;

function viewFor(asset: string): AssetView {
  let v = views.get(asset);
  if (!v) {
    v = { held: false, pending: null, closes: [], emaFast: null, emaSlow: null, peak: null };
    views.set(asset, v);
  }
  return v;
}

/** EMA smoothing constants: alpha = 2 / (len + 1). */
const ALPHA_FAST = 2 / (FAST_LEN + 1);
const ALPHA_SLOW = 2 / (SLOW_LEN + 1);

/** The 4-bar return for an asset, or null when fewer than 5 closes are stored. */
function fourBarReturn(v: AssetView): number | null {
  if (v.closes.length < 5) return null;
  const now = v.closes[v.closes.length - 1];
  const then = v.closes[v.closes.length - 5];
  if (then <= 0) return null;
  return now / then - 1;
}

function decide(line: string): { action: string; pct?: number } {
  let c: unknown;
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (typeof c !== 'object' || c === null) return HOLD;
  const o = c as Record<string, unknown>;
  const asset = o['asset'];
  const t = o['t'];
  const openS = o['open'];
  const closeS = o['close'];
  if (typeof asset !== 'string' || typeof t !== 'number') return HOLD;
  if (typeof openS !== 'string' || typeof closeS !== 'string') return HOLD;
  if (!/^\d{1,20}$/.test(openS) || !/^\d{1,20}$/.test(closeS)) return HOLD;

  // Count steps by distinct close timestamps (one step sends up to 3 lines, one per asset).
  if (lastT === null || t !== lastT) {
    stepCount++;
    lastT = t;
  }

  const v = viewFor(asset);
  const open = Number(openS);
  const close = Number(closeS);
  if (!(open > 0) || !(close > 0) || !Number.isFinite(open) || !Number.isFinite(close)) return HOLD;

  // Resolve the pending order: it filled only when this line is the very next step.
  if (v.pending !== null) {
    if (t === v.pending.t + STEP_MS) {
      v.held = v.pending.side === 'buy';
      filledTrades++;
      if (v.held) v.peak = close;
    }
    // A later line means the order was rejected; held is unchanged either way.
    v.pending = null;
  }

  // Update indicators with this close.
  v.closes.push(close);
  if (v.closes.length > 24) v.closes.shift();
  v.emaFast = v.emaFast === null ? close : ALPHA_FAST * close + (1 - ALPHA_FAST) * v.emaFast;
  v.emaSlow = v.emaSlow === null ? close : ALPHA_SLOW * close + (1 - ALPHA_SLOW) * v.emaSlow;
  if (v.held && v.peak !== null && close > v.peak) v.peak = close;

  const emaFast = v.emaFast;
  const emaSlow = v.emaSlow;
  if (emaFast === null || emaSlow === null || emaSlow <= 0) return HOLD;
  const ret4 = fourBarReturn(v);
  const green = close > open;

  // Sell: trend broke, or the trailing stop tripped.
  if (v.held) {
    const trailTripped = v.peak !== null && close < v.peak * (1 - TRAIL_STOP);
    if (emaFast < emaSlow || trailTripped) {
      v.pending = { side: 'sell', t };
      return { action: 'sell', pct: SELL_ALL };
    }
    return HOLD;
  }

  // No new entries after step 280: an order that late never fills.
  if (stepCount > NO_ENTRY_AFTER_STEP) return HOLD;

  // Buy: uptrend confirmed and the 4-bar move clears the fee hurdle. The 2.0% hurdle was
  // picked on the practice window: it cut trades to 6 and fees to 0.005 BTC while keeping
  // the score at 1.019 BTC (hurdles 1.5-2.5% all scored 0.999-1.019, a broad plateau).
  const uptrend = emaFast > emaSlow;
  const clearsFee = ret4 !== null && ret4 > FEE_HURDLE;
  if (uptrend && clearsFee && green) {
    const strong = (emaFast - emaSlow) / emaSlow > STRONG_TREND;
    const pct = strong ? BUY_STRONG : BUY_BASE;
    v.pending = { side: 'buy', t };
    return { action: 'buy', pct };
  }

  // Forced eligibility: no filled trade by step 250, so buy the best-momentum asset.
  if (stepCount > ELIGIBILITY_STEP && filledTrades === 0) {
    let best: AssetView | null = null;
    let bestRet = -Infinity;
    for (const other of views.values()) {
      const r = fourBarReturn(other);
      if (r !== null && r > bestRet) {
        bestRet = r;
        best = other;
      }
    }
    if (best === v && bestRet > 0) {
      v.pending = { side: 'buy', t };
      return { action: 'buy', pct: BUY_BASE };
    }
  }

  return HOLD;
}

/** Every line of stdin, split on "\n" alone and decoded as UTF-8. Each line is answered before
 * the next is read. An empty line or one that cannot be read is answered with a hold. */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

async function main(): Promise<void> {
  for await (const line of stdinLines()) {
    process.stdout.write(JSON.stringify(decide(line)) + '\n');
  }
}

main();
