import { useRef, type FormEvent, type KeyboardEvent } from 'react';
import { CalendarCheck, Upload } from 'lucide-react';
import type { MaserCompany, MaserImport } from '@/types/controlAdministrativo.types';
import { formatEsArDateTime } from '@/utils/remitoAnnul';

export const companyLabels: Record<MaserCompany, string> = { LINCE: 'MASER Lince', LERCARA: 'MASER Lercara' };

export function formatMonth(month: string): string {
  return new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${month}-01T00:00:00Z`));
}

const cardClass = 'rounded-lg border border-border bg-card p-4 shadow-sm';

export function MaserImportCard({ company, latest, onUpload, disabled = false, uploading = false }: {
  company: MaserCompany;
  latest?: MaserImport;
  onUpload?: (company: MaserCompany, file: File) => Promise<boolean>;
  disabled?: boolean;
  uploading?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = input.current?.files?.[0];
    if (file && await onUpload?.(company, file) && input.current) input.current.value = '';
  }

  return (
    <section className={cardClass}>
      <h2 className="font-semibold">{companyLabels[company]}</h2>
      {latest ? (
        <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm [&_dt]:text-muted-foreground [&_dd]:break-words">
          <dt>Mes</dt><dd>{formatMonth(latest.month)}</dd>
          <dt>Archivo</dt><dd>{latest.fileName}</dd>
          <dt>Filas</dt><dd>{latest.rows.toLocaleString('es-AR')}</dd>
          <dt>Anulados</dt><dd>{latest.annulled.toLocaleString('es-AR')}</dd>
          <dt>Fecha de importación</dt><dd>{formatEsArDateTime(latest.importedAt)}</dd>
          <dt>Importado por</dt><dd>{latest.importedBy.name || latest.importedBy.email}</dd>
        </dl>
      ) : <p className="mt-2 text-sm text-muted-foreground">Todavía no hay importaciones para esta empresa.</p>}
      {onUpload && (
        <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={submit}>
          <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium">
            Archivo .xls de {companyLabels[company]}
            <input ref={input} type="file" accept=".xls" required disabled={disabled}
              className="min-w-0 rounded-md border border-input px-2 py-1 text-sm file:mr-2 file:border-0 file:bg-transparent file:font-medium disabled:opacity-50" />
          </label>
          <button type="submit" disabled={disabled}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
            <Upload className="h-4 w-4" aria-hidden="true" />{uploading ? 'Importando…' : 'Importar'}
          </button>
        </form>
      )}
    </section>
  );
}

export function MonthClosePlaceholder() {
  return (
    <section className={cardClass}>
      <h2 className="flex items-center gap-2 font-semibold">
        <CalendarCheck className="h-5 w-5 text-primary" aria-hidden="true" /> Cierre de mes
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">El cierre de mes va a estar disponible en una próxima etapa.</p>
      <p className="mt-2 text-sm">Un remito está listo para el cierre cuando tiene foto, firma y fue recibido en la oficina, y no tiene pendientes. La aclaración y el DNI no frenan el cierre.</p>
    </section>
  );
}

export function ControlTabs<T extends string>({ id, label, tabs, selected, onChange }: {
  id: string;
  label: string;
  tabs: readonly { key: T; label: string }[];
  selected: T;
  onChange: (tab: T) => void;
}) {
  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex(({ key }) => key === selected);
    const last = tabs.length - 1;
    let next: number;
    switch (event.key) {
      case 'ArrowLeft': next = index === 0 ? last : index - 1; break;
      case 'ArrowRight': next = index === last ? 0 : index + 1; break;
      case 'Home': next = 0; break;
      case 'End': next = last; break;
      default: return;
    }
    event.preventDefault();
    onChange(tabs[next].key);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  }

  return (
    <div role="tablist" aria-label={label} onKeyDown={handleKey} className="flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map(({ key, label: tabLabel }) => (
        <button key={key} type="button" role="tab" id={`${id}-${key}`} aria-selected={selected === key}
          aria-controls={`${id}-panel`} tabIndex={selected === key ? 0 : -1} onClick={() => onChange(key)}
          className={`shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${selected === key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
          {tabLabel}
        </button>
      ))}
    </div>
  );
}
