import { GlobalRole, ModuleKey, type AuthUser } from '@/types';

/** localStorage key under which the report keeps its configuration. */
export const CONFIG_STORAGE_KEY = 'lince_combustible_config_v3';
const MESSAGE_SOURCE = 'kpi-transporte';

export type ReportConfig = Record<string, unknown>;

/**
 * Runs inside the report before its own scripts. Only the configuration key is
 * redirected: reads return the shared copy and writes go to the page, which saves
 * them for everyone. Every other key (theme, etc.) still uses the browser.
 */
function bridgeScript(config: ReportConfig | null): string {
  // "<" escaped so shared text such as "</script>" cannot end the script early.
  const shared = JSON.stringify(config).replace(/</g, '\\u003c');
  return `(function () {
  var KEY = ${JSON.stringify(CONFIG_STORAGE_KEY)};
  var shared = ${shared};
  var store = window.localStorage;
  var getItem = Storage.prototype.getItem;
  var setItem = Storage.prototype.setItem;
  Storage.prototype.getItem = function (key) {
    if (this === store && key === KEY) return shared == null ? null : JSON.stringify(shared);
    return getItem.apply(this, arguments);
  };
  Storage.prototype.setItem = function (key, value) {
    if (this === store && key === KEY) {
      shared = JSON.parse(value);
      parent.postMessage({ source: ${JSON.stringify(MESSAGE_SOURCE)}, type: 'config', config: shared }, '*');
      return;
    }
    return setItem.apply(this, arguments);
  };

  // Month files (Trello #113). The report's UI code is private (wrapped in a
  // function), so only its DOM and its global engine are used: user picks and
  // drops are observed before the report handles them and classified with the
  // report's own Motor.detectarTipo; stored files are fed through #inpArchivos.
  var SOURCE = ${JSON.stringify(MESSAGE_SOURCE)};
  var STORED_TYPES = ['ypf', 'satelital', 'form'];
  var feeding = false;
  function isExcel(f) { return /\\.xlsx?$/i.test(f.name) && f.name.indexOf('~$') !== 0; }
  async function forward(files) {
    var month = [];
    for (var i = 0; i < files.length; i++) {
      if (!isExcel(files[i])) continue;
      try {
        var wb = window.XLSX.read(await files[i].arrayBuffer(), { type: 'array' });
        if (STORED_TYPES.indexOf(window.Motor.detectarTipo(window.XLSX, wb)) >= 0) month.push(files[i]);
      } catch (e) { /* the report shows its own error for this file */ }
    }
    if (month.length) parent.postMessage({ source: SOURCE, type: 'files', files: month }, '*');
  }
  function collect(entries) {
    var files = [];
    function read(entry) {
      return new Promise(function (done) {
        if (entry.isFile) entry.file(function (f) { files.push(f); done(); }, function () { done(); });
        else if (entry.isDirectory) {
          var reader = entry.createReader(), all = [];
          var next = function () {
            reader.readEntries(async function (batch) {
              if (!batch.length) { for (var i = 0; i < all.length; i++) await read(all[i]); done(); }
              else { all.push.apply(all, batch); next(); }
            }, function () { done(); });
          };
          next();
        } else done();
      });
    }
    return entries.reduce(function (p, e) { return p.then(function () { return read(e); }); }, Promise.resolve())
      .then(function () { return files; });
  }
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (feeding || !t || (t.id !== 'inpArchivos' && t.id !== 'inpCarpeta')) return;
    forward(Array.prototype.slice.call(t.files || []));
  }, true);
  document.addEventListener('drop', function (e) {
    var t = e.target, dt = e.dataTransfer;
    if (feeding || !dt || !t || !t.closest || !t.closest('#drop')) return;
    var items = dt.items ? Array.prototype.slice.call(dt.items) : [];
    if (items.length && items[0].webkitGetAsEntry) {
      collect(items.map(function (it) { return it.webkitGetAsEntry(); }).filter(Boolean)).then(forward);
    } else forward(Array.prototype.slice.call(dt.files || []));
  }, true);
  window.addEventListener('message', function (event) {
    var data = event.data;
    if (event.source !== parent || !data || data.source !== SOURCE || data.type !== 'load-files') return;
    var input = document.getElementById('inpArchivos');
    if (!input || !data.files.length) return;
    var transfer = new DataTransfer();
    data.files.forEach(function (f) {
      transfer.items.add(new File([f.bytes], f.name, { lastModified: f.lastModified || Date.now() }));
    });
    feeding = true;
    try {
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } finally {
      feeding = false;
    }
  });

  // Receipts (Trello #114). The report keeps them in IndexedDB
  // 'lince_combustible_adjuntos' / 'adj' as { nombre, tipo, data }. Writes and
  // deletes there are sent to the page; a receipt missing on this computer is
  // fetched from the page when its link is opened, then the report opens it.
  var RECEIPTS_DB = 'lince_combustible_adjuntos';
  var RECEIPTS_STORE = 'adj';
  var restoring = false;
  var passThrough = false;
  var waiting = {};
  // Browsers only let a click open a new tab for a few seconds; past that the
  // report's window.open would be blocked silently, so the user clicks again.
  var OPEN_WINDOW_MS = 4000;
  function isReceiptStore(store) {
    try { return store.name === RECEIPTS_STORE && store.transaction.db.name === RECEIPTS_DB; } catch (e) { return false; }
  }
  var putReceipt = IDBObjectStore.prototype.put;
  var deleteReceipt = IDBObjectStore.prototype.delete;
  IDBObjectStore.prototype.put = function (value, key) {
    var request = putReceipt.apply(this, arguments);
    if (!restoring && isReceiptStore(this) && typeof key === 'string' && value && typeof value.data === 'string') {
      parent.postMessage({ source: SOURCE, type: 'adjunto', accion: 'guardar', id: key,
        rec: { nombre: value.nombre, tipo: value.tipo, data: value.data } }, '*');
    }
    return request;
  };
  IDBObjectStore.prototype.delete = function (key) {
    var request = deleteReceipt.apply(this, arguments);
    if (!restoring && isReceiptStore(this) && typeof key === 'string') {
      parent.postMessage({ source: SOURCE, type: 'adjunto', accion: 'quitar', id: key }, '*');
    }
    return request;
  };
  function openReceipts() {
    return new Promise(function (done) {
      try {
        var request = indexedDB.open(RECEIPTS_DB, 1);
        request.onupgradeneeded = function () { request.result.createObjectStore(RECEIPTS_STORE); };
        request.onsuccess = function () { done(request.result); };
        request.onerror = function () { done(null); };
      } catch (e) { done(null); }
    });
  }
  function hasLocally(id) {
    return openReceipts().then(function (db) {
      return new Promise(function (done) {
        if (!db) return done(false);
        try {
          var count = db.transaction(RECEIPTS_STORE, 'readonly').objectStore(RECEIPTS_STORE).count(id);
          count.onsuccess = function () { done(count.result > 0); };
          count.onerror = function () { done(false); };
        } catch (e) { done(false); }
      });
    });
  }
  function keepLocally(id, rec) {
    return openReceipts().then(function (db) {
      return new Promise(function (done) {
        if (!db || !rec) return done();
        try {
          var tx = db.transaction(RECEIPTS_STORE, 'readwrite');
          restoring = true;
          try { tx.objectStore(RECEIPTS_STORE).put(rec, id); } finally { restoring = false; }
          tx.oncomplete = function () { done(); };
          tx.onerror = function () { done(); };
        } catch (e) { done(); }
      });
    });
  }
  document.addEventListener('click', function (e) {
    if (passThrough) return;
    var link = e.target && e.target.closest && e.target.closest('[data-adj-open]');
    if (!link) return;
    var id = link.getAttribute('data-adj-open');
    var clickedAt = Date.now();
    e.preventDefault();
    e.stopImmediatePropagation();
    hasLocally(id)
      .then(function (local) {
        if (local) return;
        return new Promise(function (done) {
          waiting[id] = done;
          parent.postMessage({ source: SOURCE, type: 'adjunto', accion: 'pedir', id: id }, '*');
        });
      })
      .then(function () {
        if (Date.now() - clickedAt > OPEN_WINDOW_MS) {
          parent.postMessage({ source: SOURCE, type: 'adjunto', accion: 'listo', id: id }, '*');
          return;
        }
        passThrough = true;
        try { link.click(); } finally { passThrough = false; }
      });
  }, true);
  window.addEventListener('message', function (event) {
    var data = event.data;
    if (event.source !== parent || !data || data.source !== SOURCE || data.type !== 'adjunto-data') return;
    keepLocally(data.id, data.rec).then(function () {
      var done = waiting[data.id];
      delete waiting[data.id];
      if (done) done();
    });
  });
})();`;
}

/** The report HTML, unchanged, with the configuration bridge as its first script. */
export function buildReportDocument(reportHtml: string, config: ReportConfig | null): string {
  const tag = '<script data-kpi-transporte-bridge>' + bridgeScript(config) + '</script>';
  const head = /<head[^>]*>/i.exec(reportHtml);
  if (!head) return tag + reportHtml;
  const at = head.index + head[0].length;
  return reportHtml.slice(0, at) + tag + reportHtml.slice(at);
}

/** Month files the report recognized after a user added them, or null for any other message. */
export function readFilesMessage(event: Pick<MessageEvent, 'source' | 'data'>, frame: Window | null): File[] | null {
  if (!frame || event.source !== frame) return null;
  const data = event.data as { source?: unknown; type?: unknown; files?: unknown } | null;
  if (!data || data.source !== MESSAGE_SOURCE || data.type !== 'files' || !Array.isArray(data.files)) return null;
  return data.files.filter((f): f is File => f instanceof File);
}

export type ReceiptRecord = { nombre: string; tipo: string; data: string };
export type ReceiptMessage =
  | { accion: 'guardar'; id: string; rec: ReceiptRecord }
  | { accion: 'quitar'; id: string }
  | { accion: 'pedir'; id: string }
  | { accion: 'listo'; id: string };

/** A receipt the report attached, removed or needs, or null for any other message. */
export function readReceiptMessage(event: Pick<MessageEvent, 'source' | 'data'>, frame: Window | null): ReceiptMessage | null {
  if (!frame || event.source !== frame) return null;
  const data = event.data as { source?: unknown; type?: unknown; accion?: unknown; id?: unknown; rec?: ReceiptRecord } | null;
  if (!data || data.source !== MESSAGE_SOURCE || data.type !== 'adjunto' || typeof data.id !== 'string') return null;
  if (data.accion === 'guardar' && data.rec && typeof data.rec.data === 'string') return { accion: 'guardar', id: data.id, rec: data.rec };
  if (data.accion === 'quitar' || data.accion === 'pedir' || data.accion === 'listo') return { accion: data.accion, id: data.id };
  return null;
}

/** Answer to a receipt request: the stored receipt, or null when it is not stored. */
export function receiptDataMessage(id: string, rec: ReceiptRecord | null) {
  return { source: MESSAGE_SOURCE, type: 'adjunto-data', id, rec };
}

/** Message that feeds stored month files into the report. */
export function loadFilesMessage(files: { name: string; lastModified: number | null; bytes: ArrayBuffer }[]) {
  return { source: MESSAGE_SOURCE, type: 'load-files', files };
}

/** The configuration posted by the report frame, or null for any other message. */
export function readBridgeMessage(
  event: Pick<MessageEvent, 'source' | 'data'>,
  frame: Window | null,
): ReportConfig | null {
  if (!frame || event.source !== frame) return null;
  const data = event.data as { source?: unknown; type?: unknown; config?: unknown } | null;
  if (!data || data.source !== MESSAGE_SOURCE || data.type !== 'config') return null;
  const { config } = data;
  return config && typeof config === 'object' && !Array.isArray(config) ? (config as ReportConfig) : null;
}

/** Module editors (and superadmins) save the shared configuration; viewers only read it. */
export function canEditKpiTransporte(user: AuthUser): boolean {
  if (user.globalRole === GlobalRole.SUPERADMIN) return true;
  const role = user.modules[ModuleKey.KPI_TRANSPORTE]?.role;
  return role === 'EDITOR' || role === 'ADMIN';
}
