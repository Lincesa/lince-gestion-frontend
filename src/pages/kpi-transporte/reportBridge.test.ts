import { describe, expect, it, vi } from 'vitest';
import { GlobalRole, ModuleKey } from '@/types';
import type { AuthUser } from '@/types';
import { CONFIG_STORAGE_KEY, buildReportDocument, canEditKpiTransporte, readBridgeMessage } from './reportBridge';
import reportHtml from './reporte-combustible.html?raw';

const REPORT = '<!DOCTYPE html><html><head><title>Reporte</title><script src="x.js"></script></head><body></body></html>';

/** Runs the injected bridge against a fake browser and returns its pieces. */
function runBridge(html: string, tipos: Record<string, string> = {}) {
  const script = /<script data-kpi-transporte-bridge>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!script) throw new Error('bridge script not injected');
  class FakeStorage {
    data = new Map<string, string>();
    getItem(key: string) { return this.data.get(key) ?? null; }
    setItem(key: string, value: string) { this.data.set(key, value); }
  }
  const localStorage = new FakeStorage();
  const parent = { postMessage: vi.fn() };
  const docListeners: Record<string, ((e: unknown) => unknown)[]> = {};
  const winListeners: Record<string, ((e: unknown) => unknown)[]> = {};
  const reportReceived: File[][] = [];
  const input = {
    id: 'inpArchivos',
    files: [] as File[],
    // the report's own handler, which runs after capture listeners
    dispatchEvent(event: { type: string }) {
      for (const fn of docListeners[event.type] ?? []) fn({ target: input });
      reportReceived.push([...input.files]);
      return true;
    },
  };
  const document = {
    addEventListener: (type: string, fn: (e: unknown) => unknown) => { (docListeners[type] ??= []).push(fn); },
    getElementById: (id: string) => (id === 'inpArchivos' ? input : null),
  };
  class FakeDataTransfer {
    list: File[] = [];
    items = { add: (f: File) => { this.list.push(f); } };
    get files() { return this.list; }
  }
  class FakeEvent { constructor(public type: string) {} }
  const window: Record<string, unknown> = {
    localStorage,
    addEventListener: (type: string, fn: (e: unknown) => unknown) => { (winListeners[type] ??= []).push(fn); },
    // the report's global engine and SheetJS: the type comes from the file name here
    XLSX: { read: (_buf: ArrayBuffer, _opts: unknown) => ({}) },
    Motor: { detectarTipo: vi.fn() },
  };
  let current = '';
  (window.XLSX as { read: unknown }).read = () => ({ name: current });
  (window.Motor as { detectarTipo: ReturnType<typeof vi.fn> }).detectarTipo.mockImplementation((_x: unknown, wb: { name: string }) => tipos[wb.name] ?? 'desconocido');
  const OriginalFile = File;
  class TrackingFile extends OriginalFile {
    async arrayBuffer() { current = this.name; return super.arrayBuffer(); }
  }
  new Function('window', 'Storage', 'parent', 'document', 'DataTransfer', 'Event', 'File', script)(
    window, FakeStorage, parent, document, FakeDataTransfer, FakeEvent, TrackingFile,
  );
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const userPicks = async (files: File[]) => {
    for (const fn of docListeners.change ?? []) fn({ target: { id: 'inpArchivos', files: files.map((f) => new TrackingFile([f], f.name, { lastModified: f.lastModified })) } });
    await settle(); await settle();
  };
  const userDrops = async (files: File[]) => {
    const target = { closest: (sel: string) => (sel === '#drop' ? {} : null) };
    for (const fn of docListeners.drop ?? []) fn({ target, dataTransfer: { files: files.map((f) => new TrackingFile([f], f.name)) } });
    await settle(); await settle();
  };
  const message = async (event: unknown) => { for (const fn of winListeners.message ?? []) await fn(event); };
  return { localStorage, parent, window, input, reportReceived, userPicks, userDrops, message };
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
  const file = (name: string) => new File(['xyz'], name, { lastModified: 1700 });
  const tipos = { 'YPF.xlsx': 'ypf', 'Sat AA123BB.xlsx': 'satelital', 'Form.xlsx': 'form', 'Config.xlsx': 'config' };

  it('sends the page only the files the report engine recognizes as month inputs', async () => {
    const { parent, userPicks } = runBridge(buildReportDocument(REPORT, null), tipos);
    await userPicks([file('YPF.xlsx'), file('Sat AA123BB.xlsx'), file('Form.xlsx'), file('Config.xlsx'), file('Otro.xlsx'), file('foto.jpg'), file('~$YPF.xlsx')]);
    expect(parent.postMessage).toHaveBeenCalledTimes(1);
    const [message] = parent.postMessage.mock.calls[0];
    expect(message).toMatchObject({ source: 'kpi-transporte', type: 'files' });
    expect((message.files as File[]).map((f) => f.name)).toEqual(['YPF.xlsx', 'Sat AA123BB.xlsx', 'Form.xlsx']);
  });

  it('also forwards month files dropped on the report', async () => {
    const { parent, userDrops } = runBridge(buildReportDocument(REPORT, null), tipos);
    await userDrops([file('YPF.xlsx'), file('Config.xlsx')]);
    expect((parent.postMessage.mock.calls[0][0].files as File[]).map((f) => f.name)).toEqual(['YPF.xlsx']);
  });

  it('feeds stored files through the report file input without sending them back', async () => {
    const { parent, input, reportReceived, message } = runBridge(buildReportDocument(REPORT, null), tipos);
    await message({
      source: parent,
      data: { source: 'kpi-transporte', type: 'load-files', files: [{ name: 'YPF.xlsx', lastModified: 1700, bytes: new Uint8Array([1, 2, 3]).buffer }] },
    });
    expect(reportReceived[0].map((f) => [f.name, f.size, f.lastModified])).toEqual([['YPF.xlsx', 3, 1700]]);
    expect(input.files).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it('ignores stored files offered by any window other than the page', async () => {
    const { reportReceived, message } = runBridge(buildReportDocument(REPORT, null), tipos);
    await message({ source: {}, data: { source: 'kpi-transporte', type: 'load-files', files: [{ name: 'YPF.xlsx', bytes: new ArrayBuffer(1) }] } });
    expect(reportReceived).toEqual([]);
  });
});

describe('the real report', () => {
  // The report's UI code is private: the bridge may only rely on its DOM ids and
  // its global engine, never on UI functions or state (caught in a browser check).
  it('exposes the pieces the bridge uses and keeps the rest private', () => {
    expect(reportHtml).toMatch(/<script>\s*\(function \(\) \{/);
    expect(reportHtml).toMatch(/root\.Motor = api;\s*\}\)\(typeof window !== 'undefined' \? window : globalThis\)/);
    expect(reportHtml).toContain('id="inpArchivos"');
    expect(reportHtml).toContain('id="inpCarpeta"');
    expect(reportHtml).toContain('id="drop"');
    const bridge = buildReportDocument('<head></head>', null);
    expect(bridge).not.toMatch(/agregarArchivos|S\.archivos/);
  });
});
