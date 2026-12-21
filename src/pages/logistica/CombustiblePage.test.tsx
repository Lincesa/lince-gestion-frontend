import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UserProfile } from '@/types';
import type { FuelLoadView, TransportView } from '@/types/logistica.types';
import { resolveFieldJailRedirect } from '@/router/fieldJail';
import * as XLSX from 'xlsx';
import { FuelLoadFilterFields, FuelLoadsTable, PlatesDialog, listOwnFleetFuelLoads, listOwnFleetTransports, listFuelFilterVehicles, applyRotatedFuelPhoto, buildFuelLoadsSheet, canDeleteFuelLoads, excelSerial, fuelLoadsQuery, fuelLoadPhotoPath, fuelPlates, isFuelLoadPhoto, parseKm } from './CombustiblePage';
import { GlobalRole } from '@/types/auth.types';
import { toggleTransportFuelLoads } from './TransportesPage';
import { logisticaApi } from '@/api/logistica';
import type { VehicleView } from '@/types/logistica.types';

function load(overrides: Partial<FuelLoadView> = {}): FuelLoadView {
  return {
    id: 'load-1',
    transportId: 't-1',
    transportName: 'TTe. LINCE',
    driverId: 'u-1',
    driverName: 'Juan Pérez',
    vehicleId: 'v-1',
    vehiclePlate: 'AB123CD',
    vehicleLabel: 'Scania',
    liters: 152.5,
    odometerKm: 123456,
    latitude: -26.8241,
    longitude: -65.2226,
    placeNote: 'YPF Ruta 9',
    tankFilled: true,
    notFilledReason: null,
    fuelBrand: 'YPF',
    loadedAt: '2026-11-02T13:30:00.000Z',
    createdAt: '2026-11-02T13:31:00.000Z',
    ticketUrl: 'https://s3.test/ticket.jpg',
    odometerUrl: null,
    ...overrides,
  };
}

describe('FuelLoadsTable', () => {
  it('renders liters, truck, driver, place and a maps link when the load has coordinates', () => {
    const html = renderToStaticMarkup(<FuelLoadsTable items={[load()]} onPreview={() => {}} />);
    expect(html).toContain('152,5');
    expect(html).toContain('AB123CD · Scania');
    expect(html).toContain('Juan Pérez');
    expect(html).toContain('TTe. LINCE');
    expect(html).toContain('YPF Ruta 9');
    expect(html).toContain('https://www.google.com/maps?q=-26.8241,-65.2226');
    expect(html).toContain('https://s3.test/ticket.jpg');
  });

  it('omits the maps link without coordinates', () => {
    const html = renderToStaticMarkup(
      <FuelLoadsTable items={[load({ latitude: null, longitude: null })]} onPreview={() => {}} />,
    );
    expect(html).toContain('YPF Ruta 9');
    expect(html).not.toContain('google.com/maps');
  });

  it('shows every ticket photo of a load filled in several charges', () => {
    const html = renderToStaticMarkup(
      <FuelLoadsTable items={[load({ extraTicketUrls: ['https://s3.test/t2.jpg', 'https://s3.test/t3.jpg'] })]} onPreview={() => {}} />,
    );
    expect(html).toContain('https://s3.test/ticket.jpg');
    expect(html).toContain('https://s3.test/t2.jpg');
    expect(html).toContain('https://s3.test/t3.jpg');
    expect(html).toContain('3 tickets');
  });

  it('shows a single ticket without a count when there are no extras', () => {
    const html = renderToStaticMarkup(<FuelLoadsTable items={[load()]} onPreview={() => {}} />);
    expect(html).not.toContain('tickets');
  });

  it('shows the empty state', () => {
    const html = renderToStaticMarkup(<FuelLoadsTable items={[]} onPreview={() => {}} />);
    expect(html).toContain('No hay cargas de combustible');
  });
});

describe('fuelLoadsQuery', () => {
  it('passes the filters through to the list request', () => {
    expect(fuelLoadsQuery({
      page: 3,
      transportId: 't-1',
      vehicleId: 'v-1',
      dateFrom: '2026-11-01',
      dateTo: '2026-11-30',
    })).toEqual({
      page: 3,
      limit: 20,
      transportId: 't-1',
      vehicleId: 'v-1',
      dateFrom: '2026-11-01',
      dateTo: '2026-11-30',
    });
  });

  it('sends a truck filter without requiring a transport selection', () => {
    expect(fuelLoadsQuery({ page: 1, vehicleId: 'v-1' })).toEqual({ page: 1, limit: 20, vehicleId: 'v-1' });
  });
});

const lince = { id: 't-1', name: 'TTe. LINCE', ownFleet: true };
const martinez = { id: 't-2', name: 'MARTINEZ', ownFleet: false };
const lince2 = { id: 't-3', name: 'TTe. LINCE 2', ownFleet: true };
const truck = (id: string, transportId: string, plate: string): VehicleView =>
  ({ id, transportId, plate, label: null, kind: 'camion', active: true });

describe('own-fleet plates', () => {
  const ownTruck = truck('v-1', lince.id, 'AB080SH');
  const otherTruck = truck('v-2', martinez.id, 'ZZ999ZZ');
  const secondTruck = truck('v-3', lince2.id, 'OUJ944');

  it('shows the only own transport’s plates directly, without a selector', () => {
    const html = renderToStaticMarkup(<PlatesDialog
      open onClose={() => {}} transports={[lince, martinez]} vehicles={[ownTruck, otherTruck]}
    />);
    expect(html).not.toContain('<select');
    expect(html).not.toContain('MARTINEZ');
    expect(html).not.toContain('ZZ999ZZ');
    expect(html).toContain('AB080SH');
  });

  it('offers only own transports when there is more than one', () => {
    const html = renderToStaticMarkup(<PlatesDialog
      open onClose={() => {}} transports={[lince, martinez, lince2]} vehicles={[ownTruck, otherTruck, secondTruck]}
    />);
    expect(html).toContain('<select');
    expect(html).toContain('value="t-1"');
    expect(html).toContain('value="t-3"');
    expect(html).not.toContain('MARTINEZ');
    expect(html).toContain('AB080SH');
    expect(html).not.toContain('OUJ944');
  });

  it('explains how to mark an own transport when none exists and disables adding', () => {
    const html = renderToStaticMarkup(<PlatesDialog
      open onClose={() => {}} transports={[martinez]} vehicles={[otherTruck]}
    />);
    expect(html).toContain('Marcá un transporte como');
    expect(html).toContain('Flota propia');
    expect(html).toContain('Transportes');
    expect(html).not.toContain('<select');
    expect(html).not.toContain('ZZ999ZZ');
    expect(html).toMatch(/<button[^>]+disabled=""[^>]*>(?:(?!<\/button>).)*Agregar/);
  });

  it('loads trucks for each own transport and shows just a plate filter plus the date filters', async () => {
    const listTransports = vi.spyOn(logisticaApi, 'listComplianceTransports').mockResolvedValue([lince, martinez, lince2]);
    const listVehicles = vi.spyOn(logisticaApi, 'listVehicles').mockImplementation(async (id) => (
      id === lince.id ? [ownTruck] : id === lince2.id ? [secondTruck] : [otherTruck]
    ));
    try {
      const transports = await listOwnFleetTransports();
      const vehicles = await listFuelFilterVehicles(transports);
      const html = renderToStaticMarkup(<FuelLoadFilterFields
        filters={{}} vehicles={vehicles} patch={() => {}} clear={() => {}}
      />);
      expect(listTransports).toHaveBeenCalledOnce();
      expect(listVehicles.mock.calls).toEqual([[lince.id], [lince2.id]]);
      expect(html.match(/<select/g)).toHaveLength(1);
      expect(html).toContain('Patente');
      expect(html).not.toContain('Transporte');
      expect(html).toContain('value="v-1">AB080SH');
      expect(html).toContain('value="v-3">OUJ944');
      expect(html).not.toContain('ZZ999ZZ');
      expect(html).toContain('Desde');
      expect(html).toContain('Hasta');
    } finally {
      listTransports.mockRestore();
      listVehicles.mockRestore();
    }
  });
});

describe('own-fleet fuel loads', () => {
  it('scopes the plate and date request to its own transport', async () => {
    const list = vi.spyOn(logisticaApi, 'listFuelLoads').mockResolvedValue({ items: [load()], total: 1, page: 1, limit: 20 });
    try {
      await expect(listOwnFleetFuelLoads([lince], { vehicleId: 'v-1', dateFrom: '2026-11-01' })).resolves.toMatchObject({ total: 1 });
      expect(list.mock.calls).toEqual([[{ transportId: 't-1', vehicleId: 'v-1', dateFrom: '2026-11-01', page: 1, limit: 20 }]]);
    } finally {
      list.mockRestore();
    }
  });

  it('combines only own-transport loads in date order with an accurate page total', async () => {
    const newest = load({ id: 'newest', transportId: lince2.id, loadedAt: '2026-11-03T12:00:00Z' });
    const oldest = load({ id: 'oldest', transportId: lince.id });
    const list = vi.spyOn(logisticaApi, 'listFuelLoads').mockImplementation(async ({ transportId } = {}) => ({
      items: [transportId === lince.id ? oldest : newest], total: 1, page: 1, limit: 20,
    }));
    try {
      await expect(listOwnFleetFuelLoads([lince, martinez, lince2], {})).resolves.toEqual({
        items: [newest, oldest], total: 2, page: 1, limit: 20,
      });
      expect(list.mock.calls.map(([params]) => params?.transportId)).toEqual([lince.id, lince2.id]);
    } finally {
      list.mockRestore();
    }
  });

  it('does not request unfiltered loads when no transport is marked as own fleet', async () => {
    const list = vi.spyOn(logisticaApi, 'listFuelLoads');
    try {
      await expect(listOwnFleetFuelLoads([martinez], {})).resolves.toEqual({ items: [], total: 0, page: 1, limit: 20 });
      expect(list).not.toHaveBeenCalled();
    } finally {
      list.mockRestore();
    }
  });
});

describe('toggleTransportFuelLoads', () => {
  it('sends the inverted fuelLoadsEnabled flag', async () => {
    const setFlag = vi.fn().mockResolvedValue({});
    const transport = { id: 't-1', fuelLoadsEnabled: false } as TransportView;
    await toggleTransportFuelLoads(transport, setFlag);
    expect(setFlag).toHaveBeenCalledWith('t-1', true);

    await toggleTransportFuelLoads({ ...transport, fuelLoadsEnabled: true }, setFlag);
    expect(setFlag).toHaveBeenLastCalledWith('t-1', false);
  });
});

describe('Combustible route access', () => {
  it('keeps field users out of the office fuel loads page', () => {
    expect(resolveFieldJailRedirect({ profile: UserProfile.TRANSPORTE, pathname: '/logistica/combustible' }))
      .toBe('/logistica/mi-transporte');
    expect(resolveFieldJailRedirect({ profile: UserProfile.TAG, pathname: '/logistica/combustible' }))
      .toBe('/ocr/remitos');
  });
});

describe('fuel load deletion', () => {
  it('is only for the superadmin', () => {
    expect(canDeleteFuelLoads({ globalRole: GlobalRole.SUPERADMIN })).toBe(true);
    expect(canDeleteFuelLoads({ globalRole: GlobalRole.ADMIN })).toBe(false);
    expect(canDeleteFuelLoads({ globalRole: GlobalRole.USER })).toBe(false);
    expect(canDeleteFuelLoads(null)).toBe(false);
  });

  it('shows a delete button per row when deletion is allowed', () => {
    const html = renderToStaticMarkup(
      <FuelLoadsTable items={[load()]} onPreview={() => {}} onDelete={() => {}} />,
    );
    expect(html).toContain('aria-label="Eliminar carga"');
  });

  it('hides the delete button otherwise', () => {
    const html = renderToStaticMarkup(<FuelLoadsTable items={[load()]} onPreview={() => {}} />);
    expect(html).not.toContain('Eliminar carga');
  });
});

describe('fuel load correction', () => {
  it('shows an edit button per row when editing is allowed', () => {
    const html = renderToStaticMarkup(
      <FuelLoadsTable items={[load()]} onPreview={() => {}} onEdit={() => {}} />,
    );
    expect(html).toContain('aria-label="Corregir carga"');
  });

  it('hides the edit button otherwise', () => {
    const html = renderToStaticMarkup(<FuelLoadsTable items={[load()]} onPreview={() => {}} />);
    expect(html).not.toContain('Corregir carga');
  });

  it('reads the km as typed, with or without thousands dots', () => {
    expect(parseKm('687716')).toBe(687716);
    expect(parseKm(' 687.716 ')).toBe(687716);
    expect(parseKm('')).toBeNull();
    expect(parseKm('68a')).toBeNull();
    expect(parseKm('-5')).toBeNull();
    expect(parseKm('687,5')).toBeNull();
  });
});

describe('fuel loads Excel report', () => {
  const ORIGIN = 'https://gestion.test';
  const rows = (sheet: XLSX.WorkSheet) => XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null });

  it('follows the order of the old form sheet, with the extra tickets at the end', () => {
    const [header] = rows(buildFuelLoadsSheet([load()], ORIGIN));
    expect(header).toEqual([
      'Marca temporal', 'Chofer', 'Transporte', 'Patente', 'Fecha', 'Litros',
      '¿Se llenó?', 'Motivo', 'Bandera', 'Km tacómetro', 'Foto ticket', 'Foto tacómetro',
      'Foto ticket 2', 'Foto ticket 3',
    ]);
  });

  it('links the extra ticket photos to the web app (several loads at one station)', () => {
    const sheet = buildFuelLoadsSheet([
      load({ extraTicketUrls: ['https://s3.test/t2.jpg', 'https://s3.test/t3.jpg'] }),
      load({ id: 'load-2', extraTicketUrls: ['https://s3.test/t2b.jpg'] }),
    ], ORIGIN);
    const [, first, second] = rows(sheet);
    expect(first.slice(12)).toEqual(['Ver ticket 2', 'Ver ticket 3']);
    expect(second.slice(12)).toEqual(['Ver ticket 2', null]);
    expect(sheet.M2.l?.Target).toBe('https://gestion.test/logistica/combustible/load-1/foto/ticket-2');
    expect(sheet.N2.l?.Target).toBe('https://gestion.test/logistica/combustible/load-1/foto/ticket-3');
    expect(sheet.N3?.l).toBeUndefined();
    expect(JSON.stringify(sheet)).not.toContain('s3.test');
  });

  it('keeps numbers and dates as numbers and blanks for missing data', () => {
    const sheet = buildFuelLoadsSheet([
      load({ odometerUrl: 'https://s3.test/odo.jpg' }),
      load({
        id: 'load-2', vehiclePlate: null, odometerKm: null, placeNote: null, odometerUrl: null,
        tankFilled: false, notFilledReason: 'Se cortó el sistema', fuelBrand: 'Shell',
      }),
      load({ id: 'load-3', tankFilled: null, fuelBrand: null }),
    ], ORIGIN);
    const [, first, second, third] = rows(sheet);
    expect(first).toEqual([
      excelSerial(new Date('2026-11-02T13:31:00.000Z')), 'Juan Pérez', 'TTe. LINCE', 'AB123CD',
      excelSerial(new Date('2026-11-02T13:30:00.000Z')), 152.5, 'SI', null, 'YPF',
      123456, 'Ver ticket', 'Ver tacómetro', null, null,
    ]);
    expect(second.slice(3, 12)).toEqual([
      null, expect.any(Number), 152.5, 'NO', 'Se cortó el sistema', 'Shell', null, 'Ver ticket', null,
    ]);
    // Loads recorded before the app asked stay blank, never "NO".
    expect(third.slice(6, 9)).toEqual([null, null, null]);
    expect(sheet.A2.z).toBe('dd/mm/yyyy hh:mm');
    expect(sheet.E2.z).toBe('dd/mm/yyyy hh:mm');
  });

  it('links the photos to the web app, never to an expiring storage link', () => {
    const sheet = buildFuelLoadsSheet([load({ odometerUrl: 'https://s3.test/odo.jpg' })], ORIGIN);
    expect(sheet.K2.l?.Target).toBe('https://gestion.test/logistica/combustible/load-1/foto/ticket');
    expect(sheet.L2.l?.Target).toBe('https://gestion.test/logistica/combustible/load-1/foto/odometer');
    expect(JSON.stringify(sheet)).not.toContain('s3.test');
  });

  it('builds the photo path the route serves', () => {
    expect(fuelLoadPhotoPath('load-1', 'ticket')).toBe('/logistica/combustible/load-1/foto/ticket');
    expect(fuelLoadPhotoPath('load-1', 'ticket-2')).toBe('/logistica/combustible/load-1/foto/ticket-2');
  });

  it('accepts the extra ticket photo ids in the photo route', () => {
    expect(isFuelLoadPhoto('ticket-2')).toBe(true);
    expect(isFuelLoadPhoto('ticket-3')).toBe(true);
    expect(isFuelLoadPhoto('odometer')).toBe(true);
    expect(isFuelLoadPhoto('ticket-4')).toBe(false);
  });
});

describe('excelSerial', () => {
  it('shows in Excel the same local date and minute the page shows', () => {
    const date = new Date('2026-11-03T23:53:00.000Z');
    const pad = (n: number) => String(n).padStart(2, '0');
    const local = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    expect(XLSX.SSF.format('dd/mm/yyyy hh:mm', excelSerial(date))).toBe(local);
  });
});

describe('fuel loads table answers', () => {
  it('shows whether the tank was filled, why not, and the brand', () => {
    const html = renderToStaticMarkup(
      <FuelLoadsTable
        items={[load({ tankFilled: false, notFilledReason: 'Pq cortó la tarjeta', fuelBrand: 'Shell' })]}
        onPreview={() => {}}
      />,
    );
    expect(html).toContain('NO');
    expect(html).toContain('Pq cortó la tarjeta');
    expect(html).toContain('Shell');
  });
});

describe('fuelPlates', () => {
  it('lists the active trucks of a transport by plate, without bateas', () => {
    const v = (id: string, plate: string, kind: 'camion' | 'batea' | 'otro' | null, active = true) =>
      ({ id, transportId: 't-1', plate, label: null, kind, active });
    expect(fuelPlates([
      v('1', 'OUJ944', 'camion'),
      v('2', 'BAT001', 'batea'),
      v('3', 'AB080SH', null),
      v('4', 'AA000AA', 'camion', false),
    ]).map((x) => x.plate)).toEqual(['AB080SH', 'OUJ944']);
  });
});

describe('applyRotatedFuelPhoto (Trello #95)', () => {
  const page = { items: [load(), load({ id: 'load-2', ticketUrl: 'https://s3.test/other.jpg' })], total: 2, page: 1, limit: 20 };

  it('shows the rotated ticket in its row and leaves the others alone', () => {
    const next = applyRotatedFuelPhoto(page, 'load-1', 'ticket', 'https://s3.test/ticket-rotated.jpg');
    expect(next?.items.map((l) => l.ticketUrl)).toEqual(['https://s3.test/ticket-rotated.jpg', 'https://s3.test/other.jpg']);
  });

  it('updates the odometer photo when that one was rotated', () => {
    const next = applyRotatedFuelPhoto(page, 'load-2', 'odometer', 'https://s3.test/odo-rotated.jpg');
    expect(next?.items[1].odometerUrl).toBe('https://s3.test/odo-rotated.jpg');
    expect(next?.items[1].ticketUrl).toBe('https://s3.test/other.jpg');
  });

  it('updates the extra ticket that was rotated and keeps the other ones', () => {
    const withExtras = { ...page, items: [load({ extraTicketUrls: ['https://s3.test/t2.jpg', 'https://s3.test/t3.jpg'] })] };
    const next = applyRotatedFuelPhoto(withExtras, 'load-1', 'ticket-3', 'https://s3.test/t3-rotated.jpg');
    expect(next?.items[0].extraTicketUrls).toEqual(['https://s3.test/t2.jpg', 'https://s3.test/t3-rotated.jpg']);
    expect(next?.items[0].ticketUrl).toBe('https://s3.test/ticket.jpg');
  });

  it('keeps an empty page empty', () => {
    expect(applyRotatedFuelPhoto(null, 'load-1', 'ticket', 'x')).toBeNull();
  });
});
