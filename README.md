# Square Civ

One Node process serves the page and the multiplayer WebSocket. Production listens on port **9001**. There is no separate web server.

Node.js 20 or newer. The EC2 steps below install Node 22.

## Run it on your machine

```bash
npm install
npm run server
```

```bash
npm run dev
```

The game server is `http://127.0.0.1:9001`. Vite is `http://localhost:5188` and proxies `/ws` to that server. Port 5188 is fixed so it does not collide with other local apps.

Production, one port for the page and the socket:

```bash
npm install
npm run build
npm run start
```

Open `http://localhost:9001`. `PORT` changes the port. `HOST` changes the bind address (default `0.0.0.0`).

```bash
npm test
curl -fsS http://127.0.0.1:9001/health
```

`/health` returns `ok` when the process is up.

## AWS EC2 setup (Ubuntu)

- Name: whatever you like
- OS: Ubuntu 64-bit (x86)
- Type: a small instance is enough
- Key pair: create or pick one, and keep the private key
- Network: allow SSH from your IP. Add a custom TCP rule for port **9001**
- Storage: the default small volume is enough

This game does not use Nginx, so ports 80 and 443 are not required.

### Security group ports

- **22** (SSH), opened only to your IP
- **9001** (game), custom TCP. Use your IP while you are testing, or `0.0.0.0/0` if anyone should be able to open the game

### Login

SSH in as `ubuntu`. On Windows, PuTTY or `ssh -i your-key.pem ubuntu@<public-ip>` both work.

```bash
ssh -i your-key.pem ubuntu@<public-ip>
```

## Install dependencies

```bash
sudo apt-get update
sudo apt-get install -y git curl ca-certificates
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v
npm -v
```

Amazon Linux uses `dnf` instead of `apt-get`. Install git, then Node.js 22 from NodeSource, or from `dnf` if that package is 20 or newer.

## Clone the repo

If the repo is private, use a deploy key or a personal access token. The update timer later runs `git fetch` as this same user, so the credential has to work without a prompt.

```bash
sudo mkdir -p /opt/square-civ
sudo chown "$USER":"$USER" /opt/square-civ
git clone https://github.com/garshaam/SquareCiv.git /opt/square-civ
cd /opt/square-civ
npm ci
npm run build
```

## Install the service and the update timer

The service runs the built server. The timer checks `origin/main` about once a minute and restarts only when there are new commits.

```bash
sudo cp deploy/square-civ.service /etc/systemd/system/square-civ.service
sudo cp deploy/square-civ-update.service /etc/systemd/system/square-civ-update.service
sudo cp deploy/square-civ-update.timer /etc/systemd/system/square-civ-update.timer
```

Edit those files first if the user is not `ubuntu` or the checkout is not `/opt/square-civ`.

The updater restarts the game through `systemctl`. Allow that without a password:

```bash
echo "$USER ALL=(root) NOPASSWD: /usr/bin/systemctl restart square-civ, /bin/systemctl restart square-civ" | sudo tee /etc/sudoers.d/square-civ
sudo chmod 440 /etc/sudoers.d/square-civ
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now square-civ
sudo systemctl enable --now square-civ-update.timer
```

Open `http://<instance-public-ip>:9001`.

## Update the server

The timer does this for you. To do it by hand:

```bash
cd /opt/square-civ
deploy/update.sh
```

`deploy/update.sh` fetches `origin/main`. If HEAD already matches, it exits and does not restart. If there are new commits, it fast-forwards, runs `npm ci`, runs `npm run build`, and restarts `square-civ`.

`BRANCH` and `SERVICE_NAME` override the defaults (`main` and `square-civ`).

## Logs

```bash
sudo journalctl -u square-civ -f
sudo journalctl -u square-civ-update.service -n 50 --no-pager
systemctl list-timers square-civ-update.timer
curl -fsS http://127.0.0.1:9001/health
```

## Optional: deploy on push with GitHub Actions

The timer is enough. `.github/workflows/deploy.yml` is an alternative that SSHs in and runs the same script on every push to `main`. It does nothing until you add these repository secrets:

| Secret | Example |
| --- | --- |
| `DEPLOY_HOST` | EC2 public IP or DNS |
| `DEPLOY_USER` | `ubuntu` |
| `DEPLOY_SSH_KEY` | Private key that can SSH in |
| `DEPLOY_PORT` | `22` (optional) |

The instance still needs git credentials, because the script pulls `main` rather than copying files from the runner. You can also run the workflow by hand from the Actions tab (`workflow_dispatch`).

## Config files

- `server/index.ts` reads `PORT` (default 9001) and `HOST` (default `0.0.0.0`).
- `vite.config.ts` pins the dev server to port 5188 and proxies `/ws` to `127.0.0.1:9001`. Preview is port 4188.
- `deploy/square-civ.service` is the systemd unit. It sets `PORT=9001` and `NODE_ENV=production`, and starts `node dist-server/index.js`.
- `deploy/square-civ-update.service` runs `deploy/update.sh` once.
- `deploy/square-civ-update.timer` starts that unit about a minute after boot and about once a minute after that.
- `deploy/update.sh` fast-forwards `main`, installs, builds, and restarts the service.
- `.github/workflows/deploy.yml` is the optional SSH deploy. It skips itself when the secrets above are missing.

## Common issues

- The page does not load from outside the instance: open TCP **9001** in the security group. Ports 80 and 443 are not the game.
- `/health` fails on the box: `sudo systemctl status square-civ` and `sudo journalctl -u square-civ -n 80 --no-pager`. A missing `dist-server/index.js` means `npm run build` has not been run in `/opt/square-civ`.
- The timer builds but the live process stays on the old commit: the sudoers rule is missing, so `systemctl restart` was refused. Check `journalctl -u square-civ-update.service`.
- `git fetch` in the timer asks for a password or fails: the `ubuntu` user has no non-interactive credential. Add a deploy key or store a token for that user.
- Port 9001 is already in use: `sudo lsof -i :9001`, then stop the other process or change `PORT` in `deploy/square-civ.service` and run `sudo systemctl daemon-reload && sudo systemctl restart square-civ`.
- Local `npm run dev` says port 5188 is taken: another Vite is still running. The port is pinned on purpose.
- Online play from `npm run dev` cannot connect: the game server is not running. Start it with `npm run server` before Vite. Vite only proxies `/ws` to port 9001.
- `npm ci` fails: use the lockfile from the commit you checked out. Do not mix `npm install` on the server with a half-updated tree.
