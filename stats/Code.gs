/**
 * Usage stats for the app, kept in your own Google Sheet.
 *
 * Set up once (see stats/README.md): paste this into Extensions > Apps Script,
 * run setup(), then deploy as a web app. The app sends one small message per
 * visit, with nothing about workouts and no names.
 *
 * Tabs: "Overview" (totals), "Users" (one row per anonymous user), "Daily" (visits per day),
 * "Accounts" (each person's journal, encrypted on their device; unreadable here), "Feedback".
 * The stats page (stats.html on the app's site) reads them back, only with the password below.
 */
// Change this to a password only you know, at least 8 characters, here in the Apps Script editor.
// Never save your real password in the app's public code.
var PASSWORD = 'change-me';
var USER_HEADERS = ['User ID', 'First visit', 'Last visit', 'Visits', 'Installed', 'Installed seen', 'Last opened as', 'Browser', 'Device', 'App version'];
var MAX_USERS = 20000; // a stop for junk traffic
var MAX_WRONG = 10; // wrong passwords before reading pauses for 10 minutes
var MAX_ACCOUNTS = 20000;
var MAX_JOURNAL = 4000000; // characters in one saved journal
var PART = 45000; // a sheet cell holds 50,000 characters, so a journal is split across cells
var MAX_FEEDBACK = 5000;
var FEEDBACK_HEADERS = ['ID', 'Sent', 'Name', 'Feeling (1 to 5)', 'Drawbacks', 'Ideas and improvements', 'Likes most', 'Recommend (0 to 10)', 'Card pictures wanted', 'Device', 'Browser', 'App version'];
var ACCOUNT_HEADERS = ['Account', 'Check', 'Revision', 'Updated', 'Parts', 'Journal (locked; only its owner can open it)'];

function setup() {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  var overview = tab_(book, 'Overview');
  var users = tab_(book, 'Users');
  var daily = tab_(book, 'Daily');
  users.getRange(1, 1, 1, USER_HEADERS.length).setValues([USER_HEADERS]).setFontWeight('bold');
  users.setFrozenRows(1);
  users.getRange('B:C').setNumberFormat('d mmm yyyy, h:mm');
  users.getRange('F:F').setNumberFormat('d mmm yyyy, h:mm');
  daily.getRange(1, 1, 1, 3).setValues([['Date', 'Visits', 'New users']]).setFontWeight('bold');
  daily.setFrozenRows(1);
  daily.getRange('A:A').setNumberFormat('d mmm yyyy');

  overview.clear();
  overview.getRange('A1').setValue('Overview').setFontWeight('bold').setFontSize(16);
  var rows = [
    ['Users', '=COUNTA(Users!A2:A)'],
    ['Installed the app', '=COUNTIF(Users!E2:E,"Yes")'],
    ['Not installed', '=B3-B4'],
    ['Total visits', '=SUM(Users!D2:D)'],
    ['Active today', '=COUNTIF(Users!C2:C,">="&TODAY())'],
    ['Active in the last 7 days', '=COUNTIF(Users!C2:C,">="&(TODAY()-6))'],
    ['New in the last 7 days', '=COUNTIF(Users!B2:B,">="&(TODAY()-6))']
  ];
  overview.getRange(3, 1, rows.length, 2).setValues(rows);
  overview.getRange('A11').setValue('By browser').setFontWeight('bold');
  overview.getRange('A12').setFormula('=IFERROR(QUERY(Users!H2:H,"select H, count(H) where H is not null group by H label H \'\', count(H) \'\'",0),"No users yet")');
  overview.getRange('D11').setValue('By device').setFontWeight('bold');
  overview.getRange('D12').setFormula('=IFERROR(QUERY(Users!I2:I,"select I, count(I) where I is not null group by I label I \'\', count(I) \'\'",0),"No users yet")');
  overview.setColumnWidth(1, 220);
  overview.getCharts().forEach(function (c) { overview.removeChart(c); });
  overview.insertChart(overview.newChart().asColumnChart().addRange(daily.getRange('A:B'))
    .setNumHeaders(1).setOption('title', 'Visits per day').setOption('legend', { position: 'none' })
    .setPosition(3, 4, 0, 0).setOption('height', 150).build());
}

function tab_(book, name) {
  return book.getSheetByName(name) || book.insertSheet(name);
}

/** Answers the stats page: the data only for the right password, with a pause after many wrong ones. */
function answer_(key) {
  var reply = json_;
  if (PASSWORD === 'change-me' || PASSWORD.length < 8) return reply({ error: 'not-set' });
  var cache = CacheService.getScriptCache();
  var wrong = Number(cache.get('wrong')) || 0;
  if (wrong >= MAX_WRONG) return reply({ error: 'locked' });
  if (key !== PASSWORD) {
    cache.put('wrong', String(wrong + 1), 600);
    return reply({ error: 'wrong-password' });
  }
  return reply({ data: read_() });
}

function read_() {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  var zone = book.getSpreadsheetTimeZone();
  var rows = function (name, width) {
    var sheet = book.getSheetByName(name);
    var last = sheet ? sheet.getLastRow() : 0;
    return last > 1 ? sheet.getRange(2, 1, last - 1, width).getValues() : [];
  };
  var time = function (v) { return v ? new Date(v).getTime() : 0; };
  return {
    generated: Date.now(),
    users: rows('Users', USER_HEADERS.length).filter(function (r) { return r[0]; }).map(function (r) {
      return { id: String(r[0]), first: time(r[1]), last: time(r[2]), visits: Number(r[3]) || 0, installed: r[4] === 'Yes' ? 'Yes' : 'No',
        installedAt: time(r[5]), opened: String(r[6]), browser: String(r[7]), device: String(r[8]), version: String(r[9]) };
    }),
    daily: rows('Daily', 3).filter(function (r) { return r[0]; }).map(function (r) {
      return { date: Utilities.formatDate(new Date(r[0]), zone, 'yyyy-MM-dd'), visits: Number(r[1]) || 0, fresh: Number(r[2]) || 0 };
    }),
    feedback: rows('Feedback', FEEDBACK_HEADERS.length).filter(function (r) { return r[0]; }).reverse().slice(0, 500).map(function (r) {
      return { sent: time(r[1]), name: String(r[2]), feeling: Number(r[3]) || 0, drawbacks: String(r[4]), ideas: String(r[5]), likes: String(r[6]),
        recommend: r[7] === '' ? '' : Number(r[7]), wanted: String(r[8]), device: String(r[9]), browser: String(r[10]), version: String(r[11]) };
    })
  };
}

/** The app posts visits and saved journals here; the stats page posts { action: 'read', key }. */
function doPost(e) {
  var reply = ContentService.createTextOutput('ok');
  var data;
  var size;
  try {
    if (!e || !e.postData) return reply;
    size = e.postData.contents.length;
    if (size > MAX_JOURNAL + 1000) return json_({ error: 'too-big' });
    data = JSON.parse(e.postData.contents);
  } catch (err) { return reply; }
  if (data && data.action === 'account') return account_(data);
  if (data && data.action === 'feedback' && size <= 10000) return feedback_(data);
  if (size > 1000) return reply;
  if (data && data.action === 'read') return answer_(String(data.key || ''));
  if (!data || !/^[a-z0-9-]{8,40}$/i.test(data.id) || (data.event !== 'visit' && data.event !== 'install')) return reply;

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    record_(data);
  } finally {
    lock.releaseLock();
  }
  return reply;
}

function json_(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

/** One row for each person's feedback. A repeat of the same answer is not written twice. */
function feedback_(d) {
  // a leading apostrophe keeps typed text from being run as a formula
  var words = function (v) {
    var s = String(v || '').slice(0, 1000).trim();
    return /^[=+\-@]/.test(s) ? "'" + s : s;
  };
  var feeling = Number(d.feeling);
  if (!/^[a-z0-9-]{8,40}$/i.test(d.id) || !(feeling >= 1 && feeling <= 5) || !words(d.drawbacks) || !words(d.ideas)) return json_({ error: 'bad' });
  var recommend = d.recommend === '' || d.recommend == null ? '' : Math.max(0, Math.min(10, Number(d.recommend) || 0));

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var book = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = book.getSheetByName('Feedback');
    if (!sheet) {
      sheet = tab_(book, 'Feedback');
      sheet.getRange(1, 1, 1, FEEDBACK_HEADERS.length).setValues([FEEDBACK_HEADERS]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    var last = sheet.getLastRow();
    if (last > 1 && sheet.getRange(2, 1, last - 1, 1).createTextFinder(d.id).matchEntireCell(true).findNext()) return json_({ ok: true });
    if (last > MAX_FEEDBACK) return json_({ error: 'full' });
    sheet.getRange(last + 1, 1, 1, FEEDBACK_HEADERS.length).setValues([[d.id, new Date(), words(d.name).slice(0, 41), feeling,
      words(d.drawbacks), words(d.ideas), words(d.likes), recommend, words(d.wanted), clean_(d.device), clean_(d.browser), clean_(d.version)]]);
    return json_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Saved journals. The app encrypts them before sending, and sends a key derived from the
 * password, never the password itself. Only a fingerprint of that key is kept here.
 */
function account_(d) {
  var hex64 = /^[a-f0-9]{64}$/;
  if (!hex64.test(d.user) || !hex64.test(d.key)) return json_({ error: 'bad' });
  var writes = d.op === 'create' || d.op === 'save';
  if (writes && (typeof d.data !== 'string' || !d.data || !/^[A-Za-z0-9+\/=]+$/.test(d.data))) return json_({ error: 'bad' });
  if (writes && d.data.length > MAX_JOURNAL) return json_({ error: 'too-big' });

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var cache = CacheService.getScriptCache();
    var tries = 'wrong-' + d.user;
    var wrong = Number(cache.get(tries)) || 0;
    if (wrong >= MAX_WRONG) return json_({ error: 'locked' });

    var book = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = book.getSheetByName('Accounts');
    if (!sheet) {
      sheet = tab_(book, 'Accounts');
      sheet.getRange(1, 1, 1, ACCOUNT_HEADERS.length).setValues([ACCOUNT_HEADERS]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    var last = sheet.getLastRow();
    // the letters in front keep the sheet from reading these as numbers or formulas
    var found = last > 1 ? sheet.getRange(2, 1, last - 1, 1).createTextFinder('u' + d.user).matchEntireCell(true).findNext() : null;
    var check = 'v' + fingerprint_(d.key);

    if (d.op === 'create') {
      if (found) return json_({ error: 'taken' });
      if (last > MAX_ACCOUNTS) return json_({ error: 'full' });
      store_(sheet, last + 1, d, check, 1, 0);
      return json_({ rev: 1 });
    }
    if (!found) return json_({ error: 'no-account' });
    var at = found.getRow();
    var head = sheet.getRange(at, 1, 1, 5).getValues()[0];
    if (head[1] !== check) {
      cache.put(tries, String(wrong + 1), 600);
      return json_({ error: 'wrong-password' });
    }
    var rev = Number(head[2]);
    var parts = Number(head[4]);
    var journal = function () {
      return sheet.getRange(at, 6, 1, parts).getValues()[0].map(function (p) { return String(p).slice(1); }).join('');
    };
    if (d.op === 'load') return json_(d.rev === rev ? { same: true, rev: rev } : { rev: rev, data: journal() });
    if (d.op === 'save') {
      // saved from another device since this one last looked
      if (d.base !== rev) return json_({ error: 'stale', rev: rev, data: journal() });
      store_(sheet, at, d, check, rev + 1, parts);
      return json_({ rev: rev + 1 });
    }
    if (d.op === 'delete') {
      sheet.deleteRow(at);
      return json_({ ok: true });
    }
    return json_({ error: 'bad' });
  } finally {
    lock.releaseLock();
  }
}

function store_(sheet, at, d, check, rev, oldParts) {
  var parts = [];
  for (var i = 0; i < d.data.length; i += PART) parts.push('b' + d.data.slice(i, i + PART));
  var row = ['u' + d.user, check, rev, new Date(), parts.length].concat(parts);
  while (row.length < 5 + oldParts) row.push('');
  if (row.length > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), row.length - sheet.getMaxColumns());
  sheet.getRange(at, 1, 1, row.length).setValues([row]);
}

function fingerprint_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

/** Keeps only plain characters, so nothing sent can act as a spreadsheet formula. */
function clean_(value) {
  return String(value || '').replace(/[^A-Za-z0-9 .\/()-]/g, '').replace(/^[^A-Za-z0-9]+/, '').slice(0, 40);
}

function record_(data) {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  var users = book.getSheetByName('Users');
  var now = new Date();
  var visit = data.event === 'visit';
  var installed = data.installed === true || data.event === 'install';
  var last = users.getLastRow();
  var found = last > 1 ? users.getRange(2, 1, last - 1, 1).createTextFinder(data.id).matchEntireCell(true).findNext() : null;
  var isNew = !found;
  if (isNew && last > MAX_USERS) return;
  var row = isNew ? [data.id, now, now, 0, 'No', '', '', '', '', ''] : users.getRange(found.getRow(), 1, 1, USER_HEADERS.length).getValues()[0];
  row[2] = now;
  if (visit) row[3] = Number(row[3]) + 1;
  if (installed && row[4] !== 'Yes') { row[4] = 'Yes'; row[5] = now; }
  if (visit) row[6] = data.standalone === true ? 'Installed app' : 'Browser tab';
  row[7] = clean_(data.browser);
  row[8] = clean_(data.device);
  row[9] = clean_(data.version);
  users.getRange(isNew ? last + 1 : found.getRow(), 1, 1, USER_HEADERS.length).setValues([row]);
  countDay_(book.getSheetByName('Daily'), now, visit, isNew);
}

function countDay_(daily, now, visit, isNew) {
  var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var last = daily.getLastRow();
  var row = last > 1 ? daily.getRange(last, 1, 1, 3).getValues()[0] : null;
  var same = row && new Date(row[0]).getTime() === today.getTime();
  if (!same) row = [today, 0, 0];
  if (visit) row[1] = Number(row[1]) + 1;
  if (isNew) row[2] = Number(row[2]) + 1;
  daily.getRange(same ? last : last + 1, 1, 1, 3).setValues([row]);
}
