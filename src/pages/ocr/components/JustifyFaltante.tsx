import { useState } from 'react';
import type { FaltanteFields, FaltanteKind, FaltanteReason } from '@/types/controlAdministrativo.types';
import { formatEsArDateTime } from '@/utils/remitoAnnul';

export type JustifyHandler = (kind: FaltanteKind, faltante: string, reason: FaltanteReason | null, comment?: string) => Promise<void>;

const reasonLabels: Record<FaltanteReason, string> = {
  CORREGIDO_EN_MASER: 'Corregido en MASER',
  OTRO: 'Otro motivo',
};

function errorText(cause: unknown) {
  return cause instanceof Error && cause.message ? cause.message : 'No se pudo guardar la justificación.';
}

/** Tick + comment that takes a conciliation faltante out of the pending list (Trello #105). */
export function JustifyFaltante({ kind, faltante, remito, onJustify }: {
  kind: FaltanteKind;
  faltante: FaltanteFields;
  remito: string;
  onJustify?: JustifyHandler;
}) {
  const { justification, reappeared } = faltante;
  const justified = Boolean(justification) && !reappeared;
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState<FaltanteReason>(kind === 'MISSING_IN_MASER' ? 'CORREGIDO_EN_MASER' : 'OTRO');
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(nextReason: FaltanteReason | null, nextComment?: string) {
    if (!onJustify) return;
    if (nextReason && !nextComment?.trim()) {
      setError('Escribí un comentario para justificar el faltante.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onJustify(kind, faltante.key, nextReason, nextComment?.trim());
      setEditing(false);
      setComment('');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setSaving(false);
    }
  }

  const summary = justification && (
    <span className="block whitespace-normal text-xs text-muted-foreground">
      {reasonLabels[justification.reason]}: {justification.comment} · {justification.by.name || justification.by.email}
      {' · '}{formatEsArDateTime(justification.at)}
    </span>
  );

  return (
    <div className="min-w-56 space-y-1">
      {reappeared && (
        <span role="status" className="inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
          Volvió a faltar en el último Excel de MASER
        </span>
      )}
      {onJustify ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" aria-label={`Justificar remito ${remito}`} checked={justified || editing} disabled={saving}
            onChange={(event) => {
              if (justified && !event.target.checked) void submit(null);
              else setEditing(event.target.checked);
            }} />
          {justified ? 'Justificado' : 'Justificar'}
        </label>
      ) : justified && <span className="text-sm">Justificado</span>}
      {summary}
      {editing && !justified && (
        <div className="grid gap-1">
          {kind === 'MISSING_IN_MASER' && (
            <select aria-label={`Motivo del remito ${remito}`} value={reason} onChange={(event) => setReason(event.target.value as FaltanteReason)}
              className="rounded-md border border-input bg-background px-2 py-1 text-sm">
              {(['CORREGIDO_EN_MASER', 'OTRO'] as const).map((value) => <option key={value} value={value}>{reasonLabels[value]}</option>)}
            </select>
          )}
          <input aria-label={`Comentario del remito ${remito}`} value={comment} onChange={(event) => setComment(event.target.value)}
            placeholder="Comentario obligatorio" className="rounded-md border border-input bg-background px-2 py-1 text-sm" />
          <button type="button" disabled={saving} onClick={() => void submit(reason, comment)}
            className="rounded-md bg-primary px-2 py-1 text-sm font-medium text-primary-foreground disabled:opacity-50">
            Guardar
          </button>
        </div>
      )}
      {error && <span role="alert" className="block text-xs text-destructive">{error}</span>}
    </div>
  );
}
