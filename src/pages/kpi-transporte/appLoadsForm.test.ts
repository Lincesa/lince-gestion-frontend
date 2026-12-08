import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import type { CargaApp } from '@/api/kpiTransporte';
import { APP_LOADS_FILE, buildAppLoadsForm, googleFormRows } from './appLoadsForm';

const carga = (overrides: Partial<CargaApp> = {}): CargaApp => ({
  id: 'l1', loadedAt: '2026-11-20T13:45:00.000Z', liters: 120.5, plate: 'AB123CD', driverName: 'Juan Chofer',
  odometerKm: 345678, tankFilled: true, fuelBrand: 'YPF', notFilledReason: null, placeNote: null, ...overrides,
});

function sheetRows(bytes: ArrayBuffer) {
  const wb = XLSX.read(bytes, { type: 'array' });
  return XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true });
}

function googleForm(rows: unknown[][]) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Marca temporal', 'Chofer', 'Patente', 'Litros'], ...rows]), 'Respuestas');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

describe('buildAppLoadsForm', () => {
  it('builds a drivers form the report recognizes, with the time in Argentina', () => {
    const result = buildAppLoadsForm([carga({ tankFilled: false, notFilledReason: 'Sin cupo', placeNote: 'Ruta 9' })], []);
    expect(APP_LOADS_FILE).toMatch(/\.xlsx$/);
    const [header, row] = sheetRows(result.bytes!);
    expect(header).toEqual(['Marca temporal', 'Chofer', 'Patente', 'Litros', '¿Se llenó el tanque?', 'Bandera', 'KM tacómetro', 'Observación']);
    expect(row).toEqual(['20/11/2026 10:45:00', 'Juan Chofer', 'AB123CD', 120.5, 'No', 'YPF', 345678,
      'Cargada desde la app / No se llenó: Sin cupo / Lugar: Ruta 9']);
    expect(result).toMatchObject({ incluidas: 1, repetidas: 0, sinCamion: [] });
  });

  it('does not count twice a load already answered in the Google Form', () => {
    const form = [
      { plate: 'AB123CD', day: '2026-11-20', liters: 119 },
    ];
    const result = buildAppLoadsForm([
      carga(),
      carga({ id: 'l2', loadedAt: '2026-11-21T13:45:00.000Z' }),
      carga({ id: 'l3', liters: 200 }),
    ], form);
    expect(result).toMatchObject({ incluidas: 2, repetidas: 1 });
    expect(sheetRows(result.bytes!).slice(1).map((r) => [r[0], r[3]])).toEqual([['21/11/2026 10:45:00', 120.5], ['20/11/2026 10:45:00', 200]]);
  });

  it('includes loads without a truck and lists them to warn', () => {
    const sinCamion = carga({ id: 'l9', plate: null });
    const result = buildAppLoadsForm([sinCamion], [{ plate: '', day: '2026-11-20', liters: 120.5 }]);
    expect(result.incluidas).toBe(1);
    expect(result.sinCamion).toEqual([sinCamion]);
    expect(sheetRows(result.bytes!)[1][2]).toBeUndefined();
  });

  it('produces no file when there are no app loads to add', () => {
    expect(buildAppLoadsForm([], [])).toEqual({ bytes: null, incluidas: 0, repetidas: 0, sinCamion: [] });
  });
});

describe('googleFormRows', () => {
  it('reads plate, day and liters from a Google Form export', () => {
    const serial = 46346.5; // 20/11/2026 12:00 as an Excel date
    expect(googleFormRows(googleForm([
      [serial, 'Juan', 'ab 123 cd', '120,5'],
      ['21/11/2026 08:30:00', 'Luis', 'AC-456-EF', 80],
      ['', 'vacía', 'X', 10],
    ]))).toEqual([
      { plate: 'AB123CD', day: '2026-11-20', liters: 120.5 },
      { plate: 'AC456EF', day: '2026-11-21', liters: 80 },
    ]);
  });

  it('ignores a workbook that is not a drivers form', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['FECHA', 'LITROS UNIDADES']]), 'YPF');
    expect(googleFormRows(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer)).toBeNull();
  });
});
