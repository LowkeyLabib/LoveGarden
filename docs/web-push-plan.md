# Web Push notifications — plan

Status: **built on `features`** (2026-12-15). The "As built" section below records how
the build differs from the original plan, which follows it unchanged.

## As built

- **Decisions:** everything is on by default except purchases. There are no quiet hours
  and no "what you missed" card yet.
- **Events:**
  - Planted, watered, bloom ready, bloom opened, gift hidden, gift found, song waiting
    and song played (from `private.boombox_history`).
  - Wish, for either person.
  - Purchase, covering both decorations and fashion.
- **Database:** migration `20261216120000_web_push.sql`, with tests in
  `tests/push.test.mjs`.
  - Notices are queued only for a partner who has a device and has that kind switched on.
  - A bloom-ready notice is timed with `private.bloom_ready_at()` when the flower is
    watered.
- **Delivery:** there is no Database Webhook.
  - Inserting into the outbox makes pg_net call `send-push`, and a pg_cron job does the
    same every minute for delayed notices and retries.
  - The function URL and the shared secret are kept in Supabase Vault.
  - `send-push` takes notices with `claim_push_batch()` and reports back with
    `finish_push_batch()`. Both are for the service role only.
- **Sending:** encryption and VAPID signing use WebCrypto directly
  (`supabase/functions/send-push/webpush.ts`). The code is checked against the RFC 8291
  example in `tests/webpush.test.mjs`, so there is no third-party library.
- **Service worker:** `generateSW` loads `public/push-sw.js` through
  `workbox.importScripts`.
- **Notification taps:** a tap opens `/?open=flower:<id>` and shows that flower's
  details.
- **Rollback:** `.local/rollback-web-push.sql`. It is not in git.

## Goal

Real phone and desktop notifications that reach Labib and Mehezad when the game is
closed, sent when the other person does something in the garden. No app store.

## How it works

1. **Opt in.** A "Notifications" switch in Garden tools. On tap, the app calls
   `Notification.requestPermission()` (it must come from a tap), then
   `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: VAPID_PUBLIC_KEY })`
   and saves the subscription through a `save_push_subscription` RPC.
2. **Something happens.** A database trigger on the relevant tables queues a row in
   `private.push_outbox`. A Supabase Database Webhook (pg_net) on that table calls the
   `send-push` Edge Function.
3. **Send.** `send-push` looks up the partner's subscriptions, signs with the VAPID
   private key, and posts to each push service. Subscriptions that answer 404/410 are
   deleted.
4. **Show.** The service worker's `push` handler calls `showNotification`. Its
   `notificationclick` handler focuses an open window or opens `/?open=<kind>:<id>`, and
   the app routes that to the right flower, gift or song.

## Database (one new migration)

- `private.push_subscriptions(id, user_id → auth.users, endpoint unique, p256dh, auth,
  user_agent, created_at, last_success_at)`
- `private.push_preferences(user_id pk, enabled_kinds text[], quiet_start time,
  quiet_end time, timezone text)`
- `private.push_outbox(id, recipient_id, kind, payload jsonb, created_at, sent_at, error)`
- Public security-invoker wrappers, matching the existing pattern:
  `save_push_subscription`, `delete_push_subscription`, `set_push_preferences`.
- Triggers (AFTER INSERT/UPDATE) that queue outbox rows. They queue only for the
  partner, never the actor:
  | Event | Table | To |
  |---|---|---|
  | A flower was planted | `public.seeds` insert | Caretaker |
  | A flower was watered | `public.seeds` `watered_at` set | Gardener |
  | A bloom was opened | `public.seeds` `opened_at` set | Gardener |
  | A gift was hidden | `public.gifts` insert | Caretaker |
  | A song is waiting in the boombox | `private.boombox` insert/replace | Caretaker |
  | A boombox song was played | `private.boombox_history` insert | Gardener |
  | Something was bought | `public.point_transactions` (spend) | Gardener |
- **Bloom-ready reminder** (time-based): a `pg_cron` job every 15 min queues
  "a bloom is ready" once per seed. It needs a `notified_ready_at` column or a dedupe key.
- Check the exact column names against the migrations at build time. The table list
  above is from the current schema.
- Write a PGlite test for each trigger, plus a rollback script in `.local/`.

## Edge Function `supabase/functions/send-push`

- Deno. Web Push signing with a maintained library (`jsr:@negrel/webpush`, or
  `npm:web-push` if its Node crypto works in the Edge runtime; check this at build time).
- Secrets: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (mailto), and a
  shared webhook secret that it checks on every call.
- Skip sending during the recipient's quiet hours (hold until quiet hours end), and skip
  kinds they have switched off.
- Collapse bursts: use the `topic`/`tag` per kind, so three waterings show one notification.
- Copy follows the game's voice, for example "🌸 Labib planted a peony for you".
  Never put memory text, photos or song names in the payload, because it passes through
  Apple, Google or Mozilla push servers.

## Front end

- `vite-plugin-pwa`: switch to `strategies: 'injectManifest'` with a small
  `src/sw.ts` (precache + `push` + `notificationclick`), or keep `generateSW` and add
  `workbox.importScripts: ['push-sw.js']`. The second option changes less.
  Keep `registerType: 'prompt'` and the update banner working.
- `VITE_VAPID_PUBLIC_KEY` in the Vercel env and `.env.example`.
- A Garden tools → Notifications sheet in the Storybook style: a main switch,
  per-kind switches, quiet hours, and a "Send a test" button.
- iPhone: when the app isn't running as an installed app
  (`!matchMedia('(display-mode: standalone)').matches`), show "Add LoveGarden to your
  Home Screen to get notifications" instead of the switch.
- Re-subscribe on start if the permission is granted but the subscription disappeared.
- Remove the subscription on sign-out.

## Platform limits

- iPhone/iPad: only when installed to the Home Screen, on iOS 16.4 or later.
- Android Chrome and desktop Chrome, Edge and Firefox: work in the browser and installed.
- The permission prompt can only follow a tap. If someone blocks it, they have to
  re-enable it in the browser or OS settings, and the sheet explains how.

## Release steps (same flow as before)

1. Generate VAPID keys once (`npx web-push generate-vapid-keys`).
2. Add the Edge Function secrets in Supabase, and `VITE_VAPID_PUBLIC_KEY` in Vercel.
3. The user runs the migration in the Supabase SQL Editor, then deploys `send-push`
   and creates the Database Webhook (or the migration creates the pg_net trigger).
4. Push `main` → Vercel. Test on both phones: opt in, then plant, water, boombox.
5. Rollback: drop the triggers and the cron job (no more sends), then revert the commit.

## Open questions for the build

- Which events should be on by default (suggested: all except purchases).
- Default quiet hours (suggested 23:00–08:00, Asia/Dhaka).
- Should the in-game "what you missed" card ship at the same time, as a fallback for
  devices without push?
