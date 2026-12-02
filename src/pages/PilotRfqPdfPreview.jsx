import { useEffect, useRef, useState } from 'react';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import api from '../api/axiosClient.js';

function PdfPage({ pdf, number }) {
  const host = useRef(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let active = true;
    let rendering;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'RFQ PDF page ' + number);

    async function draw() {
      const page = await pdf.getPage(number);
      try {
        if (!active) return;
        const size = page.getViewport({ scale: 1 });
        const scale = Math.min(2, 1200 / size.width, Math.sqrt(2_400_000 / (size.width * size.height)));
        const viewport = page.getViewport({ scale });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        rendering = page.render({ canvas, viewport });
        await rendering.promise;
        if (active) {
          host.current.append(canvas);
          setStatus('ready');
        }
      } finally {
        page.cleanup();
      }
    }

    draw().catch(() => {
      if (active) setStatus('failed');
    });
    return () => {
      active = false;
      rendering?.cancel();
      canvas.remove();
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [pdf, number]);

  return <div className="pilot-rfq-pdf-page">
    {status === 'loading' && <p role="status">Rendering page {number}…</p>}
    {status === 'failed' && <p role="alert">Could not render page {number} of this PDF.</p>}
    <div ref={host} />
  </div>;
}

export default function PilotRfqPdfPreview({ path, filename, onClose }) {
  const [pdf, setPdf] = useState(null);
  const [number, setNumber] = useState(1);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let loadingTask;
    let failureMessage = 'Could not fetch the saved RFQ PDF.';

    async function load() {
      const { data } = await api.get(path, { responseType: 'arraybuffer', signal: controller.signal });
      failureMessage = 'Could not read the saved RFQ PDF.';
      const pdfjs = await import('pdfjs-dist');
      if (controller.signal.aborted) return;
      pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      loadingTask = pdfjs.getDocument({ data: new Uint8Array(data), useSystemFonts: true });
      const document = await loadingTask.promise;
      if (!controller.signal.aborted) setPdf(document);
    }

    load().catch(() => {
      if (!controller.signal.aborted) setError(failureMessage);
    });
    return () => {
      controller.abort();
      loadingTask?.destroy().catch(() => {});
    };
  }, [path]);

  return <section className="pilot-rfq-pdf-preview" aria-label="Saved RFQ PDF preview">
    <header className="pilot-rfq-pdf-toolbar">
      <div><h3>RFQ PDF preview</h3><small>{filename}</small></div>
      <button type="button" autoFocus onClick={onClose}>Close</button>
    </header>
    {error && <p role="alert">{error}</p>}
    {!pdf && !error && <p role="status">Loading saved RFQ PDF…</p>}
    {pdf && <>
      <nav className="pilot-rfq-pdf-toolbar" aria-label="PDF pages">
        <button type="button" disabled={number === 1} onClick={() => setNumber(value => value - 1)}>Previous page</button>
        <span aria-live="polite">Page {number} of {pdf.numPages}</span>
        <button type="button" disabled={number === pdf.numPages} onClick={() => setNumber(value => value + 1)}>Next page</button>
      </nav>
      <PdfPage key={number} pdf={pdf} number={number} />
    </>}
  </section>;
}
