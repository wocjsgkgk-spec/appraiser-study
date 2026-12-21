/**
 * 대량 기출·판례 초벌 분류와 문서 요약 (배치 20).
 *
 * antirez/ds4는 MIT이지만 Metal·CUDA·ROCm 네이티브 추론 엔진이라
 * Next.js/Vercel 앱에 코드를 벤더링할 수 없다. 대신 "로컬 대형 모델로
 * 대량 문서를 초벌 처리한다"는 개념만 앱에 맞게 구현했다. 실제 추론은
 * 브라우저가 직접 부르는 무료 로컬 LLM(Ollama 등, ds4-server 포함)이
 * 맡고, 이 모듈은 긴 입력을 조각으로 나눠 순서대로 처리할 수 있게 한다.
 *
 * 원칙: 분류·요약 결과는 초벌·초안이다. 채점 근거로 쓰지 않으며,
 * 조문·판례 번호를 지어내지 말고 불확실하면 "확인 필요"로 표시하게 한다.
 */

export const BATCH_CHUNK_CHARS = 5000;
export const BATCH_MAX_CHUNKS = 20;
export const BATCH_MAX_INPUT_CHARS = BATCH_CHUNK_CHARS * BATCH_MAX_CHUNKS;

export type BatchTaskId = "classify" | "summarize-doc";

export const BATCH_TASKS: { id: BatchTaskId; label: string; placeholder: string }[] = [
  {
    id: "classify",
    label: "대량 초벌 분류 (기출·판례)",
    placeholder:
      "기출문제나 판례 요지를 여러 개 붙여 넣으세요. 문항 사이를 빈 줄로 나누면 과목·단원 후보로 초벌 분류합니다. 최대 10만 자까지 조각으로 나눠 순서대로 처리합니다.",
  },
  {
    id: "summarize-doc",
    label: "긴 문서 요약",
    placeholder:
      "긴 해설·강의 자료·판례 전문을 붙여 넣으세요. 최대 10만 자까지 조각별 요약 후 핵심을 모읍니다.",
  },
];

/**
 * 긴 입력을 문단 경계를 지켜 조각으로 나눈다.
 * 한 문단이 조각보다 길면 강제로 자른다. 빈 입력은 빈 배열.
 */
export function splitBulkText(
  text: string,
  maxChars: number = BATCH_CHUNK_CHARS,
  maxChunks: number = BATCH_MAX_CHUNKS,
): string[] {
  const limit = Math.max(200, Math.floor(maxChars) || BATCH_CHUNK_CHARS);
  const paragraphs = text
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  const chunks: string[] = [];
  let current = "";
  const flush = () => {
    if (current) chunks.push(current);
    current = "";
  };
  for (const paragraph of paragraphs) {
    let rest = paragraph;
    while (rest.length > limit) {
      flush();
      chunks.push(rest.slice(0, limit));
      rest = rest.slice(limit);
      if (chunks.length >= maxChunks) return chunks.slice(0, maxChunks);
    }
    if (!current) {
      current = rest;
    } else if (current.length + 2 + rest.length <= limit) {
      current = `${current}\n\n${rest}`;
    } else {
      flush();
      current = rest;
    }
    if (chunks.length >= maxChunks) return chunks.slice(0, maxChunks);
  }
  flush();
  return chunks.slice(0, maxChunks);
}

const CLASSIFY_SUBJECTS =
  "민법, 경제학원론, 부동산학원론, 감정평가관계법규, 회계학, 감정평가실무, 감정평가이론, 감정평가 및 보상법규, 판례·조문, 기타";

const BATCH_RULE =
  "규칙: 결과는 초벌·초안입니다. 입력에 없는 조문 번호·판례 번호·수치를 지어내지 말고, 불확실하면 '확인 필요'로 표시하세요. 채점이나 합격 판단은 하지 마세요.";

export function buildBatchPrompt(
  taskId: BatchTaskId,
  chunk: string,
  index: number,
  total: number,
): string {
  const head =
    taskId === "classify"
      ? [
          `감정평가사 기출문제·판례를 초벌 분류하세요. 전체 ${total}조각 중 ${index + 1}번째 조각입니다.`,
          `분류 후보 과목: ${CLASSIFY_SUBJECTS}`,
          "각 항목을 한 줄씩 '번호 | 과목 | 단원 후보 | 핵심어 3개 이내 | 신뢰도(높음/보통/낮음)' 형식으로만 쓰세요. 항목 번호는 이 조각 안에서 1부터 매기세요.",
          "과목이 애매하면 가장 가까운 과목을 고르고 신뢰도를 낮음으로 표시하세요.",
        ].join("\n")
      : [
          `긴 문서를 요약하세요. 전체 ${total}조각 중 ${index + 1}번째 조각입니다.`,
          "이 조각의 핵심 개념 5개 이내, 시험에서 헷갈리는 지점, 한 줄 암기법 순서로 간결하게 쓰세요.",
        ].join("\n");
  return [head, BATCH_RULE, "", "입력:", chunk].join("\n");
}

export interface ClassifyRow {
  no: string;
  subject: string;
  unit: string;
  keywords: string;
  confidence: string;
}

/** 분류 결과 텍스트에서 '번호 | 과목 | 단원 | 핵심어 | 신뢰도' 줄만 뽑는다. */
export function parseClassifyRows(text: string): ClassifyRow[] {
  const rows: ClassifyRow[] = [];
  for (const line of text.split("\n")) {
    const parts = line.split("|").map((p) => p.trim());
    if (parts.length < 5) continue;
    const no = parts[0].replace(/^[#\-*\s]+/, "");
    if (!/^\d+$/.test(no)) continue;
    rows.push({
      no,
      subject: parts[1],
      unit: parts[2],
      keywords: parts[3],
      confidence: parts[4],
    });
  }
  return rows;
}

/**
 * 두 번의 분류 결과 일치율(프롬프트 실험 안정성 지표).
 * 같은 번호끼리 과목이 같으면 일치로 센다. 비교할 행이 없으면 null.
 */
export function classificationAgreement(
  a: ClassifyRow[],
  b: ClassifyRow[],
): { compared: number; agreed: number; ratio: number } | null {
  const byNo = new Map(b.map((r) => [r.no, r]));
  let compared = 0;
  let agreed = 0;
  for (const row of a) {
    const other = byNo.get(row.no);
    if (!other) continue;
    compared += 1;
    if (row.subject === other.subject) agreed += 1;
  }
  if (compared === 0) return null;
  return { compared, agreed, ratio: Math.round((agreed / compared) * 100) / 100 };
}

/** 조각별 결과를 하나의 마크다운으로 합친다. 실패한 조각은 표시를 남긴다. */
export function mergeBatchResults(
  taskId: BatchTaskId,
  results: (string | null)[],
): string {
  const title = taskId === "classify" ? "대량 초벌 분류 결과 (초안)" : "긴 문서 요약 결과 (초안)";
  const sections = results.map((r, i) =>
    r && r.trim()
      ? `## 조각 ${i + 1}/${results.length}\n\n${r.trim()}`
      : `## 조각 ${i + 1}/${results.length}\n\n(처리 실패 또는 중단 — 이 조각은 다시 실행하세요)`,
  );
  return [`# ${title}`, "", ...sections].join("\n\n");
}
