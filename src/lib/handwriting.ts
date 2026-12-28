import type { AnnotationKind, PageMemo, PageStroke, StrokePoint } from "./types.ts";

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

/**
 * 쪽 입력 클램프 (배치 65).
 * 쪽수를 아는 파일이면 그 쪽수를 넘지 않게 막는다. 예전에는 알려진
 * 쪽수를 넘어 999쪽까지 입력돼 메모·획이 없는 쪽에 오귀속될 수 있었다.
 * 쪽수를 모르면(PDF 추출 전) 999까지만 허용한다.
 */
export function clampPageInput(value: number, knownPages: number): number {
  const max = knownPages > 0 ? Math.min(999, Math.floor(knownPages)) : 999;
  if (!Number.isFinite(value)) return 1;
  return Math.min(max, Math.max(1, Math.floor(value)));
}

const MEMO_KINDS: AnnotationKind[] = [
  "good",
  "missing",
  "law-error",
  "structure",
  "suggestion",
];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function strField(v: unknown): string {
  return typeof v === "string" ? v : "";
}
function numField(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

/**
 * 페이지 첨삭 메모 목록을 정규화한다. 깨진 항목은 버리고 좌표는 0-100으로 자른다.
 * (store 정규화와 자필 초안 복원이 함께 쓴다. 배치 65에서 이 파일로 옮겼다)
 */
export function normalizePageMemos(v: unknown): PageMemo[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const seen = new Set<string>();
  const memos: PageMemo[] = [];
  for (const raw of v) {
    if (!isRecord(raw)) continue;
    const id = strField(raw.id);
    if (!id || seen.has(id)) continue;
    const text = strField(raw.text).slice(0, 1000);
    if (!text.trim()) continue;
    seen.add(id);
    memos.push({
      id,
      page: Math.min(999, Math.max(1, Math.floor(numField(raw.page, 1)))),
      x: clampPercent(numField(raw.x)),
      y: clampPercent(numField(raw.y)),
      kind: MEMO_KINDS.includes(raw.kind as AnnotationKind)
        ? (raw.kind as AnnotationKind)
        : "suggestion",
      text,
      createdAt: strField(raw.createdAt),
    });
    if (memos.length >= 500) break;
  }
  return memos.length > 0 ? memos : undefined;
}

/* ------------------------------------------------------------------ */
/* 펜 첨삭 획 (배치 65, perfect-freehand 렌더링)                        */
/* ------------------------------------------------------------------ */

/** 답안(기록)당 펜 획 상한 */
export const MAX_PAGE_STROKES = 200;
/** 답안(기록)당 획 점 총합 상한. 백업·저장 크기 방어 */
export const MAX_STROKE_POINTS_TOTAL = 15_000;
/** 입력 점 솎아내기 최소 거리(% 좌표 기준). 이보다 가까우면 버린다 */
export const MIN_STROKE_POINT_DISTANCE = 0.2;
/** 기본 펜 색 1종 */
export const DEFAULT_STROKE_COLOR = "#d92d20";
/** 굵기 2단: 스테이지 너비 대비 % */
export const STROKE_WIDTHS = [0.35, 0.7] as const;

function normalizeStrokePoint(v: unknown): StrokePoint | null {
  if (!Array.isArray(v) || v.length < 2) return null;
  const [x, y, pressure] = v as unknown[];
  if (typeof x !== "number" || !Number.isFinite(x)) return null;
  if (typeof y !== "number" || !Number.isFinite(y)) return null;
  const px = clampPercent(x);
  const py = clampPercent(y);
  if (typeof pressure === "number" && Number.isFinite(pressure)) {
    const p = Math.round(Math.min(1, Math.max(0, pressure)) * 100) / 100;
    return [px, py, p];
  }
  return [px, py];
}

/**
 * 점 목록을 정규화하고 최소 거리 미만 점을 솎아낸다.
 * 좌표는 0-100 클램프·소수 1자리. 첫 점은 항상 남고, 이후 점은
 * 마지막으로 남은 점에서 minDistance(%) 이상 떨어질 때만 남는다.
 */
export function thinStrokePoints(
  points: readonly unknown[],
  minDistance: number = MIN_STROKE_POINT_DISTANCE,
): StrokePoint[] {
  const out: StrokePoint[] = [];
  for (const raw of points) {
    const point = normalizeStrokePoint(raw);
    if (!point) continue;
    const last = out[out.length - 1];
    if (last) {
      const dx = point[0] - last[0];
      const dy = point[1] - last[1];
      if (Math.hypot(dx, dy) < minDistance) continue;
    }
    out.push(point);
  }
  return out;
}

/**
 * 그리는 중인 획에 점을 붙인다. 마지막 점과 너무 가까우면
 * 같은 배열을 그대로 돌려줘 호출부가 렌더를 건너뛸 수 있다.
 */
export function appendStrokePoint(
  points: StrokePoint[],
  point: StrokePoint,
  minDistance: number = MIN_STROKE_POINT_DISTANCE,
): StrokePoint[] {
  const normalized = normalizeStrokePoint(point);
  if (!normalized) return points;
  const last = points[points.length - 1];
  if (last && Math.hypot(normalized[0] - last[0], normalized[1] - last[1]) < minDistance) {
    return points;
  }
  return [...points, normalized];
}

export function strokePointCount(strokes: readonly PageStroke[]): number {
  return strokes.reduce((sum, s) => sum + s.points.length, 0);
}

export function strokesOnPage(strokes: readonly PageStroke[], page: number): PageStroke[] {
  return strokes.filter((s) => s.page === page);
}

/**
 * 새 획을 더할 수 있는지 상한으로 판정한다.
 * 상한 초과는 조용히 자르지 않고 이 메시지로 사용자에게 알린다.
 */
export function strokeLimitMessage(
  strokes: readonly PageStroke[],
  addingPoints = 0,
): string | null {
  if (strokes.length >= MAX_PAGE_STROKES) {
    return `펜 획 상한 ${MAX_PAGE_STROKES}개에 닿았습니다. 획을 지우거나 텍스트 메모로 이어서 첨삭하세요.`;
  }
  if (strokePointCount(strokes) + addingPoints >= MAX_STROKE_POINTS_TOTAL) {
    return `펜 획 점 상한 ${MAX_STROKE_POINTS_TOTAL.toLocaleString()}개에 닿았습니다. 획을 지우거나 텍스트 메모로 이어서 첨삭하세요.`;
  }
  return null;
}

/**
 * 펜 획 목록을 정규화한다(백업 가져오기·내보내기·초안 복원 공용).
 * 깨진 획은 버리고, 색은 #rrggbb만, 굵기는 0.1-2(%)로 자르며,
 * 점은 클램프·솎아내기를 거친다. 획 200개·총점 15,000개 상한을
 * 넘는 분량은 방어적으로 잘라낸다(입력 화면에서는 상한 도달을
 * 미리 안내하므로 정상 사용에서는 여기까지 오지 않는다).
 */
export function normalizePageStrokes(v: unknown): PageStroke[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const seen = new Set<string>();
  const strokes: PageStroke[] = [];
  let totalPoints = 0;
  for (const raw of v) {
    if (strokes.length >= MAX_PAGE_STROKES) break;
    if (totalPoints >= MAX_STROKE_POINTS_TOTAL) break;
    if (!isRecord(raw)) continue;
    const id = strField(raw.id).slice(0, 100);
    if (!id || seen.has(id)) continue;
    if (!Array.isArray(raw.points)) continue;
    let points = thinStrokePoints(raw.points);
    if (points.length === 0) continue;
    const remaining = MAX_STROKE_POINTS_TOTAL - totalPoints;
    if (points.length > remaining) points = points.slice(0, remaining);
    seen.add(id);
    totalPoints += points.length;
    const color = strField(raw.color).trim().toLowerCase();
    const width = numField(raw.width, STROKE_WIDTHS[0]);
    strokes.push({
      id,
      page: Math.min(999, Math.max(1, Math.floor(numField(raw.page, 1)))),
      color: /^#[0-9a-f]{6}$/.test(color) ? color : DEFAULT_STROKE_COLOR,
      width: Math.round(Math.min(2, Math.max(0.1, width)) * 100) / 100,
      points,
    });
  }
  return strokes.length > 0 ? strokes : undefined;
}

/** % 좌표 점을 스테이지 실측 px 점으로 바꾼다(압력 없으면 0.5). */
export function strokePointsToPx(
  points: readonly StrokePoint[],
  stageWidthPx: number,
  stageHeightPx: number,
): [number, number, number][] {
  return points.map((p) => [
    (p[0] / 100) * stageWidthPx,
    (p[1] / 100) * stageHeightPx,
    p[2] ?? 0.5,
  ]);
}

/**
 * perfect-freehand getStroke가 돌려준 외곽선 px 점을 SVG path로 만든다.
 * 렌더링은 앱 몫이라는 라이브러리 설계대로 변환만 여기서 한다.
 */
export function strokeOutlinePath(outline: readonly (readonly number[])[]): string {
  if (outline.length === 0) return "";
  const [first, ...rest] = outline;
  const head = `M ${first[0].toFixed(1)} ${first[1].toFixed(1)}`;
  const body = rest.map((p) => `L ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  return body ? `${head} ${body} Z` : `${head} Z`;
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
