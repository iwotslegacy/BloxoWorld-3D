# BloxoWorld 3D

A multiplayer globe-building and underground exploration game.

## Run locally
1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Run `npm start`.
4. Open http://localhost:3000 in multiple browser windows to test multiplayer.

## Deploy on Render
- Create a **Web Service** connected to this repository.
- Build command: `npm install`
- Start command: `npm start`
- Use a persistent disk mounted at `/opt/render/project/src/data` and set `DATA_DIR=/opt/render/project/src/data` to keep accounts and bases between deploys. Without a persistent disk, local JSON data may be reset on redeploy.

## Features
- Interactive 3D Earth globe with selectable build locations.
- Accounts, jobs, wallet, player-to-player transfers and global chat.
- Digging/mining with depth-based rarity and rare relic drops.
- Underground bases, vault upgrades, hidden locations and raid attempts.
- Player marketplace, quick-sell, inventory and leaderboards.

This is an early playable foundation. The game economy is virtual and does not connect to real money or external game servers.

## Owner account and moderation
Set these environment variables on Render (and locally when testing):
- `OWNER_USERNAME=iwotslegacy`
- `OWNER_PASSWORD=<a strong private password>`

The owner account is created automatically when the server starts if it does not exist. If it already exists, its password is refreshed from `OWNER_PASSWORD` on startup. Never commit the password to this repository.

After signing in as the owner, open **⚙ Owner** for timeout, ban/unban, set money, locate bases, change usernames, set/remove ranks, morph preview and RemoteSpy. Moderation actions are validated server-side. Morph as is a player-view preview (the game does not currently have 3D player avatars to physically transform).

The public world chat is visible to all logged-in players. Timed-out players cannot send chat messages; banned players cannot log in.
