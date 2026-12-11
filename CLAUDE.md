# CLAUDE.md

PetFriend Stores video machine: Shopify products → Egyptian Arabic 9:16 Reels → "ريلز" Drive folder → the user's own Apps Script posts them.

**Start every new session by reading `HANDOFF.md`**: decisions, what's tested and untested, and the next tasks.

## Commands

- `npm install`: Node 22.19+ and FFmpeg required
- `npm run sample`: render the template with sample data (no keys); output `out/sample/video.mp4`
- `npm run dry`: full run without uploading (needs `.env`)
- `npm start`: full run with upload
- `npx hyperframes lint out/sample`: check the composition after editing `template/index.html`

After any template change, run `npm run sample` and look at frames (`ffmpeg -ss <t> -i out/sample/video.mp4 -frames:v 1 f.jpg`) before saying it's done.

## Rules

- Prices and offers come only from Shopify; AI text must contain no prices (`src/checks.js` enforces this).
- Health claims only from `data/claims.json`.
- Don't rewrite the user's posting Apps Script; it isn't in this repo.
- Keep it a fixed workflow (no agent loops) unless the user asks.
- Never commit `.env`, keys or `data/history.json`.
- Reply to the user briefly; they often write in Egyptian Arabic.
