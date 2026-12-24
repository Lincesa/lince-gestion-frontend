import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { Conciliation, FaltanteFields, FaltanteKind, MaserRow, TypoReason, WebRow } from '@/types/controlAdministrativo.types';
import { formatEsArDateTime } from '@/utils/remitoAnnul';
import { companyLabels, ControlTabs } from './ControlAdministrativoCards';
import { filterByColumns, nextSort, normalizeText, remitoSortValue, sortRows, type SortState, type SortValue } from './conciliationTable';
import { JustifyFaltante, type JustifyHandler } from './JustifyFaltante';
import { RemitoImageModal } from './RemitoImageModal';

const tabs = [
  { key: 'maser', label: 'Remitos MASER' },
  { key: 'matched', label: 'Conciliados' },
  { key: 'missingInWeb', label: 'Faltan en WEB' },
  { key: 'missingInMaser', label: 'Faltan en MASER' },
  { key: 'possibleTypos', label: 'Posibles errores de tipeo' },
  { key: 'duplicates', label: 'Duplicados' },
  { key: 'annulled', label: 'Anulados' },
  { key: 'invalidNumbers', label: 'Sin número válido' },
  { key: 'webInvalidNumbers', label: 'Web sin número válido' },
  { key: 'webMatchesAnnulled', label: 'Web coincide con anulado' },
] as const;
export type ConciliationCategory = (typeof tabs)[number]['key'];

const counters = [
  ['maser', 'MASER'], ['annulled', 'Anulados'], ['web', 'Web'],
  ['matched', 'Conciliados'], ['missingInWeb', 'Faltan en la web'], ['missingInMaser', 'Faltan en MASER'],
  ['possibleTypos', 'Posibles errores de tipeo'], ['duplicates', 'Duplicados'], ['invalidNumbers', 'Sin número válido'],
  ['webInvalidNumbers', 'Web sin número válido'], ['webMatchesAnnulled', 'Web coincide con anulado'],
  ['justifiedMissingInWeb', 'Justificados (faltan en la web)'], ['justifiedMissingInMaser', 'Justificados (faltan en MASER)'],
] as const;

const faltanteKinds: Partial<Record<ConciliationCategory, FaltanteKind>> = {
  missingInWeb: 'MISSING_IN_WEB',
  missingInMaser: 'MISSING_IN_MASER',
};

const typoReasons: Record<TypoReason, string> = {
  prefix: 'Mismo número, distinto punto de venta',
  digit: 'Un dígito distinto',
  transposition: 'Dos dígitos consecutivos invertidos',
};

interface ResultRow {
  key: string;
  maser?: MaserRow;
  web?: WebRow;
  detail?: string;
  faltante?: FaltanteFields;
}

function rowsFor(result: Conciliation, category: ConciliationCategory, showJustified: boolean): ResultRow[] {
  switch (category) {
    case 'missingInWeb':
      return (showJustified ? result.justifiedMissingInWeb ?? [] : result.missingInWeb)
        .map((maser) => ({ key: maser.id, maser, faltante: maser }));
    case 'missingInMaser':
      return (showJustified ? result.justifiedMissingInMaser ?? [] : result.missingInMaser)
        .map((web) => ({ key: web.documentId, web, faltante: web }));
    case 'maser': {
      // The API exposes categories, not a raw list. Build the overview by MASER row ID.
      const rows = new Map<string, ResultRow>();
      for (const { rows: entries } of result.duplicates) {
        for (const row of entries) {
          if ('id' in row) rows.set(row.id, { key: row.id, maser: row, detail: 'Duplicado' });
        }
      }
      for (const key of ['missingInWeb', 'annulled', 'invalidNumbers'] as const) {
        const detail = key === 'missingInWeb' ? 'Falta en la web' : key === 'annulled' ? 'Anulado' : 'Sin número válido';
        for (const maser of result[key]) rows.set(maser.id, { key: maser.id, maser, detail });
      }
      // Justified faltantes leave the pending lists, never the full MASER overview.
      for (const maser of result.justifiedMissingInWeb ?? []) rows.set(maser.id, { key: maser.id, maser, detail: 'Falta en la web (justificado)' });
      for (const { maser, web } of result.possibleTypos) rows.set(maser.id, { key: maser.id, maser, web, detail: 'Posible error de tipeo' });
      for (const { maser, web } of result.matched) rows.set(maser.id, { key: maser.id, maser, web, detail: 'Conciliado' });
      return [...rows.values()];
    }
    case 'matched':
    case 'webMatchesAnnulled':
      return result[category].map(({ maser, web }) => ({ key: `${maser.id}:${web.documentId}`, maser, web }));
    case 'possibleTypos':
      return result.possibleTypos.map(({ maser, web, reason }) => ({ key: `${maser.id}:${web.documentId}`, maser, web, detail: typoReasons[reason] }));
    case 'duplicates':
      return result.duplicates.flatMap(({ side, key, rows }) => rows.map((row) => {
        const detail = `${side === 'maser' ? 'MASER' : 'Web'} · ${key}`;
        return 'id' in row ? { key: `${key}:maser:${row.id}`, maser: row, detail }
          : { key: `${key}:web:${row.documentId}`, web: row, detail };
      }));
    case 'webInvalidNumbers':
      return result[category].map((web) => ({ key: web.documentId, web }));
    default:
      return result[category].map((maser) => ({ key: maser.id, maser }));
  }
}

function dateOnly(value?: string | null) {
  const parts = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return parts ? `${parts[3]}/${parts[2]}/${parts[1]}` : value;
}

const normalize = normalizeText;

function matchesSearch(row: ResultRow, query: string) {
  return [row.maser?.client, row.maser?.remitoRaw, row.web?.remitoRaw,
    ...[row.maser, row.web].map((entry) => entry && entry.prefix != null && entry.number != null ? `${entry.prefix}-${entry.number}` : undefined),
  ].some((value) => value != null && normalize(value).includes(query));
}

interface Column {
  heading: string;
  value: (row: ResultRow) => ReactNode;
  /** What the column filter searches. */
  text: (row: ResultRow) => string;
  sort: (row: ResultRow) => SortValue;
}

const plain = (heading: string, read: (row: ResultRow) => string | null | undefined, sort?: (row: ResultRow) => SortValue): Column => ({
  heading, value: read, text: (row) => read(row) ?? '', sort: sort ?? read,
});

function remitoDateCell(web?: WebRow): ReactNode {
  if (!web) return null;
  return (
    <span className="inline-flex items-center gap-2">
      {dateOnly(web.remitoDate) || 'Ilegible'}
      {web.dateMismatch && (
        <span title="El OCR pudo leer mal la fecha: revisala y corregila en el remito."
          className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">Fecha a revisar</span>
      )}
    </span>
  );
}

/** A remito number becomes a link to the web photo whenever the row has a web remito. */
function remitoNumber(row: ResultRow, raw: string | undefined, openRemito: (documentId: string) => void): ReactNode {
  if (!raw || !row.web?.documentId) return raw;
  const documentId = row.web.documentId;
  return (
    <button type="button" aria-label={`Ver remito ${raw}`} onClick={() => openRemito(documentId)}
      className="font-medium text-primary underline underline-offset-2 hover:text-primary/80">
      {raw}
    </button>
  );
}

function columnsFor(category: ConciliationCategory, openRemito: (documentId: string) => void, onJustify?: JustifyHandler): Column[] {
  const webOnly = category === 'missingInMaser' || category === 'webInvalidNumbers';
  const showMaser = !webOnly;
  const showWeb = webOnly || category === 'maser' || category === 'matched' || category === 'possibleTypos'
    || category === 'duplicates' || category === 'webMatchesAnnulled';
  const columns: Column[] = [];
  if (showMaser) {
    const heading = showWeb ? 'N° remito MASER' : 'N° remito';
    columns.push(
      plain('Empresa', ({ maser }) => maser && companyLabels[maser.company]),
      { heading, value: (row) => remitoNumber(row, row.maser?.remitoRaw, openRemito), text: (row) => row.maser?.remitoRaw ?? '',
        sort: (row) => remitoSortValue(row.maser) },
      plain('Fecha', ({ maser }) => dateOnly(maser?.date), ({ maser }) => maser?.date),
      plain('Zona', ({ maser }) => maser?.zone),
      plain('Cliente', ({ maser }) => maser?.client),
      plain('Factura', ({ maser }) => maser?.invoice),
    );
  }
  if (showWeb) {
    const heading = showMaser ? 'N° remito web' : 'N° remito';
    columns.push(
      { heading, value: (row) => remitoNumber(row, row.web?.remitoRaw, openRemito), text: (row) => row.web?.remitoRaw ?? '',
        sort: (row) => remitoSortValue(row.web) },
      { heading: 'Fecha remito', value: ({ web }) => remitoDateCell(web),
        text: ({ web }) => [dateOnly(web?.remitoDate), web?.dateMismatch ? 'Fecha a revisar' : ''].join(' '), sort: ({ web }) => web?.remitoDate },
      plain('Subido', ({ web }) => web?.uploadedAt && formatEsArDateTime(web.uploadedAt), ({ web }) => web?.uploadedAt),
      plain('Transporte', ({ web }) => web?.transport),
      plain('Subido por', ({ web }) => web?.uploadedBy),
    );
  }
  if (category === 'maser' || category === 'possibleTypos' || category === 'duplicates') {
    columns.push(plain(category === 'maser' ? 'Estado' : category === 'possibleTypos' ? 'Motivo' : 'Origen y clave', ({ detail }) => detail));
  }
  const kind = faltanteKinds[category];
  if (kind) columns.push({
    heading: 'Justificación',
    value: (row) => row.faltante && (
      <JustifyFaltante kind={kind} faltante={row.faltante} onJustify={onJustify}
        remito={(row.maser ?? row.web)?.remitoRaw ?? row.faltante.key} />
    ),
    text: ({ faltante }) => [faltante?.justification?.comment, faltante?.reappeared ? 'Volvió a faltar' : ''].join(' '),
    sort: ({ faltante }) => faltante?.justification?.comment,
  });
  return columns;
}

export function ConciliationResults({ result, category, search, onCategoryChange, onSearchChange, onJustify, initialShowJustified = false }: {
  result: Conciliation;
  category: ConciliationCategory;
  search: string;
  onCategoryChange: (category: ConciliationCategory) => void;
  onSearchChange: (search: string) => void;
  /** Present only for users who can justify faltantes. */
  onJustify?: JustifyHandler;
  initialShowJustified?: boolean;
}) {
  const [showJustified, setShowJustified] = useState(initialShowJustified);
  const [sort, setSort] = useState<SortState | null>(null);
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});
  const [zone, setZone] = useState('');
  const kind = faltanteKinds[category];
  const rows = useMemo(() => rowsFor(result, category, Boolean(kind) && showJustified), [result, category, kind, showJustified]);
  const query = normalize(search);
  const [openDocumentId, setOpenDocumentId] = useState<string | null>(null);
  const closeRemito = useCallback(() => setOpenDocumentId(null), []);
  const columns = columnsFor(category, setOpenDocumentId, onJustify);
  const zones = category === 'missingInWeb'
    ? [...new Set(rows.map(({ maser }) => maser?.zone).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, 'es-AR'))
    : [];
  const byColumn = new Map(columns.map((column) => [column.heading, column]));
  let filtered = query ? rows.filter((row) => matchesSearch(row, query)) : rows;
  if (zone && category === 'missingInWeb') filtered = filtered.filter(({ maser }) => maser?.zone === zone);
  filtered = filterByColumns(filtered, columnFilters, (row, heading) => byColumn.get(heading)?.text(row) ?? '');
  const sortColumn = sort && byColumn.get(sort.column);
  if (sort && sortColumn) filtered = sortRows(filtered, sortColumn.sort, sort.direction);
  const justifiedCount = category === 'missingInWeb' ? result.justifiedMissingInWeb?.length ?? 0
    : category === 'missingInMaser' ? result.justifiedMissingInMaser?.length ?? 0 : 0;
  const changeCategory = (next: ConciliationCategory) => {
    setSort(null);
    setColumnFilters({});
    setZone('');
    setShowJustified(false);
    onCategoryChange(next);
  };

  return (
    <div className="space-y-4">
      <dl aria-label="Resumen de la conciliación" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-9">
        {counters.map(([key, label]) => (
          <div key={key} className="rounded-lg border border-border bg-card p-3 shadow-sm">
            <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{(result.counters[key] ?? 0).toLocaleString('es-AR')}</dd>
          </div>
        ))}
      </dl>
      <section className="rounded-lg border border-border bg-card">
        <div className="flex flex-wrap items-end gap-3 px-3 pt-3">
          <label className="grid max-w-sm gap-1 text-sm font-medium">
            Buscar por remito o cliente
            <input type="search" value={search} onChange={(event) => onSearchChange(event.target.value)}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="N° de remito o nombre del cliente" />
          </label>
          {category === 'missingInWeb' && (
            <label className="grid gap-1 text-sm font-medium">
              Zona
              <select aria-label="Filtrar por zona" value={zone} onChange={(event) => setZone(event.target.value)}
                className="rounded-md border border-input bg-background px-3 py-2 text-sm">
                <option value="">Todas las zonas</option>
                {zones.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
          )}
          {kind && (
            <label className="flex items-center gap-2 pb-2 text-sm font-medium">
              <input type="checkbox" checked={showJustified} onChange={(event) => setShowJustified(event.target.checked)} />
              Ver justificados ({justifiedCount})
            </label>
          )}
        </div>
        <ControlTabs id="conciliation-category" label="Categorías de conciliación" tabs={tabs} selected={category} onChange={changeCategory} />
        <div role="tabpanel" id="conciliation-category-panel" aria-labelledby={`conciliation-category-${category}`} tabIndex={0} className="overflow-x-auto">
          {rows.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">{showJustified && kind ? 'No hay remitos justificados.' : 'No hay remitos en esta categoría.'}</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>{columns.map(({ heading }) => {
                  const direction = sort?.column === heading ? sort.direction : null;
                  return (
                    <th key={heading} scope="col" aria-sort={direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : 'none'}
                      className="whitespace-nowrap px-3 py-2 font-medium">
                      <button type="button" aria-label={`Ordenar por ${heading}`} onClick={() => setSort(nextSort(sort, heading))}
                        className="inline-flex items-center gap-1 hover:text-foreground">
                        {heading}<span aria-hidden="true">{direction === 'asc' ? '▲' : direction === 'desc' ? '▼' : '↕'}</span>
                      </button>
                    </th>
                  );
                })}</tr>
                <tr>{columns.map(({ heading }) => (
                  <th key={heading} scope="col" className="px-3 pb-2 font-normal">
                    <input type="search" aria-label={`Filtrar ${heading}`} value={columnFilters[heading] ?? ''} placeholder="Filtrar"
                      onChange={(event) => setColumnFilters({ ...columnFilters, [heading]: event.target.value })}
                      className="w-full min-w-20 rounded border border-input bg-background px-2 py-1 text-xs" />
                  </th>
                ))}</tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr><td colSpan={columns.length} className="p-4 text-sm text-muted-foreground">{query ? 'No hay remitos que coincidan con la búsqueda.' : 'No hay remitos que coincidan con los filtros.'}</td></tr>
                )}
                {filtered.map((row) => (
                  <tr key={row.key} className="border-t border-border hover:bg-muted/30">
                    {columns.map(({ heading, value }) => <td key={heading} className="whitespace-nowrap px-3 py-2">{value(row) || '—'}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
      {openDocumentId && <RemitoImageModal documentId={openDocumentId} onClose={closeRemito} />}
    </div>
  );
}
