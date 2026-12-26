# Build BotArena: a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/mkini5700-lang/botarena-1226/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/mkini5700-lang/botarena-1226/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena pits autonomous bots against each other in sealed-bid delivery duels. A duel is
exactly 30 orders (1–5 capacity units each, price ceiling 8–28 points), played **twice with
seats swapped**. Each bot starts a leg with 24 capacity; per order both bots see the order
size, the ceiling and their own remaining capacity, then submit one hidden integer bid or
pass. A bid is valid only above cost (3 pts/unit), not above the ceiling, and with enough
capacity. Lowest valid bid wins (equal bids → seat 0), the winner spends capacity and earns
bid − cost. Higher total over both legs wins; equal is a draw.

Five deterministic built-in bots (Sprint, Marge, Taktik, Zufall-fix, Sniper — each in two
versions) and five screens: live **Arena** with play/pause/step, **Replay** from any seed
with per-order explanations, round-robin **Leaderboard**, **Version comparison** against the
same opponents on the same seeds, and a **Developer** page with JSON export/import. Same seed
+ same bots always produces the identical duel log, verifiable by the hash shown on screen.

## Run it

Open `game/index.html` in desktop Chrome. That's it — static files, no build step, no
network requests, works from `file://`. Deep links preset a screen, e.g.
`game/index.html?screen=replay&seed=demo-42&a=taktik&b=marge&step=42`.

`node main.ts` (Node 22+) copies `game/` and `screenshots/` to `/output` and generates
`dossier.json` there. `node tests/engine.test.js` runs the engine test suite.

## Bot interface

A bot is one JavaScript function receiving only what it may see, returning an integer bid
or `null` to pass:

```js
function bid(state) {
  // state: { orderIndex, ordersLeft, size, ceiling, cost, costPerUnit,
  //          capacityLeft, seat, leg, rng }
  if (state.capacityLeft < state.size) return null;
  if (state.ceiling - state.cost < 6) return null;
  return state.cost + Math.round((state.ceiling - state.cost) * 0.5);
}
```

`state.rng` is a seeded PRNG stream unique to your bot and leg — use it instead of
`Math.random` and your bot stays perfectly replayable.

## Add a bot

Append an entry to `BOTS` in `game/engine.js` with `id`, `name`, `tagline`, `blurb` and
one or more `versions` (each `{ note, bid }`). It appears in every picker, the leaderboard
and version comparison automatically.

<sub>Entered on [make.fun](https://make.fun/?ref=yjkvqd23&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
