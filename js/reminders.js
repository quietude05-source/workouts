/*
 * A daily nudge at a time the person picks, skipped on days that already have an entry.
 *  - In the Android app the phone does it alone (android/…/Reminder.java).
 *  - In browsers and on iPhone a notification can only arrive when a server sends it, so a small one
 *    does (push/worker.js). It is told the time, the time zone and whether to skip today. Nothing else.
 * The choice belongs to this device, because each device has its own permission to notify.
 */
(function (DB) {
  const KEY = 'chaze.reminder';
  const SHELF = 'reminder-v1'; // where sw.js finds the words; a name that the clean-up of old versions leaves alone
  const RESEND_MS = 7 * 86400000;
  const OFFER_WAIT_MS = 4800; // after the save celebrations
  const WORDS = [
    'Did you move today? One line is enough.',
    'Your journal has a blank page for today.',
    'Walk, lift or rest: write it down.',
    'Two minutes: what did you do today?',
    'Today’s card is waiting for you.',
    'Small days count too. Add yours.',
    'How did today go? Tell Chaze.'
  ];

  let state = read();
  let box = null;
  let sending = null;

  function read() {
    const base = { on: false, time: '19:00', asked: false, sent: '', sentAt: 0, off: '' };
    try { return { ...base, ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) { return base; }
  }
  function write(patch) {
    state = { ...state, ...patch };
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ }
  }

  const phone = () => window.ChazeAndroid || null;
  const server = () => DB.config.PUSH_URL;
  const loggedToday = () => { const today = DB.format.dateKey(); return DB.store.getEntry(today) ? today : ''; };

  /** 'ready', or why not: 'old-app', 'install' (iPhone, not on the home screen yet) or 'none'. */
  function support() {
    if (phone()) return typeof phone().remind === 'function' ? 'ready' : 'old-app';
    if (!server()) return 'none';
    if (DB.install.isIOS() && !DB.install.isStandalone()) return 'install';
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window ? 'ready' : 'none';
  }
  function allowed() {
    if (phone()) return phone().canNotify();
    return Notification.permission === 'granted';
  }
  /** Must be called straight from a tap: browsers ignore it otherwise. */
  function ask() {
    if (allowed()) return Promise.resolve(true);
    if (!phone()) return Notification.requestPermission().then((p) => p === 'granted');
    return new Promise((resolve) => { window.chazeNotifyAnswer = resolve; phone().askNotify(); });
  }

  // ---------- telling whoever sends the reminder ----------
  const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  async function post(path, body) {
    const res = await fetch(server() + path, { method: 'POST', body: JSON.stringify(body) }); // plain text: no permission check first
    if (!res.ok) throw new Error(`reminders: ${res.status}`);
  }
  async function subscription(make) {
    const reg = await navigator.serviceWorker.ready;
    const have = await reg.pushManager.getSubscription();
    if (have || !make) return have;
    const res = await fetch(`${server()}/key`);
    if (!res.ok) throw new Error(`reminders: ${res.status}`);
    return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes((await res.text()).trim()) });
  }
  /** Brings the phone or the server level with what is chosen here. Safe to call often. */
  async function tell() {
    if (support() !== 'ready') return;
    const plan = { on: state.on, time: state.time, skip: loggedToday() };
    if (phone()) { phone().remind(JSON.stringify({ ...plan, words: WORDS })); return; }
    if (!plan.on) {
      if (!state.off) return;
      const sub = await subscription(false);
      if (sub) await sub.unsubscribe();
      await post('/off', { endpoint: state.off });
      write({ off: '' });
      return;
    }
    if (!allowed()) return;
    const shelf = await caches.open(SHELF);
    await shelf.put('plan', new Response(JSON.stringify({ skip: plan.skip, words: WORDS })));
    const sub = await subscription(true);
    const body = { endpoint: sub.endpoint, time: plan.time, zone: Intl.DateTimeFormat().resolvedOptions().timeZone, skip: plan.skip };
    const sent = JSON.stringify(body);
    if (sent === state.sent && Date.now() - state.sentAt < RESEND_MS) return;
    await post('/on', body);
    write({ sent, sentAt: Date.now() });
  }
  /** One at a time, so an older choice can never arrive after a newer one. */
  function sync() {
    const run = (sending || Promise.resolve()).catch(() => {}).then(tell);
    sending = run;
    return run;
  }
  const quietSync = () => sync().catch((e) => console.warn('Reminder not updated yet', e)); // tried again on the next visit

  // ---------- the person's choice ----------
  async function turnOn(time) {
    const yes = await ask();
    write({ asked: true, time: time || state.time });
    if (!yes) { draw(); blocked(); return false; }
    write({ on: true, off: '', sent: '' });
    draw();
    try { await sync(); } catch (e) {
      console.warn('Reminder failed', e);
      write({ on: false });
      draw();
      DB.ui.toast('Couldn’t set the reminder. Check your connection and try again.');
      return false;
    }
    DB.ui.toast(`Reminder set for about ${clock(state.time)}.`);
    return true;
  }
  function turnOff() {
    let off = '';
    try { off = JSON.parse(state.sent).endpoint; } catch (e) { /* never reached the server */ }
    write({ on: false, off, sent: '' });
    draw();
    return quietSync();
  }
  function setTime(time) {
    if (!/^\d\d:\d\d$/.test(time)) { draw(); return; } // the field was cleared
    write({ time });
    if (state.on) quietSync();
  }
  function clock(time) {
    const [h, m] = time.split(':').map(Number);
    return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  function blocked() {
    const app = phone();
    DB.ui.sheet({
      title: 'Notifications are off',
      body: `<p class="sheet-msg">${app ? 'Allow notifications for Chaze in your phone’s settings, then turn the reminder on again.' : 'Allow notifications for this app in your browser’s or phone’s settings, then turn the reminder on again.'}</p>
        <div class="sheet-btns"><button class="btn ${app ? 'ghost' : 'primary'}" data-a="close">Got it</button>${app ? '<button class="btn primary" data-a="open">Open settings</button>' : ''}</div>`,
      actions: (body, close) => body.addEventListener('click', (e) => {
        const a = e.target.closest('[data-a]');
        if (!a) return;
        if (a.dataset.a === 'open') app.notifySettings();
        close();
      })
    });
  }

  // ---------- Settings ----------
  const isOn = () => state.on && support() === 'ready' && allowed();
  function draw() {
    if (!box || !box.isConnected) return;
    const why = support();
    const note = {
      ready: 'A notification if you haven’t written anything that day',
      'old-app': 'Needs the newest Chaze app file. Install it over this one; nothing is lost.',
      install: 'On iPhone, add Chaze to your Home Screen first, then turn this on there.'
    }[why];
    box.innerHTML = `<label class="toggle"><span>Daily reminder<small>${note}</small></span><input type="checkbox" id="r-on" ${isOn() ? 'checked' : ''} ${why === 'ready' ? '' : 'disabled'}></label>
      ${isOn() ? `<label class="toggle"><span>Remind me at<small>It can arrive a few minutes late</small></span><input type="time" id="r-time" value="${state.time}"></label>` : ''}`;
    const on = box.querySelector('#r-on');
    on.addEventListener('change', () => { DB.ui.haptic('select'); if (on.checked) turnOn(); else turnOff(); });
    const time = box.querySelector('#r-time');
    if (time) time.addEventListener('change', () => setTime(time.value));
  }
  function mountSettings(el) {
    box = el;
    box.closest('.panel').hidden = support() === 'none';
    draw();
  }

  // ---------- the offer, once, after saving a workout ----------
  function offer() {
    if (state.asked || state.on || support() !== 'ready') return;
    setTimeout(() => {
      if (state.asked || document.hidden || document.querySelector('.sheet-wrap, .daycard-view, .gallery, .gate') ||
        /^(INPUT|TEXTAREA)$/.test(document.activeElement && document.activeElement.tagName)) return; // busy: next save
      write({ asked: true });
      DB.ui.sheet({
        title: 'Want a nudge tomorrow?',
        body: `<p class="sheet-msg">One notification a day, only if you haven’t written anything yet. You can change it in Settings.</p>
          <label class="field"><span>Remind me at</span><input type="time" id="r-offer" value="${state.time}"></label>
          <div class="sheet-btns"><button class="btn ghost" data-a="no">Not now</button><button class="btn primary" data-a="yes">Remind me</button></div>`,
        actions: (body, close) => body.addEventListener('click', (e) => {
          const a = e.target.closest('[data-a]');
          if (!a) return;
          const time = body.querySelector('#r-offer').value;
          close();
          if (a.dataset.a === 'yes') turnOn(time);
        })
      });
    }, OFFER_WAIT_MS);
  }

  function init() {
    DB.store.subscribe((what) => {
      if (what === 'erase') { if (state.on) turnOff(); write({ asked: false }); } else if ((what === 'entry' || what === 'import') && state.on) quietSync();
    });
    window.addEventListener('online', quietSync);
    // permission may have been changed in the phone's settings meanwhile, and a new day needs a new skip date
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { draw(); quietSync(); } });
    quietSync();
  }

  DB.reminders = { init, offer, mountSettings, support };
})(globalThis.DB = globalThis.DB || {});
