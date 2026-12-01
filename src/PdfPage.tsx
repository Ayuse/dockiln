import { useEffect, useRef, useState } from "react";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
export default function PdfPage({ url }: { url: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState(1),
    [total, setTotal] = useState(1),
    [error, setError] = useState("");
  useEffect(() => {
    setPage(1);
  }, [url]);
  useEffect(() => {
    let active = true;
    let close: (() => void) | undefined;
    (async () => {
      const pdfjs = await import("pdfjs-dist");
      if (!active) return;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      const task = pdfjs.getDocument({ url, useSystemFonts: true });
      close = () => {
        void task.destroy();
      };
      const doc = await task.promise;
      if (!active) return;
      setTotal(doc.numPages);
      const sheet = await doc.getPage(Math.min(doc.numPages, page));
      if (!active || !canvas.current) return;
      const element = canvas.current,
        viewport = sheet.getViewport({ scale: 1.25 });
      element.width = viewport.width;
      element.height = viewport.height;
      await sheet.render({ canvas: element, viewport }).promise;
      if (active) {
        element.dataset.rendered = "true";
        setError("");
      }
    })().catch((e) => {
      if (active) setError(String(e));
    });
    return () => {
      active = false;
      close?.();
    };
  }, [url, page]);
  return (
    <>
      <canvas ref={canvas} aria-label={"Typeset document, page " + page} />
      {error && <p role="alert">{error}</p>}
      {total > 1 && (
        <div className="row">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <small>
            {page} / {total}
          </small>
          <button disabled={page === total} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
    </>
  );
}
