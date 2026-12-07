import { describe, expect, it, vi } from 'vitest';
import { GlobalRole, ModuleKey } from '@/types';
import type { AuthUser } from '@/types';
import { CONFIG_STORAGE_KEY, buildReportDocument, canEditKpiTransporte, readBridgeMessage } from './reportBridge';

const REPORT = '<!DOCTYPE html><html><head><title>Reporte</title><script src="x.js"></script></head><body></body></html>';

/** Runs the injected bridge against a fake browser and returns its pieces. */
function runBridge(html: string, report?: { agregarArchivos?: (files: File[]) => Promise<void>; S?: unknown }) {
  const script = /<script data-kpi-transporte-bridge>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!script) throw new Error('bridge script not injected');
  const listeners: Record<string, ((e: unknown) => unknown)[]> = {};
  class FakeStorage {
    data = new Map<string, string>();
    getItem(key: string) { return this.data.get(key) ?? null; }
    setItem(key: string, value: string) { this.data.set(key, value); }
  }
  const localStorage = new FakeStorage();
  const parent = { postMessage: vi.fn() };
  const window: Record<string, unknown> = {
    localStorage,
    addEventListener: (type: string, fn: (e: unknown) => unknown) => { (listeners[type] ??= []).push(fn); },
  };
  new Function('window', 'Storage', 'parent', 'S', script)(window, FakeStorage, parent, report?.S);
  if (report?.agregarArchivos) window.agregarArchivos = report.agregarArchivos;
  const fire = async (type: string, event: unknown = {}) => { for (const fn of listeners[type] ?? []) await fn(event); };
  return { localStorage, parent, window, fire };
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

describe('month files bridge', () => {
  const file = (name: string, size = 3) => new File(['x'.repeat(size)], name, { lastModified: 1700 });

  function reportWithTypes(tipos: Record<string, string>) {
    const S = { archivos: [] as { nombre: string; tam: number; tipo: string; estado: string }[] };
    const received: File[][] = [];
    const agregarArchivos = vi.fn(async (files: File[]) => {
      received.push(files);
      for (const f of files) {
        const tipo = tipos[f.name] ?? 'desconocido';
        S.archivos.push({ nombre: f.name, tam: f.size, tipo, estado: tipo === 'desconocido' ? 'err' : 'ok' });
      }
    });
    return { S, agregarArchivos, received };
  }

  it('sends the page only the files the report recognized as month inputs', async () => {
    const report = reportWithTypes({ 'YPF.xlsx': 'ypf', 'Sat AA123BB.xlsx': 'satelital', 'Form.xlsx': 'form', 'Config.xlsx': 'config' });
    const { window, fire, parent } = runBridge(buildReportDocument(REPORT, null), report);
    await fire('DOMContentLoaded');
    const files = [file('YPF.xlsx'), file('Sat AA123BB.xlsx'), file('Form.xlsx'), file('Config.xlsx'), file('Otro.xlsx')];
    await (window.agregarArchivos as (f: File[]) => Promise<void>)(files);
    expect(report.received).toEqual([files]);
    expect(parent.postMessage).toHaveBeenCalledTimes(1);
    const [message] = parent.postMessage.mock.calls[0];
    expect(message).toMatchObject({ source: 'kpi-transporte', type: 'files' });
    expect((message.files as File[]).map((f) => f.name)).toEqual(['YPF.xlsx', 'Sat AA123BB.xlsx', 'Form.xlsx']);
  });

  it('loads the stored files into the report without sending them back', async () => {
    const report = reportWithTypes({ 'YPF.xlsx': 'ypf' });
    const { fire, parent } = runBridge(buildReportDocument(REPORT, null), report);
    await fire('DOMContentLoaded');
    await fire('message', {
      source: parent,
      data: { source: 'kpi-transporte', type: 'load-files', files: [{ name: 'YPF.xlsx', lastModified: 1700, bytes: new Uint8Array([1, 2, 3]).buffer }] },
    });
    expect(report.received[0].map((f) => [f.name, f.size, f.lastModified])).toEqual([['YPF.xlsx', 3, 1700]]);
    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it('ignores stored files offered by any window other than the page', async () => {
    const report = reportWithTypes({ 'YPF.xlsx': 'ypf' });
    const { fire } = runBridge(buildReportDocument(REPORT, null), report);
    await fire('DOMContentLoaded');
    await fire('message', { source: {}, data: { source: 'kpi-transporte', type: 'load-files', files: [{ name: 'YPF.xlsx', bytes: new ArrayBuffer(1) }] } });
    expect(report.received).toEqual([]);
  });

  it('leaves a report without the file entry point untouched', async () => {
    const { fire, window } = runBridge(buildReportDocument(REPORT, null), { S: { archivos: [] } });
    await fire('DOMContentLoaded');
    expect(window.agregarArchivos).toBeUndefined();
  });
});
