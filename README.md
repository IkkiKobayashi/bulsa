# Bulsa

Adaptive personal expense and allowance ledger built for everyday Philippine spending. Uses zero external runtime dependencies: Node.js (`node:http`, `node:sqlite`), ES Modules, and a ruled Almanac-style interface.

## Features

- **First-open wallet setup:** Choose the accounts you actually use (`Cash`, `GCash`, `Maya e-wallet`, `MariBank`, `GoTyme`, `BPI`, `BDO`, `UnionBank`, `LandBank`) or add custom wallets with optional opening balances.
- **Optional multi-horizon budgets:** Leave all caps off for track-only mode, or turn on any mix of **Current budget pool**, **Daily cap**, **Weekly cap**, and **Monthly cap**.
- **Adaptive safe-to-spend pace:** Automatically spreads remaining weekly or monthly budget across the days left and previews how today's spending shifts tomorrow's pace.
- **Test a purchase simulator:** Check how a price affects today's allowance, future daily pace, and wallet balance before paying. Pause impulse buys into a **Kept in pocket** list.
- **Quick 1-line entry parser:** Log expenses, top-ups, transfers, fees, and splits in one line (for example `Sisig 85 gcash`, `Load 99 maribank`, `transfer 500 gotyme to gcash fee 15`, or `Printing 130 gcash split 65 Jomar`).
- **Real-world accounting:** Transfers count only the fee as spend, splits separate gross paid from personal net spend, recurring bills hold back cash until marked paid, and full wallet reconciliation is visible in **How it adds up**.
- **Local persistence & exports:** Stored locally in SQLite (`data/bulsa.sqlite`) with CSV export, JSON backup/import, undo-delete toast, and a built-in Polangui sample week toggle.

## Stack

- Runtime: Node.js `>=22.5.0` (ES Modules, `node:http`, `node:sqlite`)
- Frontend: Vanilla JavaScript, semantic HTML, custom CSS tokens (`Newsreader`, `Hanken Grotesk`, `IBM Plex Mono`)
- Testing: `node:test` and `node:assert`

## Run Locally

```bash
npm start
```

Open `http://localhost:4175`. On first launch, choose your wallets or select **Explore with sample week**.

## Run Tests

```bash
npm test
```

## License

Created by Michael Justin Surbano (`IkkiKobayashi`).
