import type { PageMemo } from "./types.ts";

/**
 * 자필 답안 업로드 보조 로직.
 * 파일 본문은 저장하지 않고 업로드한 화면 세션에서만 미리보기로 쓰므로,
 * 여기서는 형식·용량 검증, 페이지 좌표 계산, PDF 텍스트 레이어 추출만 다룬다.
 */

/** 한 번에 올릴 수 있는 파일 합계 상한 (미리보기·추출 부담 기준) */
export const MAX_ANSWER_FILE_BYTES = 30 * 1024 * 1024; // 30MB
/** 이미지로 올릴 때의 최대 장수 (장당 1쪽) */
export const MAX_ANSWER_IMAGES = 20;

export type AnswerFileKind = "pdf" | "image";

export interface AnswerFileInfo {
  name: string;
  type: string;
  size: number;
}

export type AnswerFilesCheck =
  | { ok: true; kind: AnswerFileKind; totalBytes: number }
  | { ok: false; error: string };

const IMAGE_EXTS = ["png", "jpg", "jpeg", "webp", "gif", "bmp", "heic", "heif"];

/** MIME이 비어 있는 경우 확장자로 보완해 파일 종류를 판정한다. */
export function answerFileKind(name: string, mimeType: string): AnswerFileKind | null {
  const mime = mimeType.toLowerCase();
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("image/")) return "image";
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf") return "pdf";
  if (IMAGE_EXTS.includes(ext)) return "image";
  return null;
}

/**
 * 업로드 파일 묶음을 검증한다.
 * PDF는 1개만, 이미지는 여러 장(장당 1쪽)까지 허용하고 섞어 올릴 수 없다.
 */
export function validateAnswerFiles(files: AnswerFileInfo[]): AnswerFilesCheck {
  if (files.length === 0) return { ok: false, error: "파일을 선택하세요." };
  const kinds: AnswerFileKind[] = [];
  for (const f of files) {
    const kind = answerFileKind(f.name, f.type);
    if (!kind) {
      return { ok: false, error: `지원하지 않는 파일 형식입니다: ${f.name} (PDF 또는 이미지만 가능)` };
    }
    if (f.size <= 0) return { ok: false, error: `빈 파일입니다: ${f.name}` };
    kinds.push(kind);
  }
  const kind = kinds[0];
  if (kinds.some((k) => k !== kind)) {
    return { ok: false, error: "PDF와 이미지를 섞어 올릴 수 없습니다. 한 가지로 올려 주세요." };
  }
  if (kind === "pdf" && files.length > 1) {
    return { ok: false, error: "PDF는 1개만 올릴 수 있습니다. 여러 쪽은 한 PDF로 합쳐 주세요." };
  }
  if (kind === "image" && files.length > MAX_ANSWER_IMAGES) {
    return { ok: false, error: `이미지는 최대 ${MAX_ANSWER_IMAGES}장까지 올릴 수 있습니다.` };
  }
  const totalBytes = files.reduce((s, f) => s + f.size, 0);
  if (totalBytes > MAX_ANSWER_FILE_BYTES) {
    return {
      ok: false,
      error: `파일 합계 ${formatBytes(totalBytes)}로 상한 ${formatBytes(MAX_ANSWER_FILE_BYTES)}를 넘습니다. 스캔 해상도를 낮추거나 나눠 올려 주세요.`,
    };
  }
  return { ok: true, kind, totalBytes };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "-";
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

/** 좌표를 0-100(%) 범위로 자른다. */
export function clampPercent(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(100, Math.max(0, Math.round(v * 10) / 10));
}

/** 클릭 지점을 페이지 영역 기준 % 좌표로 바꾼다. */
export function pointToPercent(
  rect: { left: number; top: number; width: number; height: number },
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const x = rect.width > 0 ? ((clientX - rect.left) / rect.width) * 100 : 0;
  const y = rect.height > 0 ? ((clientY - rect.top) / rect.height) * 100 : 0;
  return { x: clampPercent(x), y: clampPercent(y) };
}

/** 첨삭 메모를 쪽 → 위에서 아래 → 왼쪽에서 오른쪽 순으로 정렬한다. */
export function sortPageMemos(memos: PageMemo[]): PageMemo[] {
  return [...memos].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
}

export function memosOnPage(memos: PageMemo[], page: number): PageMemo[] {
  return sortPageMemos(memos.filter((m) => m.page === page));
}

/* ------------------------------------------------------------------ */
/* PDF 텍스트 레이어 추출 (pdf.js 없이 가능한 범위)                     */
/* ------------------------------------------------------------------ */

export interface PdfTextResult {
  text: string;
  /** 채점에 쓸 만한 텍스트 레이어를 찾았는지 */
  found: boolean;
  /** 쪽수 추정. 세지 못하면 0 */
  pageCount: number;
}

/** 바이트를 1바이트=1문자(latin1)로 옮겨 문자열 인덱스=바이트 오프셋을 유지한다. */
function bytesToLatin1(bytes: Uint8Array): string {
  let out = "";
  const CHUNK = 8192;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return out;
}

function latin1ToBytes(s: string): Uint8Array {
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i) & 0xff;
  return bytes;
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array | null> {
  for (const format of ["deflate", "deflate-raw"] as const) {
    try {
      const stream = new Blob([bytes as BlobPart])
        .stream()
        .pipeThrough(new DecompressionStream(format));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch {
      /* 다음 형식으로 재시도 */
    }
  }
  return null;
}

function decodeUtf16Be(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
  }
  return out;
}

function hangulCount(s: string): number {
  return (s.match(/[가-힣]/g) ?? []).length;
}

/** 인코딩을 모르는 바이트열을 한글 포함 여부 기준으로 골라 디코딩한다. */
function decodeUnknownBytes(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return decodeUtf16Be(bytes.subarray(2));
  }
  const latin1 = bytesToLatin1(bytes);
  if (!/[\x80-\xff]/.test(latin1)) return latin1;
  // 고위 바이트가 대부분 0이면 UTF-16BE로 본다.
  if (bytes.length >= 4 && bytes.length % 2 === 0) {
    let zeroHigh = 0;
    for (let i = 0; i < bytes.length; i += 2) if (bytes[i] === 0) zeroHigh++;
    if (zeroHigh >= bytes.length / 4) return decodeUtf16Be(bytes);
  }
  try {
    const eucKr = new TextDecoder("euc-kr").decode(bytes);
    if (hangulCount(eucKr) > 0) return eucKr;
  } catch {
    /* 디코더 미지원 시 latin1 유지 */
  }
  return latin1;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/\s+/g, "");
  const padded = clean.length % 2 ? `${clean}0` : clean;
  const bytes = new Uint8Array(padded.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(padded.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return bytes;
}

/** PDF 리터럴 문자열 `(...)` 안쪽을 이스케이프 해제해 바이트로 돌린다. */
function literalToBytes(inner: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch !== "\\") {
      out.push(ch.charCodeAt(0) & 0xff);
      continue;
    }
    const next = inner[i + 1] ?? "";
    const simple: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12, "(": 40, ")": 41, "\\": 92 };
    if (next in simple) {
      out.push(simple[next]);
      i++;
    } else if (/[0-7]/.test(next)) {
      let oct = next;
      while (oct.length < 3 && /[0-7]/.test(inner[i + 1 + oct.length] ?? "")) {
        oct += inner[i + 1 + oct.length];
      }
      out.push(parseInt(oct, 8) & 0xff);
      i += oct.length;
    } else if (next === "\n" || next === "\r") {
      // 줄 이어쓰기: 개행 자체는 버린다.
      i++;
      if (next === "\r" && inner[i + 1] === "\n") i++;
    } else if (next) {
      out.push(next.charCodeAt(0) & 0xff);
      i++;
    }
  }
  return new Uint8Array(out);
}

/** ToUnicode CMap(bfchar/bfrange)에서 코드→문자 매핑을 모은다. */
function parseToUnicode(streamText: string, map: Map<number, string>): void {
  const bfchar = /beginbfchar([\s\S]*?)endbfchar/g;
  for (const block of streamText.matchAll(bfchar)) {
    for (const pair of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      map.set(parseInt(pair[1], 16), decodeUtf16Be(hexToBytes(pair[2])));
    }
  }
  const bfrange = /beginbfrange([\s\S]*?)endbfrange/g;
  for (const block of streamText.matchAll(bfrange)) {
    for (const line of block[1].matchAll(
      /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(<([0-9A-Fa-f]+)>|\[([^\]]*)\])/g,
    )) {
      const from = parseInt(line[1], 16);
      const to = parseInt(line[2], 16);
      if (!Number.isFinite(from) || !Number.isFinite(to) || to - from > 65535) continue;
      if (line[4]) {
        const base = hexToBytes(line[4]);
        for (let code = from; code <= to; code++) {
          const bytes = new Uint8Array(base);
          let carry = code - from;
          for (let i = bytes.length - 1; i >= 0 && carry > 0; i--) {
            const sum = bytes[i] + (carry & 0xff);
            bytes[i] = sum & 0xff;
            carry = (carry >> 8) + (sum >> 8);
          }
          map.set(code, decodeUtf16Be(bytes));
        }
      } else if (line[5]) {
        const dsts = [...line[5].matchAll(/<([0-9A-Fa-f]+)>/g)];
        dsts.forEach((dst, i) => {
          if (from + i <= to) map.set(from + i, decodeUtf16Be(hexToBytes(dst[1])));
        });
      }
    }
  }
}

function decodeHexString(hex: string, toUnicode: Map<number, string>): string {
  const bytes = hexToBytes(hex);
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return decodeUtf16Be(bytes.subarray(2));
  }
  // CID 폰트: 2바이트 코드 + ToUnicode 매핑이 있으면 그걸 쓴다.
  if (toUnicode.size > 0 && bytes.length >= 2 && bytes.length % 2 === 0) {
    let out = "";
    let mapped = 0;
    for (let i = 0; i < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      const ch = toUnicode.get(code);
      if (ch !== undefined) {
        out += ch;
        mapped++;
      } else if (code > 0 && code < 128) {
        out += String.fromCharCode(code);
      }
    }
    if (mapped > 0) return out;
  }
  return decodeUnknownBytes(bytes);
}

const LITERAL = String.raw`\((?:\\.|[^\\()])*\)`;
const HEX = String.raw`<[0-9A-Fa-f\s]*>`;
const SHOW_OP = new RegExp(
  String.raw`(${LITERAL}|${HEX})\s*(?:Tj|'|")` +
    String.raw`|\[((?:${LITERAL}|${HEX}|[^\]])*)\]\s*TJ` +
    String.raw`|\b(Td|TD)\b|(T\*)`,
  "g",
);

function decodeShowToken(token: string, toUnicode: Map<number, string>): string {
  if (token.startsWith("(")) {
    return decodeUnknownBytes(literalToBytes(token.slice(1, -1)));
  }
  return decodeHexString(token.slice(1, -1), toUnicode);
}

/** 콘텐츠 스트림 하나에서 텍스트 표시 연산자(Tj/TJ 등)의 문자열을 순서대로 뽑는다. */
function textFromContentStream(streamText: string, toUnicode: Map<number, string>): string {
  let out = "";
  for (const m of streamText.matchAll(SHOW_OP)) {
    if (m[3] || m[4]) {
      if (out && !out.endsWith("\n")) out += "\n";
      continue;
    }
    if (m[1]) {
      out += decodeShowToken(m[1], toUnicode);
      continue;
    }
    if (m[2] !== undefined) {
      // TJ 배열: 문자열 조각과 자간 조정 숫자가 섞여 있다. 큰 음수 조정은 띄어쓰기로 본다.
      const parts = m[2].matchAll(new RegExp(`${LITERAL}|${HEX}|-?\\d+(?:\\.\\d+)?`, "g"));
      for (const part of parts) {
        const token = part[0];
        if (token.startsWith("(") || token.startsWith("<")) {
          out += decodeShowToken(token, toUnicode);
        } else if (Number(token) < -250 && out && !/\s$/.test(out)) {
          out += " ";
        }
      }
    }
  }
  return out;
}

/**
 * PDF 텍스트 레이어 추출을 시도한다.
 * 스캔 이미지 PDF처럼 텍스트 레이어가 없으면 found=false로 돌려
 * 수동 입력으로 이어지게 한다. 암호화·객체 스트림 압축 PDF는 못 읽을 수 있다.
 */
export async function extractPdfText(bytes: Uint8Array): Promise<PdfTextResult> {
  const raw = bytesToLatin1(bytes);
  const pageCount = (raw.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;

  const streams: string[] = [];
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  for (const m of raw.matchAll(streamRe)) {
    const dict = raw.slice(Math.max(0, m.index - 1024), m.index);
    let data = latin1ToBytes(m[1]);
    if (/\/FlateDecode/.test(dict)) {
      const inflated = await inflate(data);
      if (!inflated) continue;
      data = inflated;
    }
    streams.push(bytesToLatin1(data));
  }

  const toUnicode = new Map<number, string>();
  for (const s of streams) {
    if (s.includes("beginbfchar") || s.includes("beginbfrange")) {
      parseToUnicode(s, toUnicode);
    }
  }

  const pages: string[] = [];
  for (const s of streams) {
    if (!/\b(Tj|TJ)\b/.test(s)) continue;
    const text = textFromContentStream(s, toUnicode).trim();
    if (text) pages.push(text);
  }
  const text = pages
    .join("\n\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const meaningful = text.replace(/\s/g, "").length;
  return { text, found: meaningful >= 20, pageCount };
}
