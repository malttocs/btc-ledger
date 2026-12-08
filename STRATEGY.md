# BTC Ledger — Strategy

## The bot
A dual-EMA trend follower with a fee hurdle, a trailing stop, and a forced
eligibility trade. One file (`main.ts`), Node 22, erasable TypeScript, standard
library only. Deterministic: fixed parameters, no clock, no randomness, no
environment reads. Every decision comes from the input lines alone.

## How it decides (per asset: ETH, SOL, RAY)
- It keeps a fast EMA (4 bars / 1 hour) and a slow EMA (12 bars / 3 hours) on
  closes, plus the last few closes for a 4-bar return, and the peak close since
  the current position opened.
- **Buy** when the fast EMA is above the slow EMA AND the 4-bar return is over
  2.0% AND the candle closed up, and the asset is not held. Size is 20% of total
  holdings, or 40% when the trend is strong (fast EMA more than 1% above slow).
- **Sell 100%** when the fast EMA drops below the slow EMA, or when the close
  falls 3% below the peak since entry (trailing stop).
- **Eligibility:** if no trade has filled by step 250, it forces a 20% buy on the
  asset with the best 4-bar return, so the entry clears the 1-trade bar.
- **No new entries after step 280** — an order that late never fills.

## Why this shape
- The house momentum baseline (buy every up candle, sell every down candle) lost
  badly on the practice window (score 0.621 BTC): 440 trades, 0.232 BTC in fees.
  Fees are the leak, so the bot trades rarely and only on confirmed moves.
- The 2.0% 4-bar hurdle is the main filter: it clears the 0.6% round-trip fee
  several times over and keeps the bot out of chop. On the practice window it
  produced just 6 trades and 0.005 BTC in fees.
- The trailing stop protects the drawdown term of the score (score = final BTC ×
  (1 − worst drawdown)): a position is never allowed to give back more than ~3%
  from its peak.
- Position size stays small (20–40%) because the final window (Dec 11–14) is
  unknown — it could be up, down, or choppy — and a big position in a down market
  hurts the score more than the same size helps in an up market (the drawdown
  penalty is multiplicative).
- In a down or choppy final window the filters keep the bot mostly in BTC, near
  a 1.0 score, and the forced eligibility trade guarantees it clears the bar.

## Practice window result (Dec 1–4, 2026, graded locally)
- Score **1.019 BTC** (final BTC 1.032, worst drawdown 1.26%, 6 trades).
- Baselines on the same window: hold 1.000 BTC (0 trades, ineligible),
  momentum 0.621 BTC (440 trades).

## Risks
- The final window is a different 72 hours. A strategy tuned to the practice
  uptrend may not repeat. The parameters sit in the middle of a broad plateau
  (hurdles 1.5–2.5% all scored 0.999–1.019), not on a sharp peak, which is some
  protection against overfitting — but there is no guarantee.
- The score depends on crypto prices nobody can predict. This is a disciplined
  trend-following entry, not a forecast.
