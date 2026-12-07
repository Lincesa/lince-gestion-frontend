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
