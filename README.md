# PetFriend video worker — milestone 1 (Tier A)

Turns Shopify products into 9:16 Reels and saves them in the "ريلز" Drive folder.
Your existing posting script (`scheduleReelsNow` + `publishDueRows`) takes it from there.

```
Shopify ──► select ──► script (Gemini/Claude) ──► checks ──► voice (Gemini TTS)
        ──► render (HyperFrames) ──► final price/stock check ──► Drive "ريلز" folder
```

## Setup (once)

1. **Install** Node.js 22.19+ and FFmpeg, then in this folder:
   ```
   npm install
   cp .env.example .env
   ```
2. **Shopify:** the app needs `read_products`, `read_inventory`, `read_orders`.
   - Already have an admin-made custom app (token `shpat_...`)? Put it in `SHOPIFY_ADMIN_TOKEN`.
   - Otherwise (new admin custom apps can't be made since 1 Jan 2026): create an app in the
     Shopify Dev Dashboard under the same organization as the store, select those scopes,
     install it on the store, and put its Client ID and secret in `SHOPIFY_CLIENT_ID` /
     `SHOPIFY_CLIENT_SECRET`. The worker gets a 24-hour token by itself.
3. **Gemini:** get a key at aistudio.google.com → `GEMINI_API_KEY`.
4. **Drive receiver:** create a new Apps Script project, paste `apps-script/Receiver.gs`,
   follow the setup notes at the top of that file, and put its /exec URL and secret in `.env`.
5. **Claims list:** your vet clinic edits `data/claims.json`. Health products (flea, deworming,
   supplements, medicine) are skipped until their type has approved claims.
6. **Music (optional):** put licensed tracks in `data/music/`. One is picked per product.

## Run

| Command | What it does |
| --- | --- |
| `npm run sample` | Renders the template with sample data, no keys needed. Use after design edits. |
| (auto-update) | `npm start` and `npm run dry` first run `git pull` to get the latest code from GitHub. Skipped if you edited code locally or are offline. Set `AUTO_UPDATE=off` to stop it. |
| `schedule-daily.bat` | Windows: double-click once to run `npm start` every day at 09:00 (or `schedule-daily.bat 08:30`). If the PC was off, it runs at the next log-on. Only one batch per day; `npm start -- --force` makes more. Output in `out/task.log`. |
| `npm run doctor` | Checks Shopify, Gemini text and Gemini TTS one by one. `-- --voices` also saves voice samples in `out/`. |
| `npm run sample -- --all` | Renders all 4 looks (blush, red, aqua, clean). `--style red` for one, `--photo file.jpg` to use your own photo. |
| `npm run dry` | Full run, but nothing is uploaded. Videos and captions stay in `out/<date>/`. |
| `npm start` | Full run: uploads to Drive. |
| `npm test` | Tests for the product rotation and the caption checks, no keys needed. |

Every run appends a line to `out/log.csv`. `data/history.json` stops the same product
being remade within `REPEAT_AFTER_DAYS`.

Products in the "Can't say No" Deals collection (عروض لا تقاوم) go first. It's read from Shopify on every
run. An offer needs a real discount, `OFFER_MIN_STOCK` (5) in stock, over 30 days to expiry, no video in
the last `OFFER_REPEAT_DAYS` (10), and no video of the same kind in the last `OFFER_KIND_DAYS` (3).
Health products there still need the clinic's approved claims. `npm run doctor` lists each offer and
why it can or can't go first. Set `OFFERS_COLLECTION` to another handle, or `off`.

The rest are picked for variety first, then sales (`src/variety.js`): a kind of product with no video
in the last `SAME_KIND_DAYS` (7), then cats and dogs in turn. These are preferences, so a day when
nothing fits them all still gets a video.

## Daily schedule

- **Linux/Mac:** `crontab -e` → `0 9 * * * cd /path/to/petfriend-video && npm start >> out/cron.log 2>&1`
- **Windows:** Task Scheduler → daily 9:00 → `cmd /c "cd C:\petfriend-video && npm start"`

Run it before your posting script's `scheduleReelsNow` so new videos get scheduled the same day.
In your posting script, call `scheduleReelsNow()` at the start of `publishDueRows`, or give it its own trigger.

## Edit the design

`template/index.html` holds the layout (brand colours, Cairo font, timings).
Words in `{{...}}` are filled per product. After editing, run `npm run sample`
and watch `out/sample/video.mp4`.

## What the checks block

- Any price or number the AI wrote that isn't in the product title (prices come from Shopify only)
- Blocked phrases from `data/claims.json`
- Text too long for the screen, missing Arabic, empty fields
- Leaked AI output: code symbols, letters from other languages, English words that aren't in the product name (broken hashtags are dropped and replaced)
- Health products with no vet-approved claims
- Price, offer, stock or status that changed in Shopify since the script was written
- Videos over 45 MB

A failed script is rewritten up to 3 times; then the product is skipped and logged.

## AI label

Tier A videos use real product photos, but the voice-over is AI-generated speech.
Meta may require an AI label for realistic AI audio. If you want these labelled, start
the Drive file name with `AI_` (change `name` in `src/run.js`) and have the posting script
add the disclosure line for those rows.

## Next milestones

- Automatic checks on rendered frames (vision model)
- More templates: offer, bundle, how-to-choose, restock
- Results collector → learning sheet
- Tiers B and C (AI pet clips via fal.ai)
