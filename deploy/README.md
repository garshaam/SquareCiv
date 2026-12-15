# Host Square Civ on EC2

One Node process serves the built client and the WebSocket game on the same port (`PORT`, default **8080**). A timer pulls `main` about once a minute and restarts only when there are new commits.

Replace `ubuntu` below if your SSH user is different. The game listens on `0.0.0.0` so a security-group rule can reach it.

## One-time setup

SSH into the instance, then:

```bash
sudo apt-get update
sudo apt-get install -y git curl ca-certificates
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
```

Amazon Linux uses `dnf` instead of `apt-get`. Install git, then Node.js 22 from NodeSource or from `dnf` if that package is 20 or newer (`node -v`).

```bash
sudo mkdir -p /opt/square-civ
sudo chown "$USER":"$USER" /opt/square-civ
git clone https://github.com/garshaam/SquareCiv.git /opt/square-civ
cd /opt/square-civ
npm ci
npm run build
```

If the repo is private, clone with a deploy key or an HTTPS token so `git fetch` works without a prompt. The timer runs `git fetch` later as the same user.

```bash
sudo cp deploy/square-civ.service /etc/systemd/system/square-civ.service
sudo cp deploy/square-civ-update.service /etc/systemd/system/square-civ-update.service
sudo cp deploy/square-civ-update.timer /etc/systemd/system/square-civ-update.timer
```

Edit the service files if the user or install path is not `ubuntu` and `/opt/square-civ`. The updater restarts the game through `systemctl`. Allow that without a password:

```bash
echo "$USER ALL=(root) NOPASSWD: /usr/bin/systemctl restart square-civ, /bin/systemctl restart square-civ" | sudo tee /etc/sudoers.d/square-civ
sudo chmod 440 /etc/sudoers.d/square-civ
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now square-civ
sudo systemctl enable --now square-civ-update.timer
```

Open TCP **8080** in the instance security group (source your IP, or `0.0.0.0/0` if the game is public). Then open `http://<instance-public-ip>:8080`.

## Logs

```bash
sudo journalctl -u square-civ -f
sudo journalctl -u square-civ-update.service -n 50 --no-pager
systemctl list-timers square-civ-update.timer
curl -fsS http://127.0.0.1:8080/health
```

`/health` returns `ok` when the process is up.

## What the timer does

`deploy/update.sh` fetches `origin/main`. If HEAD already matches, it exits without restarting. If there are new commits, it fast-forwards, runs `npm ci`, `npm run build`, and restarts `square-civ`.

Run it by hand anytime:

```bash
/opt/square-civ/deploy/update.sh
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
