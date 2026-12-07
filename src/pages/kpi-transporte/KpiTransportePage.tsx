import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppSelector } from '@/store';
import { kpiTransporteApi, type KpiTransporteConfig } from '@/api/kpiTransporte';
import reportHtml from './reporte-combustible.html?raw';
import { buildReportDocument, canEditKpiTransporte, readBridgeMessage } from './reportBridge';
import { SharedConfigSaver, type SaverEvent } from './sharedConfigSaver';

/** Configuration edits arrive per keystroke; they are saved together after a pause. */
const SAVE_DELAY_MS = 800;

type Estado = { tipo: 'info' | 'guardando' | 'error'; texto: string; reintentable?: boolean };

function describir(c: KpiTransporteConfig): Estado {
  if (!c.updatedAt) return { tipo: 'info', texto: 'Configuración compartida: todavía nadie guardó cambios.' };
  const cuando = new Date(c.updatedAt).toLocaleString('es-AR');
  return { tipo: 'info', texto: `Configuración compartida: guardada por ${c.updatedByName ?? 'alguien'} el ${cuando}.` };
}

function estadoDe(event: SaverEvent): Estado {
  if (event.tipo === 'guardando') return { tipo: 'guardando', texto: 'Guardando la configuración compartida…' };
  if (event.tipo === 'guardado') return describir(event.result);
  return { tipo: 'error', texto: `No se guardó: ${event.mensaje}`, reintentable: event.reintentable };
}

/**
 * Reporte de combustible, km y velocidad (Trello #104). The report runs unchanged
 * inside the page; only its configuration is shared through the API.
 */
export function KpiTransportePage() {
  const user = useAppSelector((s) => s.auth.user);
  const puedeEditar = user ? canEditKpiTransporte(user) : false;
  const [cargada, setCargada] = useState<KpiTransporteConfig | null>(null);
  const [errorCarga, setErrorCarga] = useState('');
  const [estado, setEstado] = useState<Estado | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const saver = useMemo(
    () => new SharedConfigSaver(kpiTransporteApi.guardar, (e) => setEstado(estadoDe(e)), SAVE_DELAY_MS),
    [],
  );

  const cargar = useCallback(() => {
    saver.reset(0); // nothing queued before the reload may be saved over the fresh copy
    setCargada(null);
    setErrorCarga('');
    kpiTransporteApi.config()
      .then((c) => { saver.reset(c.revision); setCargada(c); setEstado(describir(c)); })
      .catch((e: Error) => setErrorCarga(e.message));
  }, [saver]);

  useEffect(cargar, [cargar]);
  useEffect(() => () => saver.dispose(), [saver]);

  useEffect(() => {
    const recibir = (event: MessageEvent) => {
      const config = readBridgeMessage(event, frame.current?.contentWindow ?? null);
      if (!config) return;
      if (!puedeEditar) {
        setEstado({ tipo: 'error', texto: 'Tenés acceso de lectura: los cambios de configuración no se guardan.' });
        return;
      }
      saver.queue(config);
    };
    window.addEventListener('message', recibir);
    return () => window.removeEventListener('message', recibir);
  }, [saver, puedeEditar]);

  const recargar = () => {
    if (estado?.reintentable && !window.confirm('Recargar descarta los cambios de configuración que no se guardaron. ¿Seguir?')) return;
    cargar();
  };

  const srcDoc = useMemo(() => (cargada ? buildReportDocument(reportHtml, cargada.config) : ''), [cargada]);

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">KPI Transporte</h1>
        {estado && (
          <div className={`flex items-center gap-2 text-sm ${estado.tipo === 'error' ? 'text-red-600' : 'text-gray-500'}`}>
            <span>{estado.texto}</span>
            {estado.tipo === 'error' && puedeEditar && (
              <>
                {estado.reintentable && (
                  <button type="button" className="rounded border px-2 py-0.5 text-gray-700 hover:bg-gray-50" onClick={() => void saver.retry()}>
                    Reintentar
                  </button>
                )}
                <button type="button" className="rounded border px-2 py-0.5 text-gray-700 hover:bg-gray-50" onClick={recargar}>
                  Recargar
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {errorCarga && <p className="text-sm text-red-600">No se pudo cargar la configuración: {errorCarga}</p>}
      {cargada && (
        <iframe
          ref={frame}
          title="Reporte de combustible, km y velocidad"
          srcDoc={srcDoc}
          className="min-h-0 flex-1 rounded border bg-white"
        />
      )}
    </div>
  );
}
