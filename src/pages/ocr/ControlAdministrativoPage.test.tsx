import { renderToStaticMarkup } from 'react-dom/server';
import { matchRoutes } from 'react-router-dom';
import { StaticRouter } from 'react-router-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL } from '@/api/client';
import { exportConciliation, getConciliation, getMaserImports, uploadMaserImport } from '@/api/controlAdministrativo';
import type { Conciliation, MaserImport, MaserRow, WebRow } from '@/types/controlAdministrativo.types';
import { ControlAdministrativoPage } from './ControlAdministrativoPage';
import { ConciliationResults } from './components/ConciliationResults';
import { MaserImportCard, MonthClosePlaceholder } from './components/ControlAdministrativoCards';
import { OcrLayout } from './OcrLayout';

const { auth, createBrowserRouter } = vi.hoisted(() => ({
  auth: { user: { globalRole: 'USER', modules: { ocr: { enabled: true, role: 'VIEWER' } } } },
  createBrowserRouter: vi.fn(),
}));
vi.mock('@/store', () => ({ useAppSelector: (select: (state: { auth: typeof auth }) => unknown) => select({ auth }) }));
vi.mock('react-router-dom', async (importOriginal) => ({
  ...await importOriginal<typeof import('react-router-dom')>(),
  createBrowserRouter,
}));

const maser = (id: string, client: string, remitoRaw: string): MaserRow => ({
  id, client, remitoRaw, company: 'LINCE', date: '2026-11-17', zone: 'Sur', invoice: 'FAC-10', prefix: 8, number: 12345,
});
const web = (documentId: string, remitoRaw: string): WebRow => ({
  documentId, remitoRaw, prefix: 8, number: 12345, remitoDate: '2026-11-17', uploadedAt: '2026-11-19T15:00:00Z',
  transport: 'Transporte Sur', uploadedBy: 'Ana Pérez',
});
const conciliation: Conciliation = {
  month: '2026-11', companies: ['LINCE'],
  counters: { maser: 19, annulled: 2, web: 15, matched: 10, missingInWeb: 4, missingInMaser: 5, possibleTypos: 3, duplicates: 6, invalidNumbers: 7, webInvalidNumbers: 8, webMatchesAnnulled: 9 },
  matched: [{ maser: maser('1', 'Cliente conciliado', '8-100'), web: web('1', '8-100') }],
  missingInWeb: [maser('2', 'Cliente sin foto', '8-200')],
  missingInMaser: [web('2', '8-300')],
  possibleTypos: [{ maser: maser('3', 'Cliente de tipeo', '8-400'), web: web('3', '8-401'), reason: 'digit' }],
  duplicates: [
    { side: 'maser', key: 'LINCE:8-500', rows: [maser('4', 'Cliente repetido', '8-500')] },
    { side: 'web', key: 'LINCE:8-501', rows: [web('4', '8-501')] },
  ],
  annulled: [maser('5', 'COMPROBANTE ANULADO', '8-600')],
  invalidNumbers: [{ ...maser('6', 'Cliente sin número', '3--340'), prefix: null, number: null }],
  webInvalidNumbers: [{ ...web('5', 'WEB--70'), prefix: null, number: null }],
  webMatchesAnnulled: [{
    maser: maser('5', 'COMPROBANTE ANULADO', '8-600'),
    web: { ...web('6', 'R0008-00000600'), transport: 'Transporte Norte', uploadedBy: 'María Díaz' },
  }],
};
const maserImport: MaserImport = {
  id: 'import-1', company: 'LERCARA', month: '2026-11', fileName: 'noviembre.xls', rows: 36, annulled: 2,
  invalidNumbers: 1, importedAt: '2026-12-04T12:00:00Z', importedBy: { id: 'user-1', name: null, email: 'admin@example.test' },
};

afterEach(() => {
  auth.user.modules.ocr.role = 'VIEWER';
  vi.unstubAllGlobals();
});

describe('Control administrativo', () => {
  it('links the new route from the OCR menu without removing Dashboard, Remitos or Tags', async () => {
    auth.user.modules.ocr.role = 'ADMIN';
    await import('@/router');
    const routes = createBrowserRouter.mock.calls[0][0];
    const match = matchRoutes(routes, '/ocr/control-administrativo');
    expect(match?.at(-1)?.route.path).toBe('control-administrativo');
    expect(match?.slice(0, -1).map(({ route }) => route)).toEqual(matchRoutes(routes, '/ocr')?.slice(0, -1).map(({ route }) => route));
    const html = renderToStaticMarkup(<StaticRouter location="/ocr"><OcrLayout /></StaticRouter>);
    expect(html).toContain('href="/ocr/control-administrativo"');
    for (const label of ['Control administrativo', 'Dashboard', 'Remitos', 'Tags']) expect(html).toContain(label);
  });

  it('shows the upload to OCR admins but leaves read access to non-admins', () => {
    const readOnly = renderToStaticMarkup(<ControlAdministrativoPage />);
    expect(readOnly).toContain('Conciliación');
    expect(readOnly).not.toContain('type="file"');
    auth.user.modules.ocr.role = 'ADMIN';
    const admin = renderToStaticMarkup(<ControlAdministrativoPage />);
    expect(admin.match(/accept="\.xls"/g)).toHaveLength(2);
    expect(admin).toContain('MASER Lince');
    expect(admin).toContain('MASER Lercara');
  });

  it('shows the last import metadata and the planned month-close rule', () => {
    const summary = renderToStaticMarkup(<MaserImportCard company="LERCARA" latest={maserImport} />);
    for (const value of ['noviembre.xls', 'noviembre de 2026', '36', '2', '04/12/2026', 'admin@example.test']) expect(summary).toContain(value);
    expect(renderToStaticMarkup(<MonthClosePlaceholder />)).toContain('Un remito está listo para el cierre cuando tiene foto, firma y fue recibido en la oficina, y no tiene pendientes. La aclaración y el DNI no frenan el cierre.');
  });

  it('turns the remito number into a link to the web photo only when the row has a web remito', () => {
    const render = (category: Parameters<typeof ConciliationResults>[0]['category']) => renderToStaticMarkup(
      <ConciliationResults result={conciliation} category={category} search="" onCategoryChange={vi.fn()} onSearchChange={vi.fn()} />,
    );
    const matched = render('matched');
    expect(matched.match(/<button[^>]*aria-label="Ver remito 8-100"[^>]*>8-100<\/button>/g)).toHaveLength(2);
    expect(render('missingInMaser')).toMatch(/<button[^>]*aria-label="Ver remito 8-300"[^>]*>8-300<\/button>/);
    const missingInWeb = render('missingInWeb');
    expect(missingInWeb).toContain('8-200');
    expect(missingInWeb).not.toContain('Ver remito');
  });

  it('renders counters and each category from the conciliation result', () => {
    const render = (category: Parameters<typeof ConciliationResults>[0]['category'], search = '') => renderToStaticMarkup(
      <ConciliationResults result={conciliation} category={category} search={search} onCategoryChange={vi.fn()} onSearchChange={vi.fn()} />,
    );
    const overview = render('maser');
    for (const [label, count] of [['MASER', 19], ['Anulados', 2], ['Web', 15], ['Conciliados', 10], ['Faltan en la web', 4], ['Faltan en MASER', 5], ['Posibles errores de tipeo', 3], ['Duplicados', 6], ['Sin número válido', 7]]) {
      expect(overview).toMatch(new RegExp(`<dt[^>]*>${label}</dt><dd[^>]*>${count}</dd>`));
    }
    for (const label of ['Remitos MASER', 'Faltan en WEB', 'Fecha', 'Zona', 'Cliente', 'Factura', 'N° remito', 'Cliente repetido', 'COMPROBANTE ANULADO']) expect(overview).toContain(label);
    for (const value of ['Fecha remito', 'Subido', 'Transporte', 'Subido por', 'Cliente conciliado', 'Transporte Sur', 'Ana Pérez']) expect(render('matched')).toContain(value);
    expect(render('missingInWeb')).toContain('Cliente sin foto');
    expect(render('missingInMaser')).toContain('8-300');
    expect(render('missingInMaser')).not.toContain('WEB--70');
    expect(render('missingInMaser')).not.toContain('R0008-00000600');
    expect(render('matched')).not.toContain('R0008-00000600');
    for (const value of ['8-400', '8-401', 'Un dígito distinto']) expect(render('possibleTypos')).toContain(value);
    for (const value of ['LINCE:8-500', 'LINCE:8-501', 'Cliente repetido', '8-501']) expect(render('duplicates')).toContain(value);
    expect(render('annulled')).toContain('COMPROBANTE ANULADO');
    expect(render('invalidNumbers')).toContain('3--340');
    expect(render('invalidNumbers')).not.toContain('WEB--70');
    expect(render('maser', 'CLIENTE SIN FOTO')).toContain('8-200');
    expect(render('maser', 'CLIENTE SIN FOTO')).not.toContain('Cliente conciliado');
    expect(render('possibleTypos', '8-401')).toContain('Cliente de tipeo');
    expect(render('maser', 'no existe')).toContain('No hay remitos que coincidan con la búsqueda.');
  });

  it('shows web rows without valid numbers in their own counter and searchable web table', () => {
    const render = (search = '') => renderToStaticMarkup(<ConciliationResults result={conciliation}
      category="webInvalidNumbers" search={search} onCategoryChange={vi.fn()} onSearchChange={vi.fn()} />);
    const html = render();
    expect(html).toMatch(/<dt[^>]*>Web sin número válido<\/dt><dd[^>]*>8<\/dd>/);
    expect(html).toMatch(/<button[^>]*aria-selected="true"[^>]*>Web sin número válido<\/button>/);
    for (const heading of ['N° remito', 'Fecha remito', 'Subido', 'Transporte', 'Subido por']) expect(html).toMatch(new RegExp(`<th[^>]*>${heading}</th>`));
    for (const value of ['WEB--70', '17/11/2026', 'Transporte Sur', 'Ana Pérez']) expect(html).toContain(value);
    expect(html).not.toContain('3--340');
    expect(html).not.toContain('8-300');
    expect(html).not.toMatch(/<th[^>]*>Cliente<\/th>/);
    expect(render('web--70')).toMatch(/<td[^>]*><button[^>]*aria-label="Ver remito WEB--70"[^>]*>WEB--70<\/button><\/td>/);
    expect(render('3--340')).toContain('No hay remitos que coincidan con la búsqueda.');
  });

  it('shows web matches to annulled MASER rows in their own counter and searchable pair table', () => {
    const render = (search = '') => renderToStaticMarkup(<ConciliationResults result={conciliation}
      category="webMatchesAnnulled" search={search} onCategoryChange={vi.fn()} onSearchChange={vi.fn()} />);
    const html = render();
    expect(html).toMatch(/<dt[^>]*>Web coincide con anulado<\/dt><dd[^>]*>9<\/dd>/);
    expect(html).toMatch(/<button[^>]*aria-selected="true"[^>]*>Web coincide con anulado<\/button>/);
    for (const heading of ['N° remito MASER', 'Fecha', 'Zona', 'Cliente', 'Factura', 'N° remito web', 'Fecha remito', 'Subido', 'Transporte', 'Subido por']) expect(html).toMatch(new RegExp(`<th[^>]*>${heading}</th>`));
    for (const value of ['8-600', 'COMPROBANTE ANULADO', 'R0008-00000600', 'Transporte Norte', 'María Díaz']) expect(html).toContain(value);
    expect(html).not.toContain('Cliente conciliado');
    expect(render('comprobante anulado')).toContain('R0008-00000600');
    expect(render('r0008-00000600')).toContain('COMPROBANTE ANULADO');
    expect(render('8-600')).toContain('María Díaz');
    expect(render('8-100')).toContain('No hay remitos que coincidan con la búsqueda.');
  });

  it('sends the file and explicit company as multipart to the imports endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json(maserImport));
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['dummy'], 'noviembre.xls');
    await expect(uploadMaserImport('LERCARA', file)).resolves.toEqual(maserImport);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_BASE_URL}/ocr/control-administrativo/maser-imports`);
    expect(options.method).toBe('POST');
    expect(options.headers.has('Content-Type')).toBe(false);
    expect(options.body).toBeInstanceOf(FormData);
    expect([...options.body.keys()].sort()).toEqual(['company', 'file']);
    expect(options.body.get('company')).toBe('LERCARA');
    expect(options.body.get('file')).toBe(file);
  });

  it('lists imports, queries conciliation and downloads Excel using the selected month and company', async () => {
    const excel = new Blob(['excel']);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json([maserImport]))
      .mockResolvedValueOnce(Response.json(conciliation))
      .mockResolvedValueOnce(new Response(excel, { headers: { 'Content-Disposition': 'attachment; filename="resultado.xlsx"' } }))
      .mockResolvedValueOnce(new Response(excel));
    vi.stubGlobal('fetch', fetchMock);
    await expect(getMaserImports()).resolves.toEqual([maserImport]);
    await expect(getConciliation('2026-11', 'LINCE')).resolves.toEqual(conciliation);
    const exported = await exportConciliation('2026-11', 'LINCE');
    expect(exported.filename).toBe('resultado.xlsx');
    expect(await exported.blob.text()).toBe('excel');
    await expect(exportConciliation('2026-10')).resolves.toMatchObject({ filename: 'conciliacion-2026-10.xlsx' });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `${API_BASE_URL}/ocr/control-administrativo/maser-imports`,
      `${API_BASE_URL}/ocr/control-administrativo/conciliacion?month=2026-11&company=LINCE`,
      `${API_BASE_URL}/ocr/control-administrativo/conciliacion/export?month=2026-11&company=LINCE`,
      `${API_BASE_URL}/ocr/control-administrativo/conciliacion/export?month=2026-10`,
    ]);
  });
});
