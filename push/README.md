# Reminder sender

Browsers and iPhones only show a notification while the app is closed if a server sends it. `worker.js` is that server: a Cloudflare Worker that looks every minute for devices whose reminder time has come and sends them an empty message. The words are in the app (`js/reminders.js`, shown by `sw.js`). The Android app does not use it.

It stores, per device: the notification address the browser gave, the time, the time zone, and the last day to skip because something was written. No names and no workouts. A device is forgotten when the reminder is turned off, or when the browser says the address is gone.

## Set up

1. Create a D1 database and run `schema.sql` in it.
2. Create a Worker from `worker.js` with these bindings:
   - `DB`: the D1 database
   - `APP_ORIGIN`: `https://quietude05-source.github.io`
   - `VAPID_PUBLIC`: the public half of a P-256 key pair, raw and base64url
   - `VAPID_PRIVATE` (a **secret**, never in this repository): the private half, as a JWK
3. Give it the cron trigger `* * * * *`.
4. Put its address, without a final slash, in `PUSH_URL` in `js/config.js` and run `npm run release`.

Keep the key pair: with a new one, every device has to turn its reminder off and on again.

On Cloudflare's free plan one run sends at most 40 reminders, so a popular time is spread over several minutes.
