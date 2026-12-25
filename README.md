# Square Civ

Browser territory game. One Node process serves the page and the multiplayer WebSocket. Offline **Play vs bots** and online lobbies with 3-digit codes both work from the same server.

Requires Node.js 24. The production host is Linux.

## Run it on your machine

Two terminals. Vite stays on port 5188 and proxies `/ws` to the game server.

```bash
npm install
npm run server
```

```bash
npm run dev
```

Open `http://localhost:5188`. The game server listens on `http://127.0.0.1:9001` unless `PORT` or `HOST` is set.

One process, after a build:

```bash
npm install
npm run build
npm run start
```

Open `http://127.0.0.1:9001`. `PORT` changes the port. `HOST` changes the bind address (default `127.0.0.1`).

```bash
npm test
curl -fsS http://127.0.0.1:9001/health
```

`/health` returns HTTP 200 and `ok` when the process is up.

## Hosting on deerdash

The version to host is `main`. The host unpacks that branch, runs `npm ci`, runs `npm run build`, and starts the game with `npm run start`. It sets `HOST`, `PORT`, `DATA_DIR`, and `NODE_ENV=production`. The server listens on `HOST` and `PORT`, answers `GET /health` with 200, and exits on `SIGTERM`.

The browser connects to the page's own address (`ws:` or `wss:` plus `location.host`). Matches live in memory. The process does not write files, including under `DATA_DIR`.

To try the same settings locally:

```bash
npm ci
npm run build
HOST=127.0.0.1 PORT=3000 UDP_PORT=10001 NODE_ENV=production DATA_DIR="$(mktemp -d)" node --run start
```

Then open `http://127.0.0.1:3000` and check `http://127.0.0.1:3000/health`.

## Config

- `server/index.ts` reads `HOST` (default `127.0.0.1`) and `PORT` (default `9001`).
- `vite.config.ts` pins the dev server to port 5188 and proxies `/ws` to `127.0.0.1:9001`. Preview is port 4188.
- `src/client/net.ts` opens the WebSocket at the current page host.

## Common issues

- Local `npm run dev` says port 5188 is taken: another Vite is still running. The port is pinned on purpose.
- Online play from `npm run dev` cannot connect: the game server is not running. Start it with `npm run server` before Vite.
- `npm ci` fails: use the lockfile from the commit you checked out.
- Production start fails with a missing `dist-server/index.js`: run `npm run build` first. The host does that before `start`.
