# Square Civ

A browser territory game in the spirit of splix.io, with a culture percentage on every square and buildings whose strength grows with that culture.

```bash
npm install
npm run dev
```

Then open `http://localhost:5188`. The dev server is pinned to that port so it does not collide with other local apps. `npm run preview` serves the production build on port `4188`.

```bash
npm test        # simulation tests
npm run build   # typecheck and production bundle
```

## How to play

You are always moving. **WASD** or the **arrow keys** queue a turn that lands on the next grid line. An instant 180° reverse is ignored; turn through a corner instead.

- Land you already own is safe.
- Stepping outside leaves a trail. Crossing **your own trail** eliminates you. Crossing **someone else's trail** eliminates them.
- Return to your own land and the trail, plus every square it fully encloses, becomes yours. The map border is fatal.
- The edge of the arena is a wall. Touching it eliminates you.
- Press a build key to arm a brush, then click tiles you own. **Esc**, or a click on land you do not own, clears the brush. **P** pauses.
- Click a tile you own to read its culture breakdown. With a brush armed, that click also builds.

### Build hotkeys

Six buildings in a 3×2 grid. These keys never overlap movement:

| | | |
| --- | --- | --- |
| **R** Mint | **T** Trading Post | **Y** Academy |
| **F** Monument | **G** Fortress | **H** Beacon |

Costs and magnitudes are in `src/config.ts`. Every building effect is multiplied by the controlling culture on **that** tile (`effect = base × culture% / 100`).

| Building | Role |
| --- | --- |
| Mint | Gold per second on this tile |
| Trading Post | Gold per second for each adjacent neutral tile |
| Academy | Culture each minute on owned tiles in radius 2 |
| Monument | Converts foreign culture on owned tiles in radius 2 |
| Fortress | Move speed on your land (stacks, then caps) |
| Beacon | Gold per tile when a loop closes |

Replacing a building costs the full new price. Bots build on empty land they own.

## Culture

Every square stores a culture percent per player. The total on a square stays between 0% and 100%.

- Unconquered squares (no history) start the new owner at `INITIAL_CONQUEST_CULTURE_PCT` (default **20%**).
- While you hold a square, your share grows by `CULTURE_INCREMENT_PCT` (default **10%**) every `CULTURE_TICK_INTERVAL_MS` (default **60 seconds**). The HUD counts down to the next tick.
- If a gain or a conquest would push the total over 100%, your new share is kept and older cultures shrink in proportion. History is not wiped.
- Taking a square that already has culture **adds** the initial percent on top of that history, then rebalances if needed.
- A tile's **border** is the de-jure owner's color. Its **fill** is whoever has the highest culture percent, brighter as that percent rises. Faint fill with no border is culture left after an elimination. Select a tile you own to read every player's exact percent.

Income from a tile is `BASE_INCOME_PER_TILE_PER_SECOND × culture% / 100`, plus whatever buildings apply. A thinly held tile earns little; a devoted one earns much more, and the buildings on it do too.

## Elimination and respawn

Dying releases your territory and removes buildings on it. Culture percents stay on those squares. You keep `DEATH_MONEY_KEPT` of your gold (and at least `RESPAWN_MONEY_FLOOR`), then respawn on a fresh block after `RESPAWN_DELAY_MS` if a clear square exists. If it does not, you wait. When only one player is alive and nobody else can spawn, the match ends.

Until you press a direction you stay inside your new home. In that home state, and during the short calm after spawn, other players can eliminate you by running into you, and you cannot eliminate them.

Bots expand, close loops, and occasionally build. They have their own colors and names.

## Tuning

All of the numbers above, plus the grid size, move speed, bot count, and building stats, live in [`src/config.ts`](src/config.ts). Lower `CULTURE_TICK_INTERVAL_MS` if you want culture to climb faster while you are learning the map.

## Project layout

- `src/config.ts` — tunable rules
- `src/game/capture.ts` — flood-fill enclosure
- `src/game/culture.ts` — conquest, growth, conversion
- `src/game/economy.ts` — culture-scaled income
- `src/game/buildings.ts` — placement and scaled effects
- `src/game/engine.ts` — movement, combat, respawn
- `src/game/ai.ts` — bot raids
- `src/render/` — canvas drawing
- `src/main.ts` — input, HUD, build menu
- `tests/` — capture, culture, income, buildings, and a short simulated match

Stack: TypeScript, Vite, and a single canvas. No runtime dependencies.
