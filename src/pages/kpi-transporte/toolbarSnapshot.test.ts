import { describe, expect, it } from 'vitest';
import { buildToolbarSnapshot, type ToolbarInput } from './toolbarSnapshot';

const archivo = {
  id: 'f1', fileName: 'YPF noviembre.xlsx', size: 2_500_000, lastModified: 1, uploadedByName: 'Luciana', createdAt: '2026-12-07T21:00:00.000Z',
};

const base: ToolbarInput = { estado: null, puedeEditar: true, archivos: [], avisoArchivos: null, cargasApp: null };

describe('buildToolbarSnapshot', () => {
  it('names the stored files in the button and describes each one', () => {
    const s = buildToolbarSnapshot({ ...base, archivos: [archivo] });
    expect(s.archivosTitulo).toBe('Archivos guardados (1)');
    expect(s.archivos).toEqual([{ id: 'f1', nombre: 'YPF noviembre.xlsx', detalle: expect.stringMatching(/^2\.4 MB · Luciana · \d{1,2}\/12\/2026$/), quitable: true }]);
    expect(s.alerta).toBe(false);
  });

  it('lets only editors remove files and explains how to add them', () => {
    expect(buildToolbarSnapshot({ ...base, puedeEditar: false, archivos: [archivo] }).archivos[0].quitable).toBe(false);
    expect(buildToolbarSnapshot({ ...base }).vacio).toMatch(/Cargalos en el reporte/);
    expect(buildToolbarSnapshot({ ...base, puedeEditar: false }).vacio).not.toMatch(/Cargalos/);
  });

  it('offers retry and reload for a failed save, only to editors', () => {
    const estado = { tipo: 'error' as const, texto: 'No se guardó: sin conexión', reintentable: true };
    expect(buildToolbarSnapshot({ ...base, estado }).estado).toEqual({ texto: 'No se guardó: sin conexión', tipo: 'error', acciones: ['reintentar', 'recargar'] });
    expect(buildToolbarSnapshot({ ...base, estado: { ...estado, reintentable: false } }).estado?.acciones).toEqual(['recargar']);
    expect(buildToolbarSnapshot({ ...base, puedeEditar: false, estado }).estado?.acciones).toEqual([]);
  });

  it('summarizes the app fuel loads and warns about loads without a truck', () => {
    const s = buildToolbarSnapshot({
      ...base,
      cargasApp: {
        bytes: null, incluidas: 12, repetidas: 2,
        sinCamion: [{ id: 'l9', loadedAt: '2026-11-20T13:45:00.000Z', liters: 80, plate: null, driverName: 'Juan', odometerKm: null, tankFilled: null, fuelBrand: null, notFilledReason: null, placeNote: null }],
      },
    });
    expect(s.avisos).toContainEqual({ tipo: 'info', texto: 'Cargas de combustible de la app: 12 sumadas al reporte, 2 ya estaban en el Google Form.' });
    expect(s.sinCamion).toEqual([expect.stringMatching(/ · Juan · 80 L$/)]);
    expect(s.alerta).toBe(true);
  });

  it('flags the button when something needs attention', () => {
    expect(buildToolbarSnapshot({ ...base, avisoArchivos: { tipo: 'error', texto: 'No se guardaron los archivos' } }).alerta).toBe(true);
    expect(buildToolbarSnapshot({ ...base, avisoArchivos: { tipo: 'info', texto: 'Guardando…' } }).alerta).toBe(false);
  });
});
