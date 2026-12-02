import { describe, expect, it, vi } from 'vitest';
import type { FieldUserView } from '@/types/logistica.types';
import {
  countFieldUsers,
  createBlockedBySimilar,
  deleteFieldUser,
  filterFieldUsers,
  findSimilarFieldUsers,
} from './fieldUsers';

function user(overrides: Partial<FieldUserView>): FieldUserView {
  return {
    id: 'u',
    email: 'u@lincesa.com.ar',
    name: 'Usuario',
    area: 'LOGISTICA',
    active: true,
    uploadClient: 'MOBILE',
    mustChangePassword: false,
    transportId: null,
    transportName: null,
    memberRole: null,
    memberId: null,
    ...overrides,
  };
}

const juan  = user({ id: '1', name: 'Juan Pérez', email: 'jperez@lincesa.com.ar', transportId: 't1', transportName: 'Transporte Sur', memberRole: 'CHOFER' });
const maria = user({ id: '2', name: 'María Gómez', email: 'mgomez@lincesa.com.ar', transportId: 't1', transportName: 'Transporte Sur', memberRole: 'DUENO' });
const pedro = user({ id: '3', name: 'Pedro Ruiz', email: 'pruiz@lincesa.com.ar', transportId: 't2', transportName: 'Logística Norte', memberRole: 'CHOFER' });
const all = [juan, maria, pedro];

describe('filterFieldUsers (FILTRO NOMBRE / TRANSPORTE)', () => {
  it('filters by name ignoring case and accents', () => {
    expect(filterFieldUsers(all, { search: 'maria', transportId: '' })).toEqual([maria]);
  });

  it('also matches the email', () => {
    expect(filterFieldUsers(all, { search: 'pruiz', transportId: '' })).toEqual([pedro]);
  });

  it('filters by transport', () => {
    expect(filterFieldUsers(all, { search: '', transportId: 't1' })).toEqual([juan, maria]);
  });

  it('combines name and transport', () => {
    expect(filterFieldUsers(all, { search: 'juan', transportId: 't2' })).toEqual([]);
  });

  it('returns everyone without filters', () => {
    expect(filterFieldUsers(all, { search: '  ', transportId: '' })).toEqual(all);
  });
});

describe('countFieldUsers (CONTADOR CHOFERES / DUEÑO / TOTAL)', () => {
  it('counts drivers, owners and the total', () => {
    expect(countFieldUsers(all)).toEqual({ choferes: 2, duenos: 1, total: 3 });
  });

  it('counts users without a role only in the total', () => {
    expect(countFieldUsers([user({ id: 'x' })])).toEqual({ choferes: 0, duenos: 0, total: 1 });
  });
});

describe('findSimilarFieldUsers (AVISO USUARIO YA CARGADO)', () => {
  it('finds the same name written with other case, accents or spacing', () => {
    expect(findSimilarFieldUsers('  juan   PEREZ ', all)).toEqual([juan]);
  });

  it('finds the same name in another order', () => {
    expect(findSimilarFieldUsers('Perez Juan', all)).toEqual([juan]);
  });

  it('finds a name that contains or is contained in an existing one', () => {
    expect(findSimilarFieldUsers('Juan Carlos Pérez', all)).toEqual([juan]);
    expect(findSimilarFieldUsers('Pedro', all)).toEqual([pedro]);
  });

  it('finds names with a small typo', () => {
    expect(findSimilarFieldUsers('Juan Peres', all)).toEqual([juan]);
    expect(findSimilarFieldUsers('Maria Gomes', all)).toEqual([maria]);
  });

  it('ignores different names and inputs too short to compare', () => {
    expect(findSimilarFieldUsers('Lucas Fernández', all)).toEqual([]);
    expect(findSimilarFieldUsers('Ju', all)).toEqual([]);
  });

  it('does not flag a short word that only appears inside another word', () => {
    expect(findSimilarFieldUsers('Ruizo', [user({ id: '9', name: 'Ana' })])).toEqual([]);
    expect(findSimilarFieldUsers('Ana', [user({ id: '9', name: 'Mariana Díaz' })])).toEqual([]);
  });
});

describe('createBlockedBySimilar', () => {
  it('blocks creating while a similar user exists and nobody confirmed it is another person', () => {
    expect(createBlockedBySimilar(1, false)).toBe(
      'Confirmá que no es la misma persona que el usuario parecido',
    );
  });

  it('allows creating once confirmed, or when there is no similar user', () => {
    expect(createBlockedBySimilar(2, true)).toBeNull();
    expect(createBlockedBySimilar(0, false)).toBeNull();
  });
});

describe('deleteFieldUser', () => {
  const inactive = user({ id: 'u-9', name: 'VARELA Matias', email: 'mv@lincesa.com.ar', active: false });

  it('asks for confirmation naming the user and deletes when confirmed', async () => {
    const confirm = vi.fn(() => true);
    const remove = vi.fn().mockResolvedValue(undefined);

    await expect(deleteFieldUser(inactive, confirm, remove)).resolves.toBe(true);
    expect(confirm).toHaveBeenCalledWith(
      '¿Eliminar definitivamente a VARELA Matias (mv@lincesa.com.ar)? Solo se puede si no tiene historial.',
    );
    expect(remove).toHaveBeenCalledWith('u-9');
  });

  it('does not call the API when the confirmation is cancelled', async () => {
    const remove = vi.fn();

    await expect(deleteFieldUser(inactive, () => false, remove)).resolves.toBe(false);
    expect(remove).not.toHaveBeenCalled();
  });

  it('propagates the backend refusal so the page can show it', async () => {
    const remove = vi.fn().mockRejectedValue(new Error('El usuario tiene historial'));

    await expect(deleteFieldUser(inactive, () => true, remove)).rejects.toThrow('El usuario tiene historial');
  });
});
