import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppSelector } from '@/store';
import { kpiTransporteApi, type KpiTransporteConfig } from '@/api/kpiTransporte';
import reportHtml from './reporte-combustible.html?raw';
import { buildReportDocument, canEditKpiTransporte, readBridgeMessage, type ReportConfig } from './reportBridge';

/** Configuration edits arrive per keystroke; they are saved together after a pause. */
const SAVE_DELAY_MS = 800;

type Estado = { tipo: 'info' | 'guardando' | 'error'; texto: string };

function describir(c: KpiTransporteConfig): Estado {
  if (!c.updatedAt) return { tipo: 'info', texto: 'Configuración compartida: todavía nadie guardó cambios.' };
  const cuando = new Date(c.updatedAt).toLocaleString('es-AR');
  return { tipo: 'info', texto: `Configuración compartida: guardada por ${c.updatedByName ?? 'alguien'} el ${cuando}.` };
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
  const revision = useRef(0);
  const pendiente = useRef<ReportConfig | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const guardando = useRef(false);

  const cargar = useCallback(() => {
    setCargada(null);
    setErrorCarga('');
    kpiTransporteApi.config()
      .then((c) => { revision.current = c.revision; setCargada(c); setEstado(describir(c)); })
      .catch((e: Error) => setErrorCarga(e.message));
  }, []);

  useEffect(cargar, [cargar]);

  const guardar = useCallback(async () => {
    if (guardando.current || !pendiente.current) return;
    const config = pendiente.current;
    pendiente.current = null;
    guardando.current = true;
    setEstado({ tipo: 'guardando', texto: 'Guardando la configuración compartida…' });
    try {
      const guardada = await kpiTransporteApi.guardar(config, revision.current);
      revision.current = guardada.revision;
      setEstado(describir(guardada));
    } catch (e) {
      setEstado({ tipo: 'error', texto: (e as Error).message });
    } finally {
      guardando.current = false;
      if (pendiente.current) timer.current = setTimeout(() => void guardar(), SAVE_DELAY_MS);
    }
  }, []);

  useEffect(() => {
    const recibir = (event: MessageEvent) => {
      const config = readBridgeMessage(event, frame.current?.contentWindow ?? null);
      if (!config) return;
      if (!puedeEditar) {
        setEstado({ tipo: 'error', texto: 'Tenés acceso de lectura: los cambios de configuración no se guardan.' });
        return;
      }
      pendiente.current = config;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void guardar(), SAVE_DELAY_MS);
    };
    window.addEventListener('message', recibir);
    return () => {
      window.removeEventListener('message', recibir);
      clearTimeout(timer.current);
      void guardar(); // do not lose an edit made right before leaving the page
    };
  }, [guardar, puedeEditar]);

  const srcDoc = useMemo(() => (cargada ? buildReportDocument(reportHtml, cargada.config) : ''), [cargada]);

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">KPI Transporte</h1>
        {estado && (
          <div className={`flex items-center gap-2 text-sm ${estado.tipo === 'error' ? 'text-red-600' : 'text-gray-500'}`}>
            <span>{estado.texto}</span>
            {estado.tipo === 'error' && puedeEditar && (
              <button type="button" className="rounded border px-2 py-0.5 text-gray-700 hover:bg-gray-50" onClick={cargar}>
                Recargar
              </button>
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
