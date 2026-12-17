"use client";
// mozilla/pdf.js (pdfjs-dist 6.5.438, Apache-2.0) — 출처 docs/NOTICE.md
import { useEffect, useRef, useState } from "react";
import { loadPdfJs } from "@/lib/pdfDoc";

/** 자필 PDF 한 쪽을 캔버스로 렌더링한다. 실패하면 안내를 보여준다. */
export default function PdfCanvas({ url, page }: { url: string; page: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    (async () => {
      try {
        const pdfjs = await loadPdfJs();
        const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
        const doc = await pdfjs.getDocument({ data: bytes }).promise;
        const pdfPage = await doc.getPage(Math.min(Math.max(1, page), doc.numPages));
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const base = pdfPage.getViewport({ scale: 1 });
        const width = canvas.parentElement?.clientWidth || 800;
        const scale = Math.min(2.5, Math.max(0.5, (width / base.width) * (window.devicePixelRatio || 1)));
        const viewport = pdfPage.getViewport({ scale });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const renderTask = pdfPage.render({ canvas, canvasContext: ctx, viewport });
        task = renderTask;
        await renderTask.promise;
        if (!cancelled) setError("");
      } catch {
        if (!cancelled) setError("PDF 쪽을 렌더링하지 못했습니다. 파일을 다시 올려 보세요.");
      }
    })();
    return () => { cancelled = true; task?.cancel(); };
  }, [url, page]);

  return (
    <>
      <canvas ref={canvasRef} className="hw-pdf-canvas" role="img" aria-label={`자필 답안 PDF ${page}쪽`} />
      {error && <p className="muted">{error}</p>}
    </>
  );
}
