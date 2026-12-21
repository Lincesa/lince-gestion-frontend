import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { Conciliation, MaserRow, TypoReason, WebRow } from '@/types/controlAdministrativo.types';
import { formatEsArDateTime } from '@/utils/remitoAnnul';
import { companyLabels, ControlTabs } from './ControlAdministrativoCards';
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
] as const;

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
}

function rowsFor(result: Conciliation, category: ConciliationCategory): ResultRow[] {
  switch (category) {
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
    case 'missingInMaser':
    case 'webInvalidNumbers':
      return result[category].map((web) => ({ key: web.documentId, web }));
    default:
      return result[category].map((maser) => ({ key: maser.id, maser }));
  }
}

function dateOnly(value?: string) {
  const parts = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return parts ? `${parts[3]}/${parts[2]}/${parts[1]}` : value;
}

function normalize(value: string) {
  return value.toLocaleLowerCase('es-AR').normalize('NFD').replace(/\p{M}/gu, '').trim();
}

function matchesSearch(row: ResultRow, query: string) {
  return [row.maser?.client, row.maser?.remitoRaw, row.web?.remitoRaw,
    ...[row.maser, row.web].map((entry) => entry && entry.prefix != null && entry.number != null ? `${entry.prefix}-${entry.number}` : undefined),
  ].some((value) => value != null && normalize(value).includes(query));
}

interface Column {
  heading: string;
  value: (row: ResultRow) => ReactNode;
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

function columnsFor(category: ConciliationCategory, openRemito: (documentId: string) => void): Column[] {
  const webOnly = category === 'missingInMaser' || category === 'webInvalidNumbers';
  const showMaser = !webOnly;
  const showWeb = webOnly || category === 'maser' || category === 'matched' || category === 'possibleTypos'
    || category === 'duplicates' || category === 'webMatchesAnnulled';
  const columns: Column[] = [];
  if (showMaser) columns.push(
    { heading: 'Empresa', value: ({ maser }) => maser && companyLabels[maser.company] },
    { heading: showWeb ? 'N° remito MASER' : 'N° remito', value: (row) => remitoNumber(row, row.maser?.remitoRaw, openRemito) },
    { heading: 'Fecha', value: ({ maser }) => dateOnly(maser?.date) },
    { heading: 'Zona', value: ({ maser }) => maser?.zone },
    { heading: 'Cliente', value: ({ maser }) => maser?.client },
    { heading: 'Factura', value: ({ maser }) => maser?.invoice },
  );
  if (showWeb) columns.push(
    { heading: showMaser ? 'N° remito web' : 'N° remito', value: (row) => remitoNumber(row, row.web?.remitoRaw, openRemito) },
    { heading: 'Fecha remito', value: ({ web }) => dateOnly(web?.remitoDate) },
    { heading: 'Subido', value: ({ web }) => web?.uploadedAt && formatEsArDateTime(web.uploadedAt) },
    { heading: 'Transporte', value: ({ web }) => web?.transport },
    { heading: 'Subido por', value: ({ web }) => web?.uploadedBy },
  );
  if (category === 'maser' || category === 'possibleTypos' || category === 'duplicates') columns.push({
    heading: category === 'maser' ? 'Estado' : category === 'possibleTypos' ? 'Motivo' : 'Origen y clave',
    value: ({ detail }) => detail,
  });
  return columns;
}

export function ConciliationResults({ result, category, search, onCategoryChange, onSearchChange }: {
  result: Conciliation;
  category: ConciliationCategory;
  search: string;
  onCategoryChange: (category: ConciliationCategory) => void;
  onSearchChange: (search: string) => void;
}) {
  const rows = useMemo(() => rowsFor(result, category), [result, category]);
  const query = normalize(search);
  const filtered = query ? rows.filter((row) => matchesSearch(row, query)) : rows;
  const [openDocumentId, setOpenDocumentId] = useState<string | null>(null);
  const closeRemito = useCallback(() => setOpenDocumentId(null), []);
  const columns = columnsFor(category, setOpenDocumentId);

  return (
    <div className="space-y-4">
      <dl aria-label="Resumen de la conciliación" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-9">
        {counters.map(([key, label]) => (
          <div key={key} className="rounded-lg border border-border bg-card p-3 shadow-sm">
            <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{result.counters[key].toLocaleString('es-AR')}</dd>
          </div>
        ))}
      </dl>
      <section className="rounded-lg border border-border bg-card">
        <div className="px-3 pt-3">
          <label className="grid max-w-sm gap-1 text-sm font-medium">
            Buscar por remito o cliente
            <input type="search" value={search} onChange={(event) => onSearchChange(event.target.value)}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="N° de remito o nombre del cliente" />
          </label>
        </div>
        <ControlTabs id="conciliation-category" label="Categorías de conciliación" tabs={tabs} selected={category} onChange={onCategoryChange} />
        <div role="tabpanel" id="conciliation-category-panel" aria-labelledby={`conciliation-category-${category}`} tabIndex={0} className="overflow-x-auto">
          {filtered.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">{query ? 'No hay remitos que coincidan con la búsqueda.' : 'No hay remitos en esta categoría.'}</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>{columns.map(({ heading }) => <th key={heading} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">{heading}</th>)}</tr>
              </thead>
              <tbody>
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
