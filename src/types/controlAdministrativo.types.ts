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
  remitoDate: string;
  uploadedAt: string;
  transport: string | null;
  uploadedBy: string | null;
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
  };
  matched: ConciliationPair[];
  missingInWeb: MaserRow[];
  missingInMaser: WebRow[];
  possibleTypos: (ConciliationPair & { reason: TypoReason })[];
  duplicates: { side: 'maser' | 'web'; key: string; rows: (MaserRow | WebRow)[] }[];
  annulled: MaserRow[];
  invalidNumbers: MaserRow[];
  webInvalidNumbers: WebRow[];
  webMatchesAnnulled: ConciliationPair[];
}

export type PendingReason = 'FALTANTE' | 'FOTO_ILEGIBLE' | 'RECLAMADO_CHOFER' | 'VOLVIO_LOGISTICA' | 'OTRO';
export type CloseState = 'ANULADO' | 'LISTO' | 'PENDIENTE' | 'SIN_FOTO' | 'SIN_FIRMA' | 'SIN_RECIBIR';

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
    progress: number;
  };
  blocking: number;
  rows: CloseRow[];
}
