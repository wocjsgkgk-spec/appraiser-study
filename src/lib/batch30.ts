/**
 * 배치 30: 감사 결함 수정 순수 로직.
 * - 실제 달력에 있는 날짜 키만 인정한다(2026-02-30 같은 키 차단).
 * - 1차 모의고사 진행 초안을 탭 이동·새로고침에도 이어받는다.
 * - 법령 출처 URL은 긴 퍼센트 인코딩 대신 읽을 수 있는 이름으로 보여준다.
 */

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** yyyy-mm-dd 형태이면서 실제 달력에 있는 날짜인지 검사한다. */
export function isValidDateKey(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = DATE_KEY_RE.exec(v);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/** 유효한 날짜 키면 그대로, 아니면 undefined. */
export function validDateKeyOrUndefined(v: unknown): string | undefined {
  return isValidDateKey(v) ? v : undefined;
}

export interface FirstMockDraft {
  questionIds: string[];
  answers: Record<string, number>;
  limitMinutes: number;
  /** 시작 시각(epoch ms). 초안 만료·보기 씨앗 기준. */
  startedAt: number;
  savedAt: string;
  /**
   * 누적 경과 초(배치 74). 이어풀 때 자리 비운 시간을 제외하고
   * 이 값부터 다시 센다. 구버전 초안에는 없을 수 있다.
   */
  elapsedSeconds?: number;
  /** 배치 77: 연도별 실전 세트면 그 연도와 제외 문항 수 */
  year?: number;
  excludedMissing?: number;
}

export const FIRST_MOCK_DRAFT_KEY = "appraiser-first-mock-draft-v1";
/** 하루 지난 모의 초안은 이어풀지 않는다(낡은 세션 오인 방지). */
export const FIRST_MOCK_DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** 저장된 1차 모의 초안을 방어적으로 검증한다. 깨졌거나 낡으면 null. */
export function parseFirstMockDraft(
  raw: string | null,
  now: number = Date.now(),
): FirstMockDraft | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) return null;
    if (!Array.isArray(data.questionIds) || data.questionIds.length === 0) return null;
    if (!data.questionIds.every((id) => typeof id === "string" && id.length <= 100)) {
      return null;
    }
    const questionIds = [...new Set(data.questionIds as string[])].slice(0, 200);
    if (!isRecord(data.answers)) return null;
    const answers: Record<string, number> = {};
    for (const id of questionIds) {
      const v = data.answers[id];
      if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 4) {
        answers[id] = v;
      }
    }
    const startedAt =
      typeof data.startedAt === "number" && Number.isFinite(data.startedAt)
        ? data.startedAt
        : 0;
    if (!startedAt || now - startedAt > FIRST_MOCK_DRAFT_MAX_AGE_MS || startedAt > now) {
      return null;
    }
    return {
      questionIds,
      answers,
      elapsedSeconds:
        typeof data.elapsedSeconds === "number" && Number.isFinite(data.elapsedSeconds)
          ? Math.min(86400, Math.max(0, Math.floor(data.elapsedSeconds)))
          : undefined,
      limitMinutes:
        typeof data.limitMinutes === "number" && data.limitMinutes > 0
          ? Math.min(600, Math.floor(data.limitMinutes))
          : 0,
      startedAt,
      savedAt: typeof data.savedAt === "string" ? data.savedAt : "",
      ...(typeof data.year === "number" && data.year >= 2000 && data.year <= 2100
        ? { year: Math.floor(data.year), excludedMissing: typeof data.excludedMissing === "number" ? Math.min(1000, Math.max(0, Math.floor(data.excludedMissing))) : 0 }
        : {}),
    };
  } catch {
    return null;
  }
}

export function serializeFirstMockDraft(draft: FirstMockDraft): string {
  return JSON.stringify(draft);
}

/**
 * 초안의 문항 중 지금도 등록돼 있는 것만 골라 이어풀 수 있는지 본다.
 * 배치 74: 표·수식이 비어 있는 원본확인(missing) 문항은 이어풀기에서도
 * 제외한다(신규 출제 제외 규칙과 일치). 등급 판정은 batch71과 같은
 * 자리표시 기준을 쓴다.
 */
export function resumableMockQuestions<
  T extends { id: string; needsOriginal?: boolean; stem?: string; choices?: string[] },
>(
  draft: FirstMockDraft,
  questions: T[],
): T[] {
  const byId = new Map(questions.map((q) => [q.id, q]));
  return draft.questionIds
    .map((id) => byId.get(id))
    .filter((q): q is T => {
      if (q === undefined) return false;
      if (!q.needsOriginal) return true;
      const text = `${q.stem ?? ""}\n${(q.choices ?? []).join("\n")}`;
      return !(text.includes("[원문참조]") || text.includes("[원본 확인]") || text.includes("□"));
    });
}

/**
 * 출처 URL 표시 이름. 퍼센트 인코딩된 긴 주소 대신 기관명을 보여주고,
 * 실제 링크 주소는 href에 그대로 둔다.
 */
export function sourceUrlLabel(url: string): string {
  if (!url) return "출처 없음";
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    if (host === "law.go.kr") return "국가법령정보센터 원문";
    if (host === "q-net.or.kr") return "Q-Net 공식 안내";
    if (host.endsWith("reb.or.kr")) return "한국부동산원 법령 안내";
    return host;
  } catch {
    return "출처 링크";
  }
}

/** 법령명 기준으로 조문을 묶는다(법령 탭 접이식 그룹용, 등장 순서 유지). */
export function groupStatutesByLaw<T extends { lawName: string }>(
  statutes: T[],
): { lawName: string; items: T[] }[] {
  const groups: { lawName: string; items: T[] }[] = [];
  const index = new Map<string, number>();
  for (const st of statutes) {
    const at = index.get(st.lawName);
    if (at === undefined) {
      index.set(st.lawName, groups.length);
      groups.push({ lawName: st.lawName, items: [st] });
    } else {
      groups[at].items.push(st);
    }
  }
  return groups;
}
