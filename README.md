# OL Gear Optimizer

A planner for **Overload Gear** in *NIKKE: Goddess of Victory*. Enter a character's current Overload lines and the lines you want, and it tells you:

- what to press next (Change Effects or Reroll Values), what to lock, and whether to keep or revert each result;
- how many Custom Modules and Custom Locks that will cost on average, and how many days with your Anomaly Interception income;
- for a whole character ("4 Elem, 4 ATK, 2 Ammo"), which piece should roll which line.

A Simulator lets you practise a plan with the real odds, or follow along live while rolling in game. A first-time tutorial walks you through everything (the ? button in the corner).

Everything is saved in your own browser. Use Export to keep a backup file.

Game rules and their sources are in [MECHANICS.md](MECHANICS.md). This is a fan-made tool, not affiliated with SHIFT UP or Level Infinite.

## Running it locally

```
npm install
npm run dev
```

`npm test` runs the tests, `npm run build` builds the site into `dist/`.
