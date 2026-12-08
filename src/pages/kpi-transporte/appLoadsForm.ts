import * as XLSX from 'xlsx';
import type { CargaApp } from '@/api/kpiTransporte';

/**
 * Trello #115: the drivers' fuel loads recorded in the app reach the report as one
 * more drivers' form, next to the Google Form exports. The report merges forms by
 * same day + exact liters and adds liters of answers with the same truck and km,
 * so an app load already answered in a Google Form is dropped here first.
 */
export const APP_LOADS_FILE = 'Cargas de la app (choferes).xlsx';

const HEADERS = ['Marca temporal', 'Chofer', 'Patente', 'Litros', '¿Se llenó el tanque?', 'Bandera', 'KM tacómetro', 'Observación'];
/** Argentina has no daylight saving time: UTC-3 all year. */
const ARGENTINA_OFFSET_MS = 3 * 60 * 60 * 1000;
const pad = (n: number) => String(n).padStart(2, '0');

export interface FormRow {
  plate: string;
  day: string;
  liters: number;
}

export interface AppLoadsForm {
  /** The generated workbook, or null when there is nothing to add. */
  bytes: ArrayBuffer | null;
  incluidas: number;
  repetidas: number;
  sinCamion: CargaApp[];
}

export const plateKey = (plate: unknown) => String(plate ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const header = (t: unknown) => String(t ?? '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function argentina(iso: string) {
  const d = new Date(new Date(iso).getTime() - ARGENTINA_OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() };
}

const dayOfLoad = (iso: string) => { const a = argentina(iso); return `${a.y}-${pad(a.m)}-${pad(a.d)}`; };
const timestamp = (iso: string) => { const a = argentina(iso); return `${pad(a.d)}/${pad(a.m)}/${a.y} ${pad(a.h)}:${pad(a.mi)}:${pad(a.s)}`; };

/** Day of a form cell: an Excel serial date or "dd/mm/yyyy[ hh:mm:ss]". */
function dayOfCell(value: unknown): string | null {
  if (typeof value === 'number') {
    const p = XLSX.SSF.parse_date_code(value);
    return p ? `${p.y}-${pad(p.m)}-${pad(p.d)}` : null;
  }
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/.exec(String(value ?? '').trim());
  if (!m) return null;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return `${year}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
}

function liters(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Rows of a Google Form export, recognized like the report does (Marca temporal + Litros), or null. */
export function googleFormRows(bytes: ArrayBuffer): FormRow[] | null {
  // Header first: satelital workbooks are large and are never forms.
  const first = XLSX.read(bytes, { type: 'array', sheetRows: 1 });
  const firstRow = XLSX.utils.sheet_to_json<unknown[]>(first.Sheets[first.SheetNames[0]], { header: 1, raw: true })[0] ?? [];
  const firstHead = firstRow.map(header);
  if (!firstHead.some((e) => e.startsWith('MARCA TEMPORAL')) || !firstHead.some((e) => e.startsWith('LITROS'))) return null;
  const wb = XLSX.read(bytes, { type: 'array' });
  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true });
  const head = (rows[0] ?? []).map(header);
  const cMarca = head.findIndex((e) => e.startsWith('MARCA TEMPORAL'));
  const cLitros = head.findIndex((e) => e.startsWith('LITROS'));
  if (cMarca < 0 || cLitros < 0) return null;
  const cPatente = head.findIndex((e) => e.startsWith('PATENTE') || e.startsWith('DOMINIO'));
  const cFecha = head.findIndex((e) => e === 'FECHA');
  return rows.slice(1).flatMap((r) => {
    if (r?.[cMarca] == null || r[cMarca] === '') return [];
    const day = dayOfCell(cFecha >= 0 && r[cFecha] != null && r[cFecha] !== '' ? r[cFecha] : r[cMarca]);
    const l = liters(r[cLitros]);
    return day && l ? [{ plate: plateKey(cPatente >= 0 ? r[cPatente] : ''), day, liters: l }] : [];
  });
}

/** The same fill answered in a form: same truck and day, liters within 2% (at least 1 L). */
function answeredInForm(load: CargaApp, form: FormRow[]) {
  if (!load.plate) return false;
  const plate = plateKey(load.plate), day = dayOfLoad(load.loadedAt);
  return form.some((f) => f.plate === plate && f.day === day && Math.abs(f.liters - load.liters) <= Math.max(1, load.liters * 0.02));
}

export function buildAppLoadsForm(loads: CargaApp[], form: FormRow[]): AppLoadsForm {
  const incluidas = loads.filter((l) => !answeredInForm(l, form));
  if (!incluidas.length) return { bytes: null, incluidas: 0, repetidas: loads.length, sinCamion: [] };
  const rows = incluidas.map((l) => [
    timestamp(l.loadedAt),
    l.driverName ?? '',
    l.plate ?? null,
    l.liters,
    l.tankFilled == null ? '' : l.tankFilled ? 'Sí' : 'No',
    l.fuelBrand ?? '',
    l.odometerKm ?? '',
    ['Cargada desde la app', l.notFilledReason && `No se llenó: ${l.notFilledReason}`, l.placeNote && `Lugar: ${l.placeNote}`]
      .filter(Boolean).join(' / '),
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([HEADERS, ...rows]), 'Cargas app');
  return {
    bytes: XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer,
    incluidas: incluidas.length,
    repetidas: loads.length - incluidas.length,
    sinCamion: incluidas.filter((l) => !l.plate),
  };
}
