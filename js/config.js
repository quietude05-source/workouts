/*
 * App identity lives here so the final name and logo are a one-file swap.
 * To rename the app: change APP_NAME / APP_SHORT_NAME below, then the "name"
 * and "short_name" in manifest.webmanifest and the <title> in index.html.
 * To change the logo: replace the files in /icons (see README).
 */
(function (DB) {
  DB.config = {
    APP_NAME: 'Chaze',
    APP_SLUG: 'chaze', // used for file names (no punctuation),
    APP_SHORT_NAME: 'Chaze',
    VERSION: '0.1.0',
    STORAGE_KEY: 'chaze.v1',
    STATS_URL: 'https://script.google.com/macros/s/AKfycbyujddh330U6fICyeb_dKWYg-cAIB4ilXOXxV6Mnutfs_CNTxNKEMoHIMZi13YpFJDSWA/exec', // Google Apps Script web app that fills the stats sheet (see stats/README.md); empty = no stats
    SYNC_URL: 'https://script.google.com/macros/s/AKfycbyujddh330U6fICyeb_dKWYg-cAIB4ilXOXxV6Mnutfs_CNTxNKEMoHIMZi13YpFJDSWA/exec', // the same script keeps each account's locked journal; empty = no sign-in
    PUSH_URL: 'https://chaze-reminders.aadyakulkarni.workers.dev' // sends the daily reminder to browsers and iPhones (see push/README.md); empty = reminders only in the Android app
  };
})(globalThis.DB = globalThis.DB || {});
