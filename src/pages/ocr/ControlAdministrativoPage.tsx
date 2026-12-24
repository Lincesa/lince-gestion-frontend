import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { exportConciliation, getConciliation, getMaserImports, setFaltanteJustification, uploadMaserImport } from '@/api/controlAdministrativo';
import { useAppSelector } from '@/store';
import type { Conciliation, FaltanteKind, FaltanteReason, MaserCompany, MaserImport } from '@/types/controlAdministrativo.types';
import { canManageOcrAnnul } from '@/utils/remitoAnnul';
import { ConciliationResults, type ConciliationCategory } from './components/ConciliationResults';
import { companyLabels, ControlTabs, formatMonth, MaserImportCard } from './components/ControlAdministrativoCards';
import { MonthClosePanel } from './components/MonthClosePanel';
import { downloadControlWorkbook } from './controlAdministrativoDownload';

const tabs = [
  { key: 'conciliation', label: 'Conciliación' },
  { key: 'month-close', label: 'Cierre de mes' },
] as const;
const companies = ['LINCE', 'LERCARA'] as const;
type PageTab = (typeof tabs)[number]['key'];

const fieldClass = 'rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-50';
const alertClass = 'rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive';

function requestError(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? `${fallback} ${error.message}` : fallback;
}

function ConciliationPanel({ month, company, category, search, onCategoryChange, onSearchChange, canManage = false }: {
  canManage?: boolean;
  month: string;
  company?: MaserCompany;
  category: ConciliationCategory;
  search: string;
  onCategoryChange: (category: ConciliationCategory) => void;
  onSearchChange: (search: string) => void;
}) {
  const [result, setResult] = useState<Conciliation>();
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    getConciliation(month, company).then((response) => {
      if (current) setResult(response);
    }).catch((cause: unknown) => {
      if (current) setError(requestError(cause, 'No se pudo cargar la conciliación.'));
    });
    return () => { current = false; };
  }, [month, company]);

  if (error) return <p role="alert" className={alertClass}>{error}</p>;
  if (!result) return <p role="status" className="text-sm text-muted-foreground">Cargando conciliación…</p>;
  // Justifying reloads the month so lists and counters come from the server.
  const justify = async (kind: FaltanteKind, faltante: string, reason: FaltanteReason | null, comment?: string) => {
    await setFaltanteJustification(month, kind, faltante, reason, comment);
    setResult(await getConciliation(month, company));
  };
  return <ConciliationResults result={result} category={category} search={search}
    onCategoryChange={onCategoryChange} onSearchChange={onSearchChange} onJustify={canManage ? justify : undefined} />;
}

export function ControlAdministrativoPage() {
  const canManage = canManageOcrAnnul(useAppSelector((s) => s.auth.user));
  const [tab, setTab] = useState<PageTab>('conciliation');
  const [category, setCategory] = useState<ConciliationCategory>('maser');
  const [search, setSearch] = useState('');
  const [imports, setImports] = useState<MaserImport[]>([]);
  const [revision, setRevision] = useState(0);
  const [loadingImports, setLoadingImports] = useState(true);
  const [importsError, setImportsError] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [company, setCompany] = useState<MaserCompany | ''>('');
  const [uploading, setUploading] = useState<MaserCompany>();
  const [uploadError, setUploadError] = useState('');
  const [uploadNotice, setUploadNotice] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  useEffect(() => {
    let current = true;
    setLoadingImports(true);
    setImportsError('');
    getMaserImports().then((response) => {
      if (current) setImports(response);
    }).catch((cause: unknown) => {
      if (current) setImportsError(requestError(cause, 'No se pudieron cargar las importaciones.'));
    }).finally(() => {
      if (current) setLoadingImports(false);
    });
    return () => { current = false; };
  }, [revision]);

  const months = [...new Set(imports.map(({ month }) => month))].sort((a, b) => b.localeCompare(a));
  const month = months.includes(selectedMonth) ? selectedMonth : months[0];

  async function handleUpload(uploadCompany: MaserCompany, file: File) {
    setUploadError('');
    setUploadNotice('');
    if (!/\.xls$/i.test(file.name)) {
      setUploadError('Elegí un archivo .xls de MASER.');
      return false;
    }
    setUploading(uploadCompany);
    try {
      const receipt = await uploadMaserImport(uploadCompany, file);
      setUploadNotice(`Se importó ${receipt.fileName} para ${companyLabels[receipt.company]} (${formatMonth(receipt.month)}).`);
      setRevision((value) => value + 1);
      return true;
    } catch (cause) {
      setUploadError(requestError(cause, `No se pudo importar el archivo de ${companyLabels[uploadCompany]}.`));
      return false;
    } finally {
      setUploading(undefined);
    }
  }

  async function handleExport() {
    if (!month) return;
    setExporting(true);
    setExportError('');
    try {
      downloadControlWorkbook(await exportConciliation(month, company || undefined));
    } catch (cause) {
      setExportError(requestError(cause, 'No se pudo descargar el Excel.'));
    } finally {
      setExporting(false);
    }
  }

  const importsStatus = <>
    {loadingImports && <p role="status" className="text-sm text-muted-foreground">Cargando importaciones…</p>}
    {importsError && <p role="alert" className={alertClass}>{importsError}</p>}
  </>;
  const monthFilters = (
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm font-medium">
        Mes
        <select value={month ?? ''} disabled={!month} onChange={(event) => setSelectedMonth(event.target.value)} className={fieldClass}>
          {!month && <option value="">Sin meses importados</option>}
          {months.map((value) => <option key={value} value={value}>{formatMonth(value)}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-medium">
        Empresa
        <select value={company} onChange={(event) => setCompany(event.target.value as MaserCompany | '')} className={fieldClass}>
          <option value="">Todas las empresas</option>
          {companies.map((key) => <option key={key} value={key}>{companyLabels[key]}</option>)}
        </select>
      </label>
      {tab === 'conciliation' && <button type="button" disabled={!month || exporting} onClick={handleExport}
        className="inline-flex items-center gap-2 rounded-md border border-input px-3 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50">
        <Download className="h-4 w-4" aria-hidden="true" />{exporting ? 'Exportando…' : 'Exportar Excel'}
      </button>}
    </div>
  );

  return (
    <main className="space-y-4 p-4 sm:p-6">
      <header>
        <h1 className="text-xl font-semibold sm:text-2xl">Control administrativo</h1>
        <p className="mt-1 text-sm text-muted-foreground">Conciliá los remitos de MASER con los que se subieron a la web.</p>
      </header>
      <ControlTabs id="administrative-control" label="Control administrativo" tabs={tabs} selected={tab} onChange={setTab} />
      <div role="tabpanel" id="administrative-control-panel" aria-labelledby={`administrative-control-${tab}`} tabIndex={0}>
        {tab === 'month-close' ? (
          <div className="space-y-4">
            {importsStatus}
            {monthFilters}
            {month ? <MonthClosePanel key={`${month}:${company}:${revision}`} month={month} company={company || undefined} canManage={canManage} />
              : !loadingImports && !importsError && <p className="text-sm text-muted-foreground">No hay meses importados para cerrar.</p>}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              {companies.map((key) => <MaserImportCard key={key} company={key} latest={imports.find((entry) => entry.company === key)}
                onUpload={canManage ? handleUpload : undefined} disabled={uploading !== undefined}
                uploading={uploading === key} />)}
            </div>
            {uploadNotice && <p role="status" className="text-sm">{uploadNotice}</p>}
            {uploadError && <p role="alert" className={alertClass}>{uploadError}</p>}
            {importsStatus}
            {monthFilters}
            {exportError && <p role="alert" className={alertClass}>{exportError}</p>}
            {month ? <ConciliationPanel key={`${month}:${company}:${revision}`} canManage={canManage} month={month} company={company || undefined}
              category={category} search={search} onCategoryChange={setCategory} onSearchChange={setSearch} />
              : !loadingImports && !importsError && <p className="text-sm text-muted-foreground">No hay meses importados para conciliar.</p>}
          </div>
        )}
      </div>
    </main>
  );
}
