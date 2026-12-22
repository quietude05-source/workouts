/*
 * Feedback about the app, sent to the owner's sheet (see stats/README.md).
 * Each answer waits on this device until the sheet confirms it has it, so nothing is
 * lost when offline or while the script there is an older version.
 */
(function (DB) {
  const QUEUE_KEY = 'chaze.feedback.queue';
  let sending = null;

  // trying the app out on your own computer must not write to the real sheet
  const localCopy = () => /^(localhost|127\.0\.0\.1|)$/.test(location.hostname) && DB.config.SYNC_URL.includes('script.google.com');
  const configured = () => !!DB.config.SYNC_URL && !localCopy();

  function read() { try { return JSON.parse(localStorage.getItem(QUEUE_KEY)) || []; } catch (e) { return []; } }
  function write(list) { try { localStorage.setItem(QUEUE_KEY, JSON.stringify(list)); } catch (e) { /* storage full or blocked */ } }

  function flush() {
    if (sending || !configured()) return sending || Promise.resolve();
    sending = (async () => {
      try {
        for (const answer of read()) {
          const res = await fetch(DB.config.SYNC_URL, { method: 'POST', cache: 'no-store', body: JSON.stringify({ action: 'feedback', ...answer }) });
          const reply = JSON.parse(await res.text());
          if (!reply.ok) break;
          write(read().filter((a) => a.id !== answer.id));
        }
      } catch (e) { /* offline, or an older script: try again next time */ }
    })().finally(() => { sending = null; });
    return sending;
  }

  async function send(answer) {
    const id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    write(read().concat({ id, ...answer, ...(await DB.usage.describe()) }));
    return flush();
  }

  function init() {
    window.addEventListener('online', flush);
    flush();
  }

  DB.feedback = { init, send, flush };
})(globalThis.DB = globalThis.DB || {});
