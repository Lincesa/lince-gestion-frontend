import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { getDocumentViewUrl } from '@/api/ocr';
import { FilePreviewModal } from './FilePreviewModal';

/**
 * Read-only photo of a web remito for the conciliation tables. It only fetches
 * the signed view URL and shows it in the shared viewer without a documentId,
 * so the viewer offers zoom and rotation but never saves anything.
 */
export function RemitoImageModal({ documentId, onClose }: { documentId: string; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    getDocumentViewUrl(documentId)
      .then(({ viewUrl }) => {
        if (cancelled) return;
        if (viewUrl) setUrl(viewUrl);
        else {
          toast.error('El remito no tiene imagen disponible');
          onClose();
        }
      })
      .catch(() => {
        if (cancelled) return;
        toast.error('No se pudo abrir la imagen del remito');
        onClose();
      });
    return () => { cancelled = true; };
  }, [documentId, onClose]);

  if (!url) return null;
  return <FilePreviewModal url={url} isPdf={/\.pdf(\?|$)/i.test(url)} onClose={onClose} />;
}
