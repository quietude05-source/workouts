# Usage stats in a Google Sheet

One row per anonymous user (first and last visit, visit count, installed or not, browser, device, app version) and an Overview tab with totals. Only people you share the sheet with can see it.

## Set up (once, on a computer is easiest)

1. Make a new, empty Google Sheet. Give it any name.
2. In it, open **Extensions > Apps Script**.
3. Delete what is there, paste everything from [`Code.gs`](Code.gs), and press **Save**.
4. Choose the function **setup** at the top and press **Run**. Google asks you to allow the script to edit your sheet; allow it.
5. Press **Deploy > New deployment**, pick the type **Web app**, set **Execute as: Me** and **Who has access: Anyone**, then **Deploy**.
6. Copy the **Web app URL** (it ends in `/exec`). That goes into `STATS_URL` in `js/config.js`.

## Good to know

- "Anyone" lets the app send messages without signing in. The script only writes; nobody can read your sheet through that address.
- The address is visible in the app's code, so someone determined could send made-up visits.
- A "user" is a browser on a device. The same person on two devices counts twice. On iPhone the home screen app and Safari count separately.
- "Installed" stays Yes once seen: browsers do not say when an app is removed.
- After changing `Code.gs`, use **Deploy > Manage deployments > Edit > New version**, which keeps the same address.
