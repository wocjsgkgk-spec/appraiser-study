// mozilla/pdf.js (pdfjs-dist 6.5.438, Apache-2.0) — 출처 docs/NOTICE.md
// 브라우저에서만 동적 로딩한다. 워커는 번들 자산으로 연결한다.

export interface PdfDocResult {
  text: string;
  found: boolean;
  pageCount: number;
}

type PdfJs = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfJs> | null = null;

export async function loadPdfJs(): Promise<PdfJs> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

/** pdf.js로 텍스트 레이어를 쪽 순서대로 추출한다. */
export async function extractPdfTextWithPdfJs(bytes: Uint8Array): Promise<PdfDocResult> {
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data: bytes.slice() });
  const doc = await task.promise;
  try {
    const pages: string[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      let text = "";
      for (const item of content.items) {
        if ("str" in item) {
          text += item.str;
          text += item.hasEOL ? "\n" : " ";
        }
      }
      if (text.trim()) pages.push(text.trim());
    }
    const text = pages.join("\n\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    return { text, found: text.replace(/\s/g, "").length >= 20, pageCount: doc.numPages };
  } finally {
    await task.destroy();
  }
}
