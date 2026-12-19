# CLAUDE.md — DECA Study App v2

Read this first in every session. Put this file at the repo root so Claude Code loads it automatically.

## What this is

A study app for a high school DECA competitor in **ACT (Accounting Applications Series)**, which uses the Finance cluster exam. Flashcards linked to real exam questions, a practice exam, and a review cascade that ties the two together. Companion to a 14-chapter Word study guide (`DECA_Study_Guide_2026.docx`, kept outside the repo).

## Repo, deploy, local

| | |
|---|---|
| Repo | `github.com/ljunho7/deca-study-appv2`, branch `main` (see `git log` for the latest commit) |
| Live | https://deca-study-appv2.vercel.app (Vercel project `deca-study-appv2`, auto-deploys from `main`) |
| Local clone | `C:\Users\ljunh\OneDrive\Desktop\claude\DECA\deca-project\repo-check` (git clone). The older `deca-app` folder beside it is not a git repo and has stale data; do not work there. |
| Master data | `C:\Users\ljunh\OneDrive\Desktop\claude\DECA\DECA_Data_Raw.xlsx` (outside the repo) |
| Old repo | `deca-study-app` is retired. Never push there. |

Stack: React 18 + Vite, Tailwind via CDN, Material Symbols, Inter font. Vercel serverless API routes (Node runtime) with Vercel Blob for storage.

```
npm install
npm run dev        # local at http://localhost:5173
npm run check-ids  # student history check (also runs before every build)
npm run build      # outputs to dist/
git push origin main   # Vercel builds automatically
```

## Data model

- `public/questions.json`: 3,079 active questions. 484 near-duplicate copies are hidden, and question 1923 is hidden as outdated (Nov 2026; Status "Hidden (outdated)" in the workbook, id retired) (text never edited; most recent exam year kept). Each has `cards: [ids]`.
- `public/flashcards.json`: 1,771 cards. Each has `questions: [ids]`. Types: `standard`, `pi`, `trend`, `exam2026`.
- Links are many-to-many (4,077 links). Every active question links to at least one card. 261 cards teach study-guide concepts no question in the bank tests; that is intentional.
- Card 761 deliberately teaches both official answers for "first step in project planning" (identify stakeholders vs. define purpose and scope) because different exams key it differently.
- Ids are explicit integers from the workbook's "Card ID" and "Question ID" columns. Never change an existing id and never reuse a removed one; progress is keyed by these ids. See "Student history" below.
- The master workbook `DECA_Data_Raw.xlsx` has sheets: Questions, Flashcards, Card to Questions, Question to Cards, Duplicate Questions, Link Review Changes, Review Log. When data changes, update the workbook and regenerate the two JSONs from it, not the other way around.

## Server storage (do not regress this)

- The Blob store attached to this Vercel project is **PRIVATE**. All routes go through `api/_blob.js` with `access: 'private'` (`@vercel/blob ^2.8.0`). Using `access: 'public'` fails with "Cannot use public access on a private store" and the UI still shows "Saved," so the bug is silent. This was live for weeks before it was caught on Sept 28, 2026.
- `api/progress.js` merges each save with the stored copy (newest entry per card or question wins; exam history is combined). Never replace the stored blob wholesale.
- On login the app pulls server progress, merges with the device, and pushes back what the server lacked. A red banner shows if the server is unreachable; failed saves show "Not saved to server" and retry.
- API routes use the Node.js runtime. Do **not** add `export const config = { runtime: 'edge' }` and do **not** add a `functions.runtime` block to `vercel.json`. Both broke the build in earlier versions.
- A stray test record `zz_diag_test` exists in the Blob store. Safe to delete.

## App behavior

- Login is fixed to two users: **Hannah (0325)** and **Debug (0000)**. No sign-up. Do not add a registration flow.
- Cards tab: filters New / Forgot / Review / Known (multi-select, default New + Forgot + Review), each set ends after its last card (no second round; changed Sept 29, 2026), two responses only (Forgot, Got it). Card back lists linked exam questions with all four choices; tap to reveal answer and explanation.
- Exam tab: top dropdown picks the exam year (All years or one year); the category list at the bottom picks the category ("All categories" is its first row). Filters New / Incorrect / Hard / Review / Easy (default New + Incorrect + Hard + Review), each set ends after its last question and shows results (no second round), Hard/Easy rating above the question, linked flashcards shown after each answer.
- Review cascade (`src/lib/review.js`): card marked Forgot → all linked questions become Review. Question answered Incorrect or rated Hard → all linked cards become Review. Review clears on the next answer.
- Home shows Cards and Exam dashboards. The leaderboard was removed; do not bring it back.
- App / Desktop switch (`src/components/ModeSwitch.jsx`, `src/lib/mode.js`, localStorage `deca_mode`, default `app`) on the login page, on Home in app mode, and in the desktop sidebar. Desktop mode (`src/desktop/`, lazy loaded so the phone bundle stays small) shows a sidebar with Home, Cards, Exam, New cards, New exam, Cards for RP, Role Play, Profile; Home/Cards/Exam/Profile are the same components as the phone app. Role Play is desktop only. Do not change phone behavior when working on desktop code. The bug button is on every screen in both modes (centered dialog on desktop).
- AI provider: Claude API since Nov 2026 (`claude-opus-5-5` via `@anthropic-ai/sdk` in `api/roleplay.js`, structured outputs for scoring and judge questions, server side refusal fallback on). Groq Whisper (`whisper-large-v3-turbo`) still does voice to text. Keys only in Vercel: `ANTHROPIC_API_KEY`, `GROQ_API_KEY`. Gemini was dropped (its key ran out of credits and `gemini-2.5-flash` shuts down Dec 1, 2026).
- Role Play (desktop only, `src/desktop/`, `api/roleplay.js`, content in `public/roleplays/` from `npm run sync-roleplays`): Self study (everything visible plus the Claude AI coach) and Test (10 min prep, 10 min recorded presentation, judge is silent by default (text on screen; optional read-aloud switch, localStorage deca_rp_voice), asks the official questions first, then AI follow-up questions fetched in the background (no choice screen), no AI help; Groq Whisper transcript, Claude scoring on the role play's own rubric). Attempts are saved permanently in the progress record under `roleplays` (merged by attempt id, newest `updated` wins, never pruned); audio is never stored. Needs GROQ_API_KEY and ANTHROPIC_API_KEY in Vercel. Role play ids are permanent (`data/roleplay_ids.json`, never edit or delete). See README.
- New cards / New exam (phone and desktop): our own 2026-27 practice content, not from past exams. Source folders `DECA/new flashcards/generated_flashcards.json` and `DECA/new questions/generated_questions.json`; `npm run sync-new` writes `public/new_flashcards.json` and `public/new_questions.json` (chapter and category names mapped to the app's lists). Same Flashcards / Exam components with a `title` prop (Exam also `set="new"`: no year dropdown, sessions saved with `set: 'new'` and shown only on New exam). Ids are the authored strings NF27-C### / NF27-Q###, stored in the same `flashcards` / `questions` / `bookmarks` maps, so merges and the review cascade work unchanged. They are permanent: `npm run check-ids-new` (part of prebuild) checks them against `data/new_id_registry.json`. The 261 existing cards with no linked question are not in New cards (they are already in Cards).
- Cards for RP card text is keyword lines, not sentences: `core`, `detail` and `mistakes` are arrays (one bullet each; in detail, text before the first colon is bold). Never restate the term in the core lines.
- Role Play Self study (and the past role play popup in Cards for RP) has a Print button: it prints a separate copy (`#rp-print`, `PrintRolePlay` in `Scenario.jsx`, print CSS in `index.html`) with the scenario, tasks, PIs, exhibits, solution, judge questions and key concepts, never the AI coach or rubric.
- Cards for RP (phone tab "RP cards" and desktop tab above Role Play, `src/desktop/RpCards.jsx`, `rpcardsData.js`): concept cards for the 2026-27 regional instructional areas (Financial Analysis, Professional Development). Content lives in `DECA Role play/rp_cards/` (`A..D.json` cards, `_pi_list.json` PI names, `_merge.json` duplicate merges) and `npm run sync-roleplays` builds `public/rpcards.json`. Front = term, back = keyword lines (+ formula), below the card = detail bullets, example, "say it to the judge", common mistake, PIs and past role play examples (click opens the role play in a popup with Close, so the student stays on the card). Frequency 1 to 3 counts official role plays only (3 if linked to 3+, 2 if 1 or 2, else 1); practice scenarios never raise it (user rule, Oct 2026). Progress is `rpcards[id] = {status, reviews, lastReviewed}`, merged newest `lastReviewed`. Card ids are permanent (`data/rpcard_ids.json`, the sync fails on retired ids unless `--accept-retired`). The AI coach follows the card and only sees the back after the flip.
- Role Play library key terms (under each title, searchable, at most 10, ranked by match to the role play title, key concepts and tasks): only terms of existing Cards for RP cards linked to that role play (rp_ids), most frequent first; built by the sync into index.json `terms`. Only real key words: cards listed in `DECA Role play/rp_cards/_keyterm_exclude.json` (228 generic or descriptive names, activity phrases such as "Recording ..." or "Choosing ..." (textbook -ing terms like Matching principle, Adjusting entries and Closing entries stay), career advice and soft-skill topics) are never shown as key terms; they stay in Cards for RP. Never show a term that has no Cards for RP card, and do not create cards just to fill this list (user rule, Dec 2026).
- Season filter (`src/desktop/season.js`): practice scenarios (our own) show only in this season's areas, Financial Analysis and Professional Development (2026-27 regionals), in the Role Play library and as Cards for RP examples. Hidden: ACT-NEW-ICDC-11/12/14 and ACT-NEW-STATE-12/13/14 (Information Management, Risk Management, Operations, Financial-Information Management). Official role plays always show. Ids and saved tests are kept; change PRACTICE_AREAS next season.
- Role Play Test mode matches the real instruction sheet: no "Exhibits" section and no calculator; only data tables the sheet prints are shown, inside the scenario (sync marks each exhibit `judge_only` / `repeats_scenario`). Self study shows all exhibits. The library opens filtered to Official.
- Role play exhibits are shown inside the scenario right after the paragraph that mentions them (`at_paragraph` from the sync), in both modes; never make the student scroll to a separate Exhibits section for something the scenario refers to.
- Role play solutions: debit/credit and accounting-equation tables from `DECA Role play/solution_tables/` are shown inside each solution step; bullets, the separate journal entry block and calculations they repeat are hidden. Never show the same fact twice in a solution (prefer table, then bullet, then calculation). Journal lines show the account category first (Asset, Contra asset, Liability, Equity, Contra equity, Revenue, Contra revenue, Expense, Gain, Loss) from `data/account_categories.json`; new accounts must be added there or the sync fails.
- Desktop Cards and Exam tabs have the same AI coach side panel (`src/desktop/StudyCoach.jsx`, `study` action; same position and width as the Role Play coach); it follows the on-screen card/question via `onReportContext` in `src/lib/report.js`, so phone screens are unchanged. No example prompts in any coach panel.
- Phone tabs are Home, Cards, Exam, New cards, New exam, RP cards (Cards for RP, lazy loaded from src/desktop/RpCards.jsx), Profile; desktop adds Role Play and labels it "Cards for RP". The PIs tab (shared PI tracker) was removed on Sept 29, 2026; its old checklist data is still in Blob at `shared/pi-tracker.json`, and the code is in git history.
- Exam question text is `text-base` (16px), answer choices `text-sm` (14px). Keep the question at least as large as the choices.
- Bug button (top right of every screen) sends a report to `POST /api/report` (saved in Blob under `reports/`). Reports are listed on the Debug account's Profile screen, with a delete button per report and "Clear all". Optional email copies need `RESEND_API_KEY` in Vercel (see README).
- Debug's "View as Hannah" mode runs the screens as `viewas_hannah` on a local copy of her server record (App.jsx `active` user, `VIEW_PREFIX` in `src/lib/storage.js`). It must never save: keep the guards in `saveProgress` / `updateLeaderboard`, the 403 for `viewas_` keys in `api/progress.js` (and the dev stand-in), and no usage tracking while viewing. Any new code that writes progress must go through `saveProgress` or check `isViewKey`.
- Debug's Profile also has "Performance detail" (`src/components/PerformanceDetail.jsx`): by exam category, exam year, card chapter and role play rubric part, computed on screen only. Never write to another student's progress from the Debug view. A card counts as studied only if it has `reviews > 0` (cascade-only review entries are "flagged", not studied).
- Debug's view of Hannah also has "Daily stats" (last 14 days, one row per day: usage, cards, exam questions and % right, Cards for RP, role play Self study time, role play test scores; tap a row for that day) and "Role play" (tests with last 5 average and best, tap a test for rubric scores; tests under 60 s are mic checks and not counted; Self study time by role play). These two are Debug only, not on Hannah's own Profile. Self study time is tracked by `src/lib/rpstudy.js` as `rpstudy[device][day][rp_id] = seconds` (from Dec 18, 2026), merged by max in `api/progress.js` and the login sync; it never runs in view-as mode.
- Profile (both users) has no stat tiles, Recent exams, Practice sessions, Role play tests or About sections (removed Oct 28, 2026 at the user's request). Hannah's Profile shows the same progress panel as Debug's view of her (`StudentProgress self`, titled "My progress", read from this device's record) with no Debug controls (no bug reports, no View as).
- Debug's Profile shows Hannah's progress (read only, from `GET /api/progress?user=hannah`) including usage time. Tapping a bar in the usage chart opens that day only (`DayDetail` in StudentProgress.jsx): usage, cards and questions last studied that day (with exam category breakdown), practice sessions and role play tests that day. Cards and questions only keep their latest answer time, so they count on the day they were last studied. Usage is tracked by `src/lib/usage.js` as `usage[device][day] = seconds` inside the progress record; `api/progress.js` and the login sync merge it by max per device and day. Keep that merge if progress code changes.
- The main scroll area hides its scroll bar (`no-scrollbar`); keep it that way.
- Autosave: localStorage instantly, server sync shortly after each change and on tab hide/close via `sendBeacon`.

## Student history (do not regress this)

- Never edit or delete `data/id_registry.json`; it is written by `scripts/check-ids.mjs` and must be committed when it changes.
- `npm run build` runs the id check first. Watch for RETIRED IDS, CHANGED IDS and REUSED RETIRED IDS in the output. Accept an intended removal with `npm run check-ids -- --accept-retired`.
- New cards and questions take the next free id printed by the check.
- Progress only ever merges (newest entry per id wins). Never add code that prunes ids missing from the current content.
- ★ Bookmark history is permanent, like progress. `bookmarks.cards[id]` / `bookmarks.questions[id]` = `{ on, at }` (`src/lib/bookmarks.js`); unbookmarking stores `on: false` and that entry is kept forever so older copies never switch it back on. `api/progress.js` and the login sync merge newest per id. Never prune, reset or drop bookmark entries.
- Bookmarks can sit on any status. Incorrect (exam) and Forgot (cards) turn a bookmark on; only the student tapping the star turns it off. Both tabs have a "Bookmarked only" switch that combines with the status filters. On login, Forgot cards and Incorrect questions without a bookmark entry get one (one time catch up for older history).

## Content rules

- Categories come from PI code prefixes in official answer keys, never keyword guessing. BL Business Law · CO Communications · CR Customer Relations · EC Economics · EI Emotional Intelligence · EN Entrepreneurship · FI Financial Analysis · FM Financial-Information Mgmt · HR Human Resources Mgmt · NF Information Management · MK Marketing · OP Operations · PD Professional Development · RM Risk Management · SM Strategic Management.
- Never edit question text. Strip SOURCE lines from explanations. Preserve underscores.
- Card definitions are written for high school students: plain language, one short example.
- Card-to-question links must be about the tested concept, not scenario words. Outside reviewers who matched on keywords ("Market" hit 344 questions) were mostly wrong; if a reviewer proposes links, give them the current `DECA_Data_Raw.xlsx` and check each proposal against the question's answer and explanation.
- No dashes as punctuation in prose written for the user. Use commas, colons, or parentheses.
- Show a plan or gap list and wait for approval before large data changes.

## Open items

1. Three ideas no card teaches yet; add cards if the user agrees: "information" as a business resource (Q2099), meta tags (Q2676), limited government control in private enterprise (Q2606).
2. Verify these six cards exist (added as candidates on Sept 28; may already be among the 465 gap cards): Programming Languages, Endorsing a Check, Convergence (financial services), EDGAR, Marital Deduction (estate tax), Product Innovation.
3. The GitHub personal access token used for pushes never expires. Remind the user to delete it at github.com/settings/tokens and create one with an expiry.
4. Delete the `zz_diag_test` Blob record.

## Things a new session should not redo

- The 2026 exam update (Sept 11) and the full link audit (Sept 28) are done. Do not re-derive categories, re-run the duplicate hiding, or re-import the 2026 exams.
- Do not migrate away from Vercel Blob or add an auth backend.
- An AI tutor was deliberately left out to keep running cost at $0.
