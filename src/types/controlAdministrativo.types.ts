export type MaserCompany = 'LINCE' | 'LERCARA';

export interface MaserImport {
  id: string;
  company: MaserCompany;
  month: string;
  fileName: string;
  rows: number;
  annulled: number;
  invalidNumbers: number;
  importedAt: string;
  importedBy: { id: string; name: string | null; email: string };
}

interface RemitoNumber {
  remitoRaw: string;
  prefix: number | null;
  number: number | null;
}

export interface MaserRow extends RemitoNumber {
  id: string;
  company: MaserCompany;
  date: string;
  zone: string;
  client: string;
  invoice: string;
}

export interface WebRow extends RemitoNumber {
  documentId: string;
  /** OCR date; null when unreadable. */
  remitoDate: string | null;
  uploadedAt: string;
  transport: string | null;
  uploadedBy: string | null;
  /** The OCR date looks misread ("Fecha a revisar"). */
  dateMismatch?: boolean;
}

export type FaltanteKind = 'MISSING_IN_WEB' | 'MISSING_IN_MASER';
export type FaltanteReason = 'CORREGIDO_EN_MASER' | 'OTRO';

export interface FaltanteJustification {
  reason: FaltanteReason;
  comment: string;
  at: string;
  by: { id: string; name: string | null; email: string };
}

export interface FaltanteFields {
  /** Conciliation identifier used to justify the faltante. */
  key: string;
  justification: FaltanteJustification | null;
  /** Marked "corregido en MASER" but still missing in a newer MASER Excel. */
  reappeared: boolean;
}

export interface ConciliationPair {
  maser: MaserRow;
  web: WebRow;
}

export type TypoReason = 'prefix' | 'digit' | 'transposition';

export interface Conciliation {
  month: string;
  companies: string[];
  counters: {
    maser: number;
    annulled: number;
    web: number;
    matched: number;
    missingInWeb: number;
    missingInMaser: number;
    possibleTypos: number;
    duplicates: number;
    invalidNumbers: number;
    webInvalidNumbers: number;
    webMatchesAnnulled: number;
    justifiedMissingInWeb?: number;
    justifiedMissingInMaser?: number;
  };
  matched: ConciliationPair[];
  missingInWeb: (MaserRow & FaltanteFields)[];
  missingInMaser: (WebRow & FaltanteFields)[];
  justifiedMissingInWeb?: (MaserRow & FaltanteFields)[];
  justifiedMissingInMaser?: (WebRow & FaltanteFields)[];
  possibleTypos: (ConciliationPair & { reason: TypoReason })[];
  duplicates: { side: 'maser' | 'web'; key: string; rows: (MaserRow | WebRow)[] }[];
  annulled: MaserRow[];
  invalidNumbers: MaserRow[];
  webInvalidNumbers: WebRow[];
  webMatchesAnnulled: ConciliationPair[];
}

export type PendingReason = 'FALTANTE' | 'FOTO_ILEGIBLE' | 'RECLAMADO_CHOFER' | 'VOLVIO_LOGISTICA' | 'OTRO';
export type CloseState = 'ANULADO' | 'LISTO' | 'JUSTIFICADO' | 'PENDIENTE' | 'SIN_FOTO' | 'SIN_FIRMA' | 'SIN_RECIBIR';

type ControlActor = MaserImport['importedBy'];

export interface CloseRow extends Pick<MaserRow, 'company' | 'date' | 'zone' | 'client' | 'invoice' | 'remitoRaw'> {
  key: string;
  annulled: boolean;
  documentId: string | null;
  photo: boolean;
  signature: boolean;
  clarification: boolean;
  dni: boolean;
  received: { at: string; by: ControlActor } | null;
  pending: { reason: PendingReason; note: string | null; at: string } | null;
  /** Justified as missing in the web: it does not block the close. */
  justification?: FaltanteJustification | null;
  state: CloseState;
}

export interface MonthClosedInfo {
  closedAt: string;
  closedBy: ControlActor;
}

export interface MonthClose {
  month: string;
  closed: MonthClosedInfo | null;
  counters: {
    maser: number;
    annulled: number;
    withPhoto: number;
    received: number;
    pending: number;
    withoutSignature: number;
    withoutClarificationOrDni: number;
    ready: number;
    justified?: number;
    progress: number;
  };
  blocking: number;
  rows: CloseRow[];
}
