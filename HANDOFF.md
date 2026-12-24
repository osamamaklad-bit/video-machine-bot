# Handoff — PetFriend video machine

Written 2026-12-11 at the end of the planning and first build session (Claude chat).
Continue from here in Claude Code. Read this file, then `README.md`.

## Goal

A fully automated pipeline that turns PetFriend Stores' Shopify products
(petfriendstores.com, Egypt + Gulf, cats and dogs) into short 9:16 videos and
publishes them. Cheap per video, high trust: no wrong prices, no fake packs,
no unapproved health claims.

## Decisions already made

| Topic | Decision |
| --- | --- |
| Start with | **Organic posts first**, paid ads later. Top organic posts become the first ads. |
| Architecture | A **fixed workflow** with single AI calls at set steps. **No agents** for now. An optional weekly "content planner" agent may come later, once a month of results exists. |
| Tiers | **A:** real product photo + code motion + voice (about US$0.10). **B:** A + about 10 s of AI pet footage. **C:** hero video. Build A first. Promote a product to B/C only after its A video performs. |
| Script writer | Gemini 3.8 Flash by default (`WRITER=gemini`). Claude option built in (`WRITER=claude`, Sonnet 5.5). Plan: write 10 scripts with each and compare the Egyptian Arabic. |
| Checks | Haiku 5.5 or Gemini for vision/claims checks later; rules first. |
| Voice | Gemini TTS, Egyptian Arabic. |
| Renderer | HyperFrames (HTML → MP4, Apache 2.0, free). Not Remotion. |
| Hand-off to posting | Videos go into the **"ريلز" Drive folder** with the caption as the Drive file description. The worker never touches the sheet. |
| Publishing | The user's **existing Apps Script "Social Auto Publisher"** (not in this repo) posts from the sheet to FB/IG Reels, stories, TikTok (inbox drafts), YouTube Shorts, Threads and X. The user writes and owns that script. **Do not rewrite it**; suggest small changes only when asked. |
| Drive upload | Through a separate Apps Script web app, `apps-script/Receiver.gs`. A Google service account can't save into a personal Drive (no storage quota). |
| Brand | Red `#E3041C`, aqua `#8EF5FC`, blush `#FFEEEB`, white, black. Cairo font. Brand kit lives in Canva. |
| Language | Egyptian Arabic, right to left. |

## What's built (milestone 1, Tier A)

```
src/select.js   Shopify products → scored by 30-day units sold (+ offer bonus), stock ≥ MIN_STOCK, not repeated within 21 days
src/variety.js  Picks among them: offers collection first, then a kind not shown for 7 days, then cats/dogs in turn, then score
src/writer.js   Script JSON: hook, 3 lines, cta, voiceover, caption, hashtags. Price line added by code, never by AI
src/checks.js   Rejects numbers not in the product title, blocked claims, text too long, missing Arabic;
                health products skipped until data/claims.json has approved claims; final price/stock/status re-check
src/voice.js    Gemini TTS → WAV
src/render.js   Fills template/index.html tokens, renders with HyperFrames (crf 21, max 8M)
src/upload.js   POSTs base64 MP4 + caption to the Drive receiver
src/run.js      Orchestrates; --dry skips upload; logs to out/log.csv; history in data/history.json
src/sample.js   Renders the template with sample data, no keys (npm run sample)
```

### Tested in the build session
- Template renders correctly: 15 s, about 2 MB, on a real product photo (Rest Cat apple litter, 85 EGP), with and without the offer badge.
- Full run end to end with **mocked** Shopify and Gemini responses (dry mode) works.
- A voice track is mixed in and audible.
- Checks catch a made-up price ("70 جنيه") and a blocked claim ("يعالج").

### NOT tested yet (the build sandbox couldn't reach Google APIs)
1. Real Gemini text call (`generationConfig.responseSchema` shape).
2. Real Gemini TTS call. **The voice name `Kore` is a guess**; check the current voice list and that Egyptian Arabic sounds right.
3. The Drive receiver (`apps-script/Receiver.gs`) and the POST redirect from script.google.com.
4. Real Shopify queries: the products query matches one that worked; the **orders query is untested**. API version `2026-10`.

**First job in Claude Code: fill `.env`, run `npm run dry`, fix whatever breaks in 1–4.**

### Session 2 (2026-12-11, Claude Code) — checked against current docs, not yet run with real keys
- Shopify: products and orders queries ran fine against the live store (through the Shopify connector). Added Dev Dashboard client-credentials login (`SHOPIFY_CLIENT_ID/SECRET`) because new admin custom apps (`shpat_`) can't be created since 1 Jan 2026.
- Gemini text: now sends `responseJsonSchema`, falls back to `responseSchema` on a 400; skips thought parts; tolerates ```json fences.
- Gemini TTS: 3.8 TTS takes `voiceConfig.voice` and `speech_metadata.style`, and reads `text` verbatim (the old Arabic instruction prefix would have been spoken). It returns a full WAV, which the old code wrapped in a second header. Both fixed, with a fallback to the old request shape. `Kore` is a valid voice; Egyptian Arabic is supported.
- `npm run doctor` checks each service; `npm run doctor -- --voices` saves 8 voice samples.
- `npm start`/`npm run dry` run `src/update.js` first: `git pull --ff-only` (+ `npm install` if the lockfile changed). Skips on local edits, offline or `AUTO_UPDATE=off`; never fails the run. The PC only gets changes once they're merged to the branch it tracks (main).
- 2026-12-11: first real `npm run dry` passed on the user's Windows PC.
- Output option chosen by the user: Google Drive for desktop. `REELS_LOCAL_DIR` = local path of the "ريلز" folder; the worker copies `<name>.mp4` + `<name>.txt` (caption) there. `apps-script/CaptionFromTxt.gs` goes into the user's posting script; one call at the top of `scheduleReelsNow()` copies the .txt into the video's description. The Receiver remains as option 2.
- Creative variety (PR after #6): 4 looks in `template/index.html` (`data-style` blush/red/aqua/clean, each with its own colours and motion), hook styles (question/problem/tip/offer) in `src/creative.js`, music + look + hook rotate least-recently-used via `data/history.json`, up to 4 product photos crossfade. Brand assets in `template/brand/` come from the Drive folder "PETFRIEND branding" (logo mark, wordmark, pattern, cat/dog/bowl icons). `npm run sample -- --all` renders all looks.
- The cloud sandbox can't reach *.myshopify.com or cdn.shopify.com, so real runs happen on the user's PC.

## Next tasks, in order

- [ ] Make the first real dry run pass (items 1–4 above). Listen to the voice; tune `TTS_VOICE` and the TTS style prompt.
- [ ] Compare 10 Gemini vs 10 Claude scripts; set the default writer.
- [ ] Vet clinic fills `data/claims.json` (approved claims per health product type).
- [ ] Deploy the receiver; run `npm start` once; confirm the posting script's `scheduleReelsNow` picks the file up with the right caption.
- [x] Schedule the worker daily: `schedule-daily.bat` → `scripts/schedule-windows.ps1` (daily 09:00 + at log-on, StartWhenAvailable); `run.js` skips if today's videos are already in `out/log.csv`. The .ps1 hasn't been run on Windows by Claude (no PowerShell in the sandbox).
- [ ] Background removal for packs that aren't on white (rembg, free). The template currently uses `mix-blend-mode: multiply` to drop white backgrounds.
- [ ] More templates: offer, bundle, how-to-choose, restock, care tip (organic should be about 70% useful tips, 30% selling).
- [ ] Vision check on rendered frames (cheap model: is the pack intact, is the text readable?).
- [ ] Results collector: daily views, saves and shares per post into a "Results" tab, keyed by the post link in column H of the posting sheet. Use **views/saves/shares**; Meta deprecated page reach and video impressions metrics with Graph API v26.
- [ ] Winner rules: remake a winning product as Tier B.
- [ ] Tier B/C: AI pet clips via fal.ai (Veo 3.1 Lite for cheap clips, Kling 3.0 for heroes) with a hard monthly spending cap. Pet footage only; never regenerate the pack, label or price.

## Changes suggested for the user's posting script (only if they ask)

- Call `scheduleReelsNow()` at the start of `publishDueRows`, or give it its own trigger, so new Drive videos get scheduled automatically.
- It schedules one reel per day; add a `REELS_PER_DAY` property for 2 a day.
- AI disclosure: files whose names start with `AI_` → YouTube `containsSyntheticMedia: true`, and a disclosure line in FB/IG/Threads captions. TikTok inbox drafts can't carry the AI flag; set it in the app.
- Set the Script Property `GRAPH_VERSION` to `v27.0` (fall back to `v26.0`).
- TikTok is draft-only (`video.upload`). Fully automatic posting needs `video.publish` and TikTok's app audit.
- YouTube uploads stay Private until the Google API project is verified; quota is about 6 uploads a day.

## Rules to keep

- Prices, offers, sizes and stock come **only** from Shopify, re-checked right before upload.
- No health/medical claims except those approved in `data/claims.json`.
- Captions and on-screen text are rendered by code (right to left), never drawn inside AI images or video.
- Realistic AI pets or voices → AI label on. Instagram cuts recommendations for unlabelled realistic AI content.
- Videos under 50 MB (the posting script's Drive limit); target 15–30 s, 1080×1920.
- Keep monthly AI spend capped. Reference: Tier A about $0.10/video; Gemini 3.8 Flash $0.75 in / $3.75 out per 1M tokens (doubles 1 Jan 2027); Claude Sonnet 5.5 $2 / $10, Haiku 5.5 $0.10 / $0.50; Veo 3.1 Lite about $0.03/s silent 720p; Kling 3.0 Standard $0.084/s.
- The user prefers short, direct answers, often in Egyptian Arabic, and free or cheap tools.

## Reference

- Architecture doc (Claude Docs): https://claude.ai/artifact/4tJXM1JEoRFftWrLKBiubz
- Shopify store: petsfriend-5972.myshopify.com
- HyperFrames docs: `npx hyperframes docs <topic>`; https://hyperframes.heygen.com/llms.txt
- Known lint warnings (`nested_structure_needs_subcomposition`) only affect the Studio timeline view, not the render.
