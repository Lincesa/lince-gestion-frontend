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
