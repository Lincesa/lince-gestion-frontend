import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { closeMonth, exportMonthClose, getMonthClose, reopenMonth, setMonthClosePending, setMonthCloseReceived } from '@/api/controlAdministrativo';
import type { MaserCompany, MonthClose } from '@/types/controlAdministrativo.types';
import { downloadControlWorkbook } from '../controlAdministrativoDownload';
import { MonthCloseResults, type MonthCloseActions } from './MonthCloseResults';

async function loadMonthClose(month: string, company?: MaserCompany): Promise<MonthClose> {
  const selected = getMonthClose(month, company);
  if (!company) return selected;

  // The filter scopes rows and KPIs, but close/reopen affect the entire month.
  const [result, wholeMonth] = await Promise.all([selected, getMonthClose(month)]);
  return { ...result, closed: wholeMonth.closed, blocking: wholeMonth.blocking };
}

function errorMessage(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

export function MonthClosePanel({ month, company, canManage }: { month: string; company?: MaserCompany; canManage: boolean }) {
  const [result, setResult] = useState<MonthClose>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let current = true;
    loadMonthClose(month, company).then((response) => {
      if (current) setResult(response);
    }).catch((cause: unknown) => {
      if (current) setError(errorMessage(cause, 'No se pudo cargar el cierre de mes.'));
    });
    return () => { current = false; };
  }, [month, company, revision]);

  async function write(action: () => Promise<unknown>) {
    if (!canManage || saving) return;
    setSaving(true);
    try {
      await action();
    } catch (cause) {
      toast.error(errorMessage(cause, 'No se pudo guardar el cambio.'));
      setSaving(false);
      return;
    }
    try {
      setResult(await loadMonthClose(month, company));
    } catch (cause) {
      setResult(undefined);
      setError(errorMessage(cause, 'Se guardó el cambio, pero no se pudo actualizar el cierre de mes.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleExport() {
    setExporting(true);
    try {
      downloadControlWorkbook(await exportMonthClose(month, company));
    } catch (cause) {
      toast.error(errorMessage(cause, 'No se pudo exportar el cierre de mes.'));
    } finally {
      setExporting(false);
    }
  }

  const actions: MonthCloseActions = {
    onReceived: (keys, received) => void write(() => setMonthCloseReceived(month, keys, received)),
    onPending: (key, reason, note) => void write(() => setMonthClosePending(month, key, reason, note)),
    onClose: () => void write(() => closeMonth(month)),
    onReopen: () => void write(() => reopenMonth(month)),
  };

  if (error) return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <p role="alert" className="text-destructive">{error}</p>
      <button type="button" className="rounded-md border border-input px-3 py-2" onClick={() => {
        setError('');
        setRevision((value) => value + 1);
      }}>Reintentar</button>
    </div>
  );
  if (!result) return <p role="status" className="text-sm text-muted-foreground">Cargando cierre de mes…</p>;
  return <MonthCloseResults result={result} writeActions={canManage ? actions : undefined}
    saving={saving} exporting={exporting} onExport={handleExport} />;
}
