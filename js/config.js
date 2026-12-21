/*
 * App identity lives here so the final name and logo are a one-file swap.
 * To rename the app: change APP_NAME / APP_SHORT_NAME below, then the "name"
 * and "short_name" in manifest.webmanifest and the <title> in index.html.
 * To change the logo: replace the files in /icons (see README).
 */
(function (DB) {
  DB.config = {
    APP_NAME: 'Chaze..',
    APP_SLUG: 'chaze', // used for file names (no punctuation),
    APP_SHORT_NAME: 'Chaze..',
    APP_MARK: 'C', // single letter drawn as the small brand mark on shared cards
    VERSION: '0.1.0',
    STORAGE_KEY: 'chaze.v1'
  };
})(globalThis.DB = globalThis.DB || {});
