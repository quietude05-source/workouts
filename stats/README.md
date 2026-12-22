# The Google Sheet: usage stats and saved journals

One row per anonymous user (first and last visit, visit count, installed or not, browser, device, app version) and an Overview tab with totals. Only people you share the sheet with can see it.

## Set up (once, on a computer is easiest)

1. Make a new, empty Google Sheet. Give it any name.
2. In it, open **Extensions > Apps Script**.
3. Delete what is there, paste everything from [`Code.gs`](Code.gs), and press **Save**.
4. Choose the function **setup** at the top and press **Run**. Google asks you to allow the script to edit your sheet; allow it.
5. Press **Deploy > New deployment**, pick the type **Web app**, set **Execute as: Me** and **Who has access: Anyone**, then **Deploy**.
6. Copy the **Web app URL** (it ends in `/exec`). That goes into `STATS_URL` in `js/config.js`.

## Private stats page

[`stats.html`](../stats.html) on the app's site shows an overview (totals, visits per day, browser and device breakdowns) and a People list with every user, read from the sheet each time. It is not linked from the app, and it shows nothing without your password.

1. In the same Apps Script project, replace everything in `Code.gs` with the latest [`Code.gs`](Code.gs).
2. Near the top, change `'change-me'` to a password only you know (at least 8 characters). Press **Save**.
3. Press **Deploy > Manage deployments**, edit (pencil) the deployment the app uses, set **Version: New version**, and **Deploy**. The address stays the same, and **Who has access** stays **Anyone**.
4. Open `https://quietude05-source.github.io/workouts/stats.html` and enter the password.

## Saved journals

The same script stores each person's journal, so it comes back after a reinstall. It needs no extra setup: once the latest `Code.gs` is deployed as a new version (steps 1 and 3 above), an **Accounts** tab appears when the first person signs up.

- Journals are encrypted on the person's device. You cannot read them, or their names, from the sheet.
- A forgotten password cannot be reset. Deleting that person's row removes their saved copy.
- Do not edit the cells in that tab; a changed cell makes the journal unopenable.
- After 10 wrong passwords for one name, that name is paused for 10 minutes.

## Feedback

Answers from the app's "More cool cards" form go to a **Feedback** tab and to the Feedback tab of the stats page. After updating `Code.gs`, deploy a new version (steps 1 and 3 above); no new permission is needed. Answers given before that wait on the person's device and arrive afterwards. Unlike journals, feedback is plain text, with the person's name if they left it in.

## Good to know

- "Anyone" lets the app send messages without signing in. Reading through that address needs your password, so pick a long one. After 10 wrong tries, reading pauses for 10 minutes.
- When you paste a newer `Code.gs`, set your password in it again before deploying.
- The address is visible in the app's code, so someone determined could send made-up visits.
- A "user" is a browser on a device. The same person on two devices counts twice. On iPhone the home screen app and Safari count separately.
- "Installed" stays Yes once seen: browsers do not say when an app is removed.
- After changing `Code.gs`, use **Deploy > Manage deployments > Edit > New version**, which keeps the same address.
