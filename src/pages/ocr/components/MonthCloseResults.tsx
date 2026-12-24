import { useCallback, useState } from 'react';
import { Download } from 'lucide-react';
import type { CloseRow, CloseState, MonthClose, PendingReason } from '@/types/controlAdministrativo.types';
import { companyLabels } from './ControlAdministrativoCards';
import { RemitoImageModal } from './RemitoImageModal';

const reasons = {
  FALTANTE: 'Faltante',
  FOTO_ILEGIBLE: 'Foto ilegible, pedir de nuevo',
  RECLAMADO_CHOFER: 'Reclamado al chofer',
  VOLVIO_LOGISTICA: 'Volvió a logística',
  OTRO: 'Otro',
} satisfies Record<PendingReason, string>;

const states: Record<CloseState, { label: string; filter: string; color: string }> = {
  LISTO: { label: 'Listo', filter: 'Listos', color: 'bg-green-100 text-green-800' },
  JUSTIFICADO: { label: 'Justificado', filter: 'Justificados', color: 'bg-green-50 text-green-800' },
  PENDIENTE: { label: 'Pendiente', filter: 'Pendientes', color: 'bg-amber-100 text-amber-900' },
  SIN_RECIBIR: { label: 'Sin recibir', filter: 'Sin recibir', color: 'bg-blue-100 text-blue-800' },
  SIN_FIRMA: { label: 'Sin firma', filter: 'Sin firma', color: 'bg-red-100 text-red-800' },
  SIN_FOTO: { label: 'Sin foto', filter: 'Sin foto', color: 'bg-red-100 text-red-800' },
  ANULADO: { label: 'Anulado', filter: 'Anulados', color: 'bg-muted text-muted-foreground' },
};

const cards = [
  ['maser', 'MASER total'], ['annulled', 'Anulados'], ['withPhoto', 'SUBIDOS EN EL MES'],
  ['received', 'RECIBIDOS EN OFICINA'], ['pending', 'PENDIENTES'], ['withoutSignature', 'SIN FIRMA · BLOQUEA EL CIERRE'],
  ['withoutClarificationOrDni', 'SIN ACLARACIÓN O DNI'], ['ready', 'Listos para cierre'],
] as const;

const columns = ['Fecha remito', 'N° de remito', 'Empresa', 'Zona', 'Cliente', 'Foto', 'Firma', 'Aclaración', 'DNI', 'Recibido', 'Pendiente', 'Estado'];
const field = 'rounded-md border border-input bg-background px-2 py-1.5 text-sm disabled:opacity-50';
const button = 'inline-flex items-center gap-2 rounded-md border border-input px-3 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50';
const primaryButton = 'inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50';
const panel = 'rounded-lg border border-border bg-card shadow-sm';
const chip = 'inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold';

const normalize = (value: string) => value.toLocaleLowerCase('es-AR').normalize('NFD').replace(/\p{M}/gu, '').trim();
const dateTimeFormat = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function dateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateTimeFormat.format(date).replace(', ', ' ');
}

function Check({ value, label, title }: { value: boolean; label: string; title?: string }) {
  const description = `${value ? 'Con' : 'Sin'} ${label}`;
  return <span role="img" aria-label={description} title={title ?? description}
    className={value ? 'font-bold text-green-700' : 'font-bold text-red-700'}>{value ? '✓' : '✗'}</span>;
}

export interface MonthCloseActions {
  onReceived: (keys: string[], received: boolean) => void;
  onPending: (key: string, reason: PendingReason | null, note?: string) => void;
  onClose: () => void;
  onReopen: () => void;
}

function PendingControls({ row, disabled, onPending }: { row: CloseRow; disabled: boolean; onPending: MonthCloseActions['onPending'] }) {
  const [note, setNote] = useState(row.pending?.note ?? '');
  return (
    <div className="grid gap-1">
      <select aria-label={`Pendiente ${row.remitoRaw}`} className={field} disabled={disabled} value={row.pending?.reason ?? ''}
        onChange={(event) => {
          const reason = (event.target.value || null) as PendingReason | null;
          onPending(row.key, reason, reason && row.pending ? note.trim() : undefined);
        }}>
        <option value="">—</option>
        {Object.entries(reasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      {row.pending && (
        <form className="flex items-center gap-1" onSubmit={(event) => {
          event.preventDefault();
          if (!disabled && row.pending) onPending(row.key, row.pending.reason, note.trim());
        }}>
          <input type="text" aria-label={`Nota de ${row.remitoRaw}`} placeholder="Nota opcional" className={`${field} w-32`}
            disabled={disabled} value={note} onChange={(event) => setNote(event.target.value)} />
          <button type="submit" className={`${button} px-2 py-1`} disabled={disabled || note.trim() === (row.pending.note ?? '')}>Guardar nota</button>
        </form>
      )}
    </div>
  );
}

export function MonthCloseResults({ result, writeActions, saving = false, exporting = false, onExport }: {
  result: MonthClose;
  writeActions?: MonthCloseActions;
  saving?: boolean;
  exporting?: boolean;
  onExport: () => void;
}) {
  const { counters, rows, closed, blocking } = result;
  const [state, setState] = useState<CloseState | ''>('');
  const [search, setSearch] = useState('');
  const [openDocumentId, setOpenDocumentId] = useState<string | null>(null);
  const closeRemito = useCallback(() => setOpenDocumentId(null), []);
  const query = normalize(search);
  const visible = rows.map((row, index) => ({ row, index })).filter(({ row }) => (!state || row.state === state)
    && (!query || [row.remitoRaw, row.client].some((value) => normalize(value).includes(query))));
  const keys = [...new Set(visible.filter(({ row }) => !row.annulled).map(({ row }) => row.key))];
  const locked = Boolean(closed) || saving;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">Cierre de mes</h2>
        <span className={`${chip} ${closed ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-900'}`}>
          {closed ? `Mes cerrado por ${closed.closedBy.name || closed.closedBy.email} el ${dateTime(closed.closedAt)}` : 'Mes abierto'}
        </span>
        {writeActions && (closed ? (
          <button type="button" className={button} disabled={saving} onClick={writeActions.onReopen}>Reabrir mes</button>
        ) : (
          <button type="button" className={primaryButton} disabled={saving || blocking > 0} onClick={() => {
            if (window.confirm('¿Cerrar el mes? Ya no se podrán modificar los remitos hasta que se reabra.')) writeActions.onClose();
          }}>{blocking > 0 ? `Cerrar mes (faltan ${blocking})` : 'Cerrar mes'}</button>
        ))}
      </header>
      <dl aria-label="Resumen del cierre de mes" className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-8">
        {cards.map(([key, label]) => (
          <div key={key} className={`${panel} p-3 ${key === 'withoutSignature' ? 'border-destructive/40 bg-destructive/10' : ''}`}>
            <dt className={`text-xs font-medium ${key === 'withoutSignature' ? 'text-destructive' : 'text-muted-foreground'}`}>{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{counters[key].toLocaleString('es-AR')}</dd>
            {key === 'withPhoto' && <dd className="text-xs text-muted-foreground">Con foto</dd>}
            {key === 'withoutClarificationOrDni' && <dd className="text-xs text-muted-foreground">No bloquea el cierre</dd>}
          </div>
        ))}
      </dl>
      <section className={`${panel} space-y-2 p-4`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold">Avance del cierre</h3>
          <span className="text-sm text-muted-foreground">{counters.ready + (counters.justified ?? 0)} de {counters.maser - counters.annulled} listos para cerrar · {counters.progress}%</span>
        </div>
        <progress aria-label="Avance del cierre" value={counters.progress} max={100} className="block h-3 w-full accent-primary" />
      </section>
      <section className={panel}>
        <div className="flex flex-wrap items-end gap-3 p-3">
          <label className="grid gap-1 text-sm font-medium">
            Estado
            <select className={field} value={state} onChange={(event) => setState(event.target.value as CloseState | '')}>
              <option value="">Todos</option>
              {Object.entries(states).map(([value, { filter }]) => <option key={value} value={value}>{filter}</option>)}
            </select>
          </label>
          <label className="grid flex-1 gap-1 text-sm font-medium sm:max-w-xs">
            Buscar por remito o cliente
            <input className={field} type="search" placeholder="N° de remito o nombre del cliente" value={search}
              onChange={(event) => setSearch(event.target.value)} />
          </label>
          {writeActions && <button type="button" className={button} disabled={locked || !keys.length} onClick={() => {
            if (window.confirm(`¿Marcar ${keys.length} remitos filtrados como recibidos?`)) writeActions.onReceived(keys, true);
          }}>Marcar los filtrados como recibidos</button>}
          <button type="button" className={primaryButton} disabled={exporting} onClick={onExport}>
            <Download className="h-4 w-4" aria-hidden="true" />{exporting ? 'Exportando…' : 'Exportar para logística'}
          </button>
        </div>
        <p className="px-3 pb-3 text-sm text-muted-foreground">Mostrando {visible.length} de {rows.length} remitos</p>
        {visible.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm [&_td]:px-3 [&_td]:py-2">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>{columns.map((heading) => <th key={heading} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">{heading}</th>)}</tr>
              </thead>
              <tbody>
                {visible.map(({ row, index }) => {
                  const badge = states[row.state];
                  const documentId = row.documentId;
                  const receivedAt = row.received ? dateTime(row.received.at) : undefined;
                  return (
                    <tr key={`${row.key}:${index}`} className="border-t border-border hover:bg-muted/30">
                      <td className="whitespace-nowrap">{row.date.split('-').reverse().join('/')}</td>
                      <td className="whitespace-nowrap font-mono">{documentId ? (
                        <button type="button" aria-label={`Ver remito ${row.remitoRaw}`} onClick={() => setOpenDocumentId(documentId)}
                          className="font-medium text-primary underline underline-offset-2 hover:text-primary/80">{row.remitoRaw}</button>
                      ) : row.remitoRaw}</td>
                      <td className="whitespace-nowrap">{companyLabels[row.company]}</td><td>{row.zone}</td><td>{row.client}</td>
                      <td className="text-center"><Check value={row.photo} label="foto" /></td>
                      <td className="text-center"><Check value={row.signature} label="firma" /></td>
                      <td className="text-center"><Check value={row.clarification} label="aclaración" /></td>
                      <td className="text-center"><Check value={row.dni} label="DNI" /></td>
                      <td className="text-center" title={receivedAt}>{row.annulled ? '—' : writeActions ? (
                        <input type="checkbox" className="h-4 w-4 accent-primary" aria-label={`Recibido ${row.remitoRaw}`} disabled={locked}
                          checked={Boolean(row.received)} onChange={(event) => writeActions.onReceived([row.key], event.target.checked)} />
                      ) : <Check value={Boolean(row.received)} label="recepción" title={receivedAt} />}</td>
                      <td>{row.annulled ? '—' : writeActions ? (
                        <PendingControls key={JSON.stringify(row.pending)} row={row} disabled={locked} onPending={writeActions.onPending} />
                      ) : row.pending ? <>{reasons[row.pending.reason]}{row.pending.note && <p>{row.pending.note}</p>}</> : '—'}</td>
                      <td><span className={`${chip} ${badge.color}`}>{badge.label}</span>
                        {row.justification && <p className="mt-1 whitespace-normal text-xs text-muted-foreground">{row.justification.comment}</p>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="px-3 pb-4 text-center text-sm text-muted-foreground">No hay remitos con esos filtros.</p>}
      </section>
      {openDocumentId && <RemitoImageModal documentId={openDocumentId} onClose={closeRemito} />}
    </div>
  );
}
