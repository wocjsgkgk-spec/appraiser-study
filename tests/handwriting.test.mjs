import assert from "node:assert/strict";
import test from "node:test";
import zlib from "node:zlib";
import {
  extractPdfText,
  formatBytes,
  MAX_ANSWER_FILE_BYTES,
  memosOnPage,
  pointToPercent,
  sortPageMemos,
  validateAnswerFiles,
} from "../src/lib/handwriting.ts";
import { seedState } from "../src/lib/seed.ts";
import { exportState, parseImportedState } from "../src/lib/store.ts";

test("자필 파일 검증: PDF 1개/이미지 여러 장만 허용", () => {
  assert.deepEqual(
    validateAnswerFiles([{ name: "답안.pdf", type: "application/pdf", size: 1000 }]),
    { ok: true, kind: "pdf", totalBytes: 1000 },
  );
  // MIME이 비면 확장자로 판정
  assert.equal(validateAnswerFiles([{ name: "답안.PDF", type: "", size: 10 }]).ok, true);
  assert.equal(
    validateAnswerFiles([
      { name: "1.jpg", type: "image/jpeg", size: 10 },
      { name: "2.png", type: "image/png", size: 20 },
    ]).kind,
    "image",
  );
  assert.equal(validateAnswerFiles([]).ok, false);
  assert.match(
    validateAnswerFiles([{ name: "a.exe", type: "", size: 10 }]).error,
    /지원하지 않는/,
  );
  assert.match(
    validateAnswerFiles([
      { name: "a.pdf", type: "application/pdf", size: 10 },
      { name: "b.pdf", type: "application/pdf", size: 10 },
    ]).error,
    /PDF는 1개만/,
  );
  assert.match(
    validateAnswerFiles([
      { name: "a.pdf", type: "application/pdf", size: 10 },
      { name: "b.jpg", type: "image/jpeg", size: 10 },
    ]).error,
    /섞어 올릴 수 없습니다/,
  );
  assert.match(
    validateAnswerFiles([
      { name: "big.pdf", type: "application/pdf", size: MAX_ANSWER_FILE_BYTES + 1 },
    ]).error,
    /상한/,
  );
  assert.equal(
    validateAnswerFiles(
      Array.from({ length: 21 }, (_, i) => ({
        name: `${i}.jpg`,
        type: "image/jpeg",
        size: 10,
      })),
    ).ok,
    false,
  );
});

test("용량 표기와 클릭 좌표 % 변환", () => {
  assert.equal(formatBytes(512), "512B");
  assert.equal(formatBytes(1536), "1.5KB");
  assert.equal(formatBytes(30 * 1024 * 1024), "30.0MB");
  const rect = { left: 100, top: 50, width: 400, height: 200 };
  assert.deepEqual(pointToPercent(rect, 300, 150), { x: 50, y: 50 });
  // 영역 밖 클릭은 0-100으로 잘린다.
  assert.deepEqual(pointToPercent(rect, 0, 9999), { x: 0, y: 100 });
});

test("첨삭 메모 정렬과 쪽별 필터", () => {
  const memos = [
    { id: "c", page: 2, x: 10, y: 10, kind: "good", text: "c", createdAt: "" },
    { id: "a", page: 1, x: 80, y: 90, kind: "missing", text: "a", createdAt: "" },
    { id: "b", page: 1, x: 10, y: 20, kind: "suggestion", text: "b", createdAt: "" },
  ];
  assert.deepEqual(sortPageMemos(memos).map((m) => m.id), ["b", "a", "c"]);
  assert.deepEqual(memosOnPage(memos, 1).map((m) => m.id), ["b", "a"]);
});

/** 테스트용 최소 PDF를 만든다. streams: {dict, body(Buffer)} 목록 */
function makePdf(streams, pageCount = 1) {
  const parts = [
    Buffer.from(
      `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n` +
        `2 0 obj<</Type/Pages/Count ${pageCount}>>endobj\n` +
        Array.from({ length: pageCount }, (_, i) => `${10 + i} 0 obj<</Type/Page>>endobj\n`).join(""),
      "latin1",
    ),
  ];
  streams.forEach(({ dict, body }, i) => {
    parts.push(
      Buffer.from(`${20 + i} 0 obj<<${dict}/Length ${body.length}>>\nstream\n`, "latin1"),
      body,
      Buffer.from("\nendstream\nendobj\n", "latin1"),
    );
  });
  parts.push(Buffer.from("%%EOF", "latin1"));
  return new Uint8Array(Buffer.concat(parts));
}

test("PDF 텍스트 추출: 비압축 리터럴·TJ 배열·줄바꿈", async () => {
  const content =
    "BT (First paragraph of the answer) Tj T* [(Second) -300 (paragraph here)] TJ ET";
  const pdf = makePdf([{ dict: "", body: Buffer.from(content, "latin1") }], 2);
  const result = await extractPdfText(pdf);
  assert.equal(result.found, true);
  assert.equal(result.pageCount, 2);
  assert.match(result.text, /First paragraph of the answer\nSecond paragraph here/);
});

test("PDF 텍스트 추출: FlateDecode 압축 + UTF-16BE 한글", async () => {
  const hangulHex = Buffer.from("감정평가 답안 본문입니다 쟁점을 검토하고 결론을 쓴다", "utf16le")
    .swap16()
    .toString("hex")
    .toUpperCase();
  const content = `BT <FEFF${hangulHex}> Tj ET`;
  const pdf = makePdf([
    { dict: "/Filter/FlateDecode", body: zlib.deflateSync(Buffer.from(content, "latin1")) },
  ]);
  const result = await extractPdfText(pdf);
  assert.equal(result.found, true);
  assert.match(result.text, /감정평가 답안 본문입니다/);
});

test("PDF 텍스트 추출: ToUnicode CMap으로 CID 코드 매핑", async () => {
  const cmap =
    "/CIDInit /ProcSet findresource begin\nbegincmap\n" +
    "2 beginbfchar\n<0001> <AC10>\n<0002> <C815>\nendbfchar\n" +
    "1 beginbfrange\n<0003> <0004> <AC00>\nendbfrange\nendcmap";
  // 코드 0001 0002 0003 0004 를 반복해 의미 있는 길이를 만든다.
  const codes = "0001000200030004".repeat(6);
  const pdf = makePdf([
    { dict: "", body: Buffer.from(cmap, "latin1") },
    { dict: "", body: Buffer.from(`BT <${codes}> Tj ET`, "latin1") },
  ]);
  const result = await extractPdfText(pdf);
  assert.equal(result.found, true);
  assert.match(result.text, /감정가각/);
});

test("스캔본처럼 텍스트 레이어가 없으면 found=false (수동 입력 유도)", async () => {
  const pdf = makePdf([
    { dict: "/Subtype/Image/Width 100/Height 100", body: Buffer.alloc(64, 7) },
  ]);
  const result = await extractPdfText(pdf);
  assert.equal(result.found, false);
  assert.equal(result.text, "");
});

test("자필 기록 저장 정규화: 좌표 클램프·본문 필드 제거·구버전 호환", () => {
  const s = seedState("2026-12-17");
  const raw = JSON.parse(exportState(s));
  raw.answers = [
    {
      id: "hw1",
      essayId: s.essays[0].id,
      text: "자필 답안 텍스트",
      createdAt: "2026-12-17T10:00:00.000Z",
      inputMode: "handwritten",
      dataUrl: "data:application/pdf;base64,SECRET_BODY",
      file: {
        name: "답안.pdf",
        mimeType: "application/pdf",
        sizeBytes: 12345,
        kind: "pdf",
        pageCount: 3,
        uploadedAt: "2026-12-17T10:00:00.000Z",
        textSource: "pdf-text",
        base64: "SECRET_BODY",
      },
      pageMemos: [
        { id: "m1", page: 2, x: 150, y: -5, kind: "missing", text: "쟁점 누락", createdAt: "" },
        { id: "m2", page: 0, x: 10, y: 10, kind: "이상한종류", text: "메모", createdAt: "" },
        { id: "m3", page: 1, x: 10, y: 10, kind: "good", text: "  ", createdAt: "" },
      ],
    },
    // 구버전 기록: 확장 필드가 아예 없다.
    { id: "old1", essayId: s.essays[0].id, text: "옛 답안", createdAt: "" },
  ];
  const parsed = parseImportedState(JSON.stringify(raw));
  const hw = parsed.answers.find((a) => a.id === "hw1");
  assert.equal(hw.inputMode, "handwritten");
  assert.equal(hw.file.name, "답안.pdf");
  assert.equal(hw.file.pageCount, 3);
  assert.equal("base64" in hw.file, false);
  assert.equal("dataUrl" in hw, false);
  assert.equal(hw.pageMemos.length, 2); // 빈 메모 제거
  assert.deepEqual(
    hw.pageMemos.map((m) => [m.page, m.x, m.y, m.kind]),
    [
      [2, 100, 0, "missing"],
      [1, 10, 10, "suggestion"],
    ],
  );
  const old = parsed.answers.find((a) => a.id === "old1");
  assert.equal(old.inputMode, undefined);
  assert.equal(old.file, undefined);
  assert.equal(old.pageMemos, undefined);

  // 내보내기(JSON 백업)에도 파일 본문이 절대 포함되지 않는다.
  const exported = exportState(parsed);
  assert.equal(exported.includes("SECRET_BODY"), false);
  assert.match(exported, /답안\.pdf/);
  assert.match(exported, /쟁점 누락/);
});
