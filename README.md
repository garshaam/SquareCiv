# Square Civ

A browser territory game in the spirit of splix.io, with a culture percentage on every square and buildings you buy with gold.

Offline against bots:

```bash
npm install
npm run dev
```

Then open `http://localhost:5188` and choose **Play vs bots**. The dev server is pinned to that port so it does not collide with other local apps.

Online (two terminals). The game server defaults to port `9001`. Vite on `5188` proxies the WebSocket to it.

```bash
npm install
npm run server
```

```bash
npm run dev
```

Open `http://localhost:5188` in two browser windows. Create a lobby, share the 3-digit code, join, and start. Up to 10 players. The host can fill empty slots with bots.

Production, one port for the page and the WebSocket:

```bash
npm install
npm run build
npm run start
```

Open `http://localhost:9001`. Set `PORT` to change it. Hosting on EC2, including the auto-update timer, is in [`deploy/README.md`](deploy/README.md).

```bash
npm test
npm run build
```

## How to play

You are always moving. **WASD** or the **arrow keys** queue a turn that lands on the next grid line. An instant 180° reverse is ignored; turn through a corner instead.

- Land you already own is safe.
- Stepping outside leaves a trail. Crossing **your own trail** eliminates you. Crossing **someone else's trail** eliminates them.
- Return to your own land and the trail, plus every square it fully encloses, becomes yours. The map border is fatal.
- The edge of the arena is a wall. Touching it eliminates you.
- **R T Y / F G H** arms a building. Click tiles you own. **Esc** clears it. **P** pauses.
- Click a tile you own to read its culture breakdown. With a brush armed, that click also builds.

### Build hotkeys

Six buildings in a 3×2 grid. These keys never overlap movement:

| | | |
| --- | --- | --- |
| **R** Mint | **T** Trading Post | **Y** Fortress |
| **F** Base | **G** Camp | **H** Beacon |

Costs and magnitudes are in `src/config.ts`. Mint, trading post, base, and beacon scale up with the controlling culture on **that** tile (`effect = base × culture% / 100`). A camp scales the other way, so it is strongest at 0% culture. A fortress ignores culture. The build menu lists every effect at 0% and at 100%.

| Building | Role |
| --- | --- |
| Mint | +gold/s on this tile. Nothing at 0% culture, full rate at 100%. |
| Trading Post | +gold/s from adjacent neutral tiles; 2–3 neighbors pay faster than a mint |
| Fortress | Slows enemies on your land within 3 tiles. Each one multiplies their speed by 0.4, down to 10%. Costs 2000. Neutral tiles and enemy tiles are unchanged. |
| Base | +speed on your land. Nothing at 0% culture, full bonus at 100%. |
| Camp | +speed on neutral and enemy land. Full bonus at 0% culture, nothing at 100%. |
| Beacon | +gold per captured tile. Nothing at 0% culture, full payout at 100%. |

Replacing a building costs the full new price. Bots build on empty land they own.

## Culture

Every square stores a culture percent per player. The total on a square stays between 0% and 100%.

- A square gets `INITIAL_CONQUEST_CULTURE_PCT` (default **20%**) only the first time anyone owns it.
- Capturing a square that was owned before, including your own lost land, does not add culture. The percentages stay, and your share grows from whatever you already have, including 0%.
- While you hold a square, your share grows by `CULTURE_INCREMENT_PCT` (default **10%**) every `CULTURE_TICK_INTERVAL_MS` (default **60 seconds**). The HUD counts down to the next tick.
- If a gain would push the total over 100%, your new share is kept and the other cultures shrink in proportion.
- A tile's **border** is the de-jure owner's color. Its **fill** is whoever has the highest culture percent, brighter as that percent rises. Faint fill with no border is culture left after an elimination. Select a tile you own to read every player's exact percent.

Income from a tile is `BASE_INCOME_PER_TILE_PER_SECOND × culture% / 100`, plus whatever buildings apply. A thinly held tile earns little. A devoted one earns much more, and a mint, base, or beacon on it does too. A camp is the building that wants the thin tile.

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
- `src/main.ts` — input, HUD, build menu, lobby
- `src/net/` — lobby codes, snapshots, authoritative match
- `server/` — HTTP plus WebSocket on one port
- `deploy/` — EC2 service, update timer, and optional GitHub Action
- `tests/` — capture, culture, income, buildings, lobbies, and sync

Stack: TypeScript, Vite, and a single canvas. The multiplayer server uses the `ws` package. The simulation modules are shared with that server, so the client cannot grant itself gold or land by editing local state.
