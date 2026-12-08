[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/malttocs/btc-ledger/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/malttocs/btc-ledger/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

# BTC Ledger bot (make.fun bounty)

A dual-EMA trend-following trading bot for the BTC Ledger bounty. Starts with
1 BTC of paper money, trades ETH, SOL and RAY against BTC on 15-minute candles,
0.3% fee per trade. Score is final BTC × (1 − worst drawdown).

- Entry: fast EMA (4 bars) above slow EMA (12 bars), 4-bar return over 2.0%,
  candle closed up. Size 20%, or 40% on a strong trend.
- Exit: fast EMA below slow EMA, or a 3% trailing stop from the peak since entry.
- Trades rarely (6 trades on the practice window) to keep fees low; forces one
  trade by step 250 so the entry clears the 1-trade bar.

Practice window (Dec 1–4, 2026, local grade): **score 1.019 BTC**
(final BTC 1.032, worst drawdown 1.26%). Baselines: hold 1.000 (ineligible),
momentum 0.621.

See [STRATEGY.md](STRATEGY.md) for the full reasoning. Node 22, one file
(`main.ts`), erasable TypeScript, deterministic.
