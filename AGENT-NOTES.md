# Grace Kids BJJ — notes for agents

Read this first. Repo: `Dakota-DITS/bjj-kids-lesson-planner`, production branch `main`. Longer install notes are in `DEPLOY.md`.

## What it is

Kids BJJ lesson planner, coloring sheets, check-in, and waivers at https://bjj.bettrbook.com/. Hosted on CT 215 (`grace-bjj-planner`, 10.0.0.200).

## Layout and hosts

- Production checkout: `/srv/bjj-planner` (root-owned). Leave it root-owned; a `bjj` user pull fails Git's ownership check.
- Public: `/` and `/coloring/`. Teacher/admin app is under `/app/` (nginx `auth_request`). API is `bjj-planner.service` on `127.0.0.1:8766`; nginx proxies `/api/`.
- Server data is `/var/lib/bjj-planner/data.db` and `/var/lib/bjj-planner/sheets/` (not in the nginx root). Do not wipe or "clean up" that directory.
- Demo is a separate checkout and database: `/srv/bjj-planner-demo` on branch `cursor/demo-preview-c3e3`, published under `/demo/`. Demo pull must never touch production or `data.db`.
- The live nginx site at `/etc/nginx/sites-available/bjj` may not match `deploy/nginx-bjj.conf`. New location blocks need a manual edit and Dakota's go; do not reload nginx yourself.

## Auto-deploy (do not push without Dakota's go)

Root cron `/usr/local/bin/bjj-update` runs `git pull --ff-only` in `/srv/bjj-planner` every 15 minutes. A push to `main` updates production files. That script does **not** restart `bjj-planner`; a `server/` change may need a restart, and that also needs Dakota's go. The demo checkout pulls its own branch every 15 minutes and may restart `bjj-planner-demo` if `server/` changed. Never push `main` or the demo branch without Dakota's explicit go.

## Cheap checks

- `curl -s -o /dev/null -w "%{http_code}\n" https://bjj.bettrbook.com/` (expect 200)
- `curl -s -o /dev/null -w "%{http_code}\n" https://bjj.bettrbook.com/coloring/` (expect 200)
- `curl -s -o /dev/null -w "%{http_code}\n" https://bjj.bettrbook.com/.git/config` (expect 404)

Use curl, not screenshots, unless the change is visual.

## Don't

- Push to `main` or `cursor/demo-preview-c3e3`.
- Restart `bjj-planner`, touch `/var/lib/bjj-planner`, or edit nginx, DNS, or the Cloudflare tunnel without Dakota's go.
- Load QR or other vendor scripts from a CDN; they stay in `vendor/`.
