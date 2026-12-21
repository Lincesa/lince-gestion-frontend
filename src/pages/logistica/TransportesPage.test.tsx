import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { api } from '@/api/client';
import type { TransportMemberView, TransportView } from '@/types/logistica.types';
import { TransportOwnFleetSwitch, resetMemberPassword, updateTransportOwnFleet } from './TransportesPage';

const member = { id: 'm-1', userId: 'u-1', email: 'chofer@lincesa.com.ar', name: 'Chofer', role: 'CHOFER', active: true } as TransportMemberView;

const transport: TransportView = {
  id: 't-1', name: 'TTe. LINCE', slug: 'tte-lince', ownFleet: false, fuelLoadsEnabled: false,
  allowedPrefijos: [], active: true, members: [],
};

describe('Flota propia', () => {
  it('shows the setting and its hint for the transport', () => {
    const html = renderToStaticMarkup(
      <TransportOwnFleetSwitch transport={transport} saving={false} onChange={() => {}} />,
    );
    expect(html).toContain('aria-label="Flota propia de TTe. LINCE"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('Sus camiones aparecen en Combustible');
  });

  it.each([true, false])('PATCHes ownFleet: %s without changing other transport settings', async (ownFleet) => {
    const patch = vi.spyOn(api, 'patch').mockResolvedValue({ ...transport, ownFleet });
    try {
      await updateTransportOwnFleet(transport.id, ownFleet);
      expect(patch.mock.calls).toEqual([['/logistica/transports/t-1', { ownFleet }]]);
    } finally {
      patch.mockRestore();
    }
  });
});

describe('resetMemberPassword', () => {
  it('resets the member account (not the membership) and returns the temporary password', async () => {
    const reset = vi.fn().mockResolvedValue({ id: 'u-1', temporaryPassword: 'Nueva12345', mustChangePassword: true });
    await expect(resetMemberPassword(member, '  Nueva12345 ', reset)).resolves.toBe('Nueva12345');
    expect(reset).toHaveBeenCalledWith('u-1', 'Nueva12345');
  });

  it('rejects a password shorter than 8 characters without calling the API', async () => {
    const reset = vi.fn();
    await expect(resetMemberPassword(member, 'corta', reset)).rejects.toThrow('La contraseña debe tener al menos 8 caracteres');
    expect(reset).not.toHaveBeenCalled();
  });
});
