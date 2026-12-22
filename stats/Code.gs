/**
 * Usage stats for the app, kept in your own Google Sheet.
 *
 * Set up once (see stats/README.md): paste this into Extensions > Apps Script,
 * run setup(), then deploy as a web app. The app sends one small message per
 * visit. Nothing about workouts, and no names, is ever sent.
 *
 * Tabs: "Overview" (totals), "Users" (one row per anonymous user), "Daily" (visits per day).
 * The stats page (stats.html on the app's site) reads them back, only with the password below.
 */
// Change this to a password only you know, at least 8 characters, here in the Apps Script editor.
// Never save your real password in the app's public code.
var PASSWORD = 'change-me';
var USER_HEADERS = ['User ID', 'First visit', 'Last visit', 'Visits', 'Installed', 'Installed seen', 'Last opened as', 'Browser', 'Device', 'App version'];
var MAX_USERS = 20000; // a stop for junk traffic
var MAX_WRONG = 10; // wrong passwords before reading pauses for 10 minutes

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
  var reply = function (body) {
    return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
  };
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
    })
  };
}

/** The app posts visits here; the stats page posts { action: 'read', key } to get the numbers. */
function doPost(e) {
  var reply = ContentService.createTextOutput('ok');
  var data;
  try {
    if (!e || !e.postData || e.postData.contents.length > 1000) return reply;
    data = JSON.parse(e.postData.contents);
  } catch (err) { return reply; }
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
