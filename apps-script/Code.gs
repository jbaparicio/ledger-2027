/**
 * 2027 Ledger — Google Drive storage for the app.
 * Runs inside YOUR Google account. It keeps everything in a Drive folder called "2027 Ledger":
 *   ledger-2027.json      the app's data
 *   snapshots/            a dated copy after every weekly review
 *   photos/               milestone photos (JPEG)
 * Only requests that carry your secret key (Script properties > LEDGER_KEY) are answered.
 */
var FOLDER_NAME = '2027 Ledger';
var DATA_FILE = 'ledger-2027.json';

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var key = PropertiesService.getScriptProperties().getProperty('LEDGER_KEY');
    if (!key || req.key !== key) return out({ ok: false, error: 'wrong key' });
    switch (req.action) {
      case 'load': return out({ ok: true, data: loadData() });
      case 'save': return out(saveData(req.data, req.snapshot));
      case 'photoPut': return out(photoPut(req.id, req.dataUrl));
      case 'photoGet': return out(photoGet(req.id));
      default: return out({ ok: false, error: 'unknown action' });
    }
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

function doGet() {
  return ContentService.createTextOutput('2027 Ledger storage is running.');
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function folder_() {
  var it = DriveApp.getFoldersByName(FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER_NAME);
}
function sub_(name) {
  var f = folder_(), it = f.getFoldersByName(name);
  return it.hasNext() ? it.next() : f.createFolder(name);
}
function file_(folder, name) {
  var it = folder.getFilesByName(name);
  return it.hasNext() ? it.next() : null;
}

function loadData() {
  var f = file_(folder_(), DATA_FILE);
  if (f) return JSON.parse(f.getBlob().getDataAsString());
  // First run: start from the starter data in Seed.gs if it exists.
  if (typeof SEED !== 'undefined') {
    var seed = JSON.parse(JSON.stringify(SEED));
    seed.updatedAt = Date.now();
    folder_().createFile(DATA_FILE, JSON.stringify(seed), 'application/json');
    return seed;
  }
  return null;
}

function saveData(data, snapshot) {
  if (!data || !data.areas) return { ok: false, error: 'bad data' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var text = JSON.stringify(data);
    var folder = folder_();
    var f = file_(folder, DATA_FILE);
    if (f) f.setContent(text); else folder.createFile(DATA_FILE, text, 'application/json');
    if (snapshot) {
      var stamp = Utilities.formatDate(new Date(), 'Europe/Berlin', 'yyyy-MM-dd_HHmm');
      sub_('snapshots').createFile('ledger-' + stamp + '.json', text, 'application/json');
    }
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function photoPut(id, dataUrl) {
  if (!/^p_[a-z0-9]+$/i.test(id)) return { ok: false, error: 'bad id' };
  var m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(dataUrl || '');
  if (!m) return { ok: false, error: 'bad image' };
  var photos = sub_('photos');
  var old = file_(photos, id + '.jpg');
  if (old) old.setTrashed(true);
  photos.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], id + '.jpg'));
  return { ok: true };
}

function photoGet(id) {
  if (!/^p_[a-z0-9]+$/i.test(id)) return { ok: false, error: 'bad id' };
  var f = file_(sub_('photos'), id + '.jpg');
  if (!f) return { ok: true, dataUrl: null };
  var b = f.getBlob();
  return { ok: true, dataUrl: 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) };
}

/** Run this once from the editor (select "setup", press Run). It creates the folder and a secret key. */
function setup() {
  folder_(); sub_('photos'); sub_('snapshots');
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('LEDGER_KEY');
  if (!key) { key = Utilities.getUuid().replace(/-/g, ''); props.setProperty('LEDGER_KEY', key); }
  Logger.log('Your secret key (paste it into the app once): ' + key);
  loadData();
}
