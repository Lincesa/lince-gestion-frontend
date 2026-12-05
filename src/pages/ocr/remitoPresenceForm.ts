export type PresenceStatus = 'si' | 'duda' | 'no';

export interface EditForm {
  fecha: string;
  numeroRemito: string;
  firmaEstado: PresenceStatus;
  aclaracionEstado: PresenceStatus;
  dniEstado: PresenceStatus;
}

export function normalizePresence(value: unknown): PresenceStatus {
  const raw = String(value ?? '').trim().toLowerCase();
  if (['si', 'sí', 'true', 'presente', 'detectado', 'ok'].includes(raw)) return 'si';
  if (['no', 'false'].includes(raw)) return 'no';
  return 'duda';
}

export function buildInitialForm(data: Record<string, string> | null | undefined): EditForm {
  const ptoVenta = data?.['ptoVenta']?.trim() ?? '';
  const nroRemito = data?.['nroRemito']?.trim() ?? data?.['numero']?.trim() ?? '';
  const numeroRemito = ptoVenta && nroRemito ? `${ptoVenta}-${nroRemito}` : nroRemito;

  return {
    fecha: data?.['fecha'] ?? '',
    numeroRemito,
    firmaEstado: normalizePresence(data?.['firmaEstado'] ?? data?.['firmado']),
    aclaracionEstado: normalizePresence(data?.['aclaracionEstado']),
    dniEstado: normalizePresence(data?.['dniEstado']),
  };
}

export function toUpdatePayload(form: EditForm, original: EditForm): Record<string, string> {
  const cleanNumber = form.numeroRemito.trim();
  const match = /^(\d{4,5})\s*[-–]\s*(\d{5,8})$/.exec(cleanNumber);

  return {
    fecha: form.fecha.trim(),
    ...(match
      ? { ptoVenta: match[1], nroRemito: match[2] }
      : { nroRemito: cleanNumber }),
    ...(form.firmaEstado !== original.firmaEstado && {
      firmaEstado: form.firmaEstado,
      // An uncertain signature is not evidence that the remito is unsigned.
      firmado: form.firmaEstado === 'duda' ? '' : form.firmaEstado,
    }),
    ...(form.aclaracionEstado !== original.aclaracionEstado && { aclaracionEstado: form.aclaracionEstado }),
    ...(form.dniEstado !== original.dniEstado && { dniEstado: form.dniEstado }),
  };
}
