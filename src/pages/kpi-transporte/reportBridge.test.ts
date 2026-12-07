import { describe, expect, it, vi } from 'vitest';
import { GlobalRole, ModuleKey } from '@/types';
import type { AuthUser } from '@/types';
import { CONFIG_STORAGE_KEY, buildReportDocument, canEditKpiTransporte, readBridgeMessage } from './reportBridge';

const REPORT = '<!DOCTYPE html><html><head><title>Reporte</title><script src="x.js"></script></head><body></body></html>';

/** Runs the injected bridge against a fake browser and returns its pieces. */
function runBridge(html: string) {
  const script = /<script data-kpi-transporte-bridge>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!script) throw new Error('bridge script not injected');
  class FakeStorage {
    data = new Map<string, string>();
    getItem(key: string) { return this.data.get(key) ?? null; }
    setItem(key: string, value: string) { this.data.set(key, value); }
  }
  const localStorage = new FakeStorage();
  const parent = { postMessage: vi.fn() };
  const window = { localStorage };
  new Function('window', 'Storage', 'parent', script)(window, FakeStorage, parent);
  return { localStorage, parent };
}

describe('buildReportDocument', () => {
  it('injects the bridge before the report scripts run', () => {
    const html = buildReportDocument(REPORT, null);
    expect(html.indexOf('data-kpi-transporte-bridge')).toBeLessThan(html.indexOf('x.js'));
  });

  it('gives the report the shared configuration instead of the browser copy', () => {
    const { localStorage } = runBridge(buildReportDocument(REPORT, { flota: [{ Patente: 'AA123BB' }] }));
    localStorage.data.set(CONFIG_STORAGE_KEY, '{"flota":[]}');
    expect(JSON.parse(localStorage.getItem(CONFIG_STORAGE_KEY)!)).toEqual({ flota: [{ Patente: 'AA123BB' }] });
  });

  it('lets the report start from its defaults when nothing is shared yet', () => {
    const { localStorage } = runBridge(buildReportDocument(REPORT, null));
    expect(localStorage.getItem(CONFIG_STORAGE_KEY)).toBeNull();
  });

  it('sends configuration saves to the page and keeps them out of the browser', () => {
    const { localStorage, parent } = runBridge(buildReportDocument(REPORT, null));
    localStorage.setItem(CONFIG_STORAGE_KEY, '{"flota":[1]}');
    expect(parent.postMessage).toHaveBeenCalledWith({ source: 'kpi-transporte', type: 'config', config: { flota: [1] } }, '*');
    expect(localStorage.data.has(CONFIG_STORAGE_KEY)).toBe(false);
    expect(JSON.parse(localStorage.getItem(CONFIG_STORAGE_KEY)!)).toEqual({ flota: [1] });
  });

  it('leaves every other browser key alone', () => {
    const { localStorage, parent } = runBridge(buildReportDocument(REPORT, null));
    localStorage.setItem('lince_combustible_tema', 'oscuro');
    expect(localStorage.getItem('lince_combustible_tema')).toBe('oscuro');
    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it('keeps shared text that looks like a closing tag from breaking the page', () => {
    const html = buildReportDocument(REPORT, { observaciones: '</script><script>alert(1)</script>' });
    const { localStorage } = runBridge(html);
    expect(JSON.parse(localStorage.getItem(CONFIG_STORAGE_KEY)!).observaciones).toBe('</script><script>alert(1)</script>');
  });
});

describe('readBridgeMessage', () => {
  const frame = {} as Window;
  it('accepts a configuration sent by the report frame', () => {
    expect(readBridgeMessage({ source: frame, data: { source: 'kpi-transporte', type: 'config', config: { a: 1 } } }, frame))
      .toEqual({ a: 1 });
  });

  it.each([
    ['another window', { source: {} as Window, data: { source: 'kpi-transporte', type: 'config', config: {} } }],
    ['another message', { source: frame, data: { source: 'otra-cosa', type: 'config', config: {} } }],
    ['a non-object config', { source: frame, data: { source: 'kpi-transporte', type: 'config', config: [] } }],
  ])('ignores %s', (_label, event) => {
    expect(readBridgeMessage(event as never, frame)).toBeNull();
  });
});

describe('canEditKpiTransporte', () => {
  const user = (role?: string, globalRole = GlobalRole.USER) => ({
    globalRole,
    modules: role ? { [ModuleKey.KPI_TRANSPORTE]: { enabled: true, role } } : {},
  }) as unknown as AuthUser;

  it.each([
    ['a viewer', user('VIEWER'), false],
    ['an editor', user('EDITOR'), true],
    ['a module admin', user('ADMIN'), true],
    ['a superadmin without the module', user(undefined, GlobalRole.SUPERADMIN), true],
  ])('%s can edit: %s', (_label, u, expected) => {
    expect(canEditKpiTransporte(u)).toBe(expected);
  });
});
