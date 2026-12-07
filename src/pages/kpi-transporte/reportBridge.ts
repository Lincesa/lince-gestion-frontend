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

  // Month files (Trello #113). agregarArchivos is the report's single entry point
  // (folder, picker and drag & drop). Stored files are fed through the original;
  // files a user adds are sent to the page once the report recognized them.
  var STORED_TYPES = ['ypf', 'satelital', 'form'];
  window.addEventListener('DOMContentLoaded', function () {
    var original = window.agregarArchivos;
    if (typeof original !== 'function') return;
    window.agregarArchivos = async function (files) {
      var list = Array.prototype.slice.call(files || []);
      await original.call(this, list);
      var month = list.filter(function (f) {
        return S.archivos.some(function (a) {
          return a.nombre === f.name && a.tam === f.size && a.estado === 'ok' && STORED_TYPES.indexOf(a.tipo) >= 0;
        });
      });
      if (month.length) parent.postMessage({ source: ${JSON.stringify(MESSAGE_SOURCE)}, type: 'files', files: month }, '*');
    };
    window.addEventListener('message', async function (event) {
      var data = event.data;
      if (event.source !== parent || !data || data.source !== ${JSON.stringify(MESSAGE_SOURCE)} || data.type !== 'load-files') return;
      await original(data.files.map(function (f) {
        return new File([f.bytes], f.name, { lastModified: f.lastModified || Date.now() });
      }));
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
