import type { Question } from "./types.ts";
import { SUBJECTS_1 } from "./types.ts";
import { originalGrade } from "./batch71.ts";

/**
 * 배치 77: fetch 타임아웃 공용 헬퍼.
 * 법령·동기화·채점 등 타임아웃 없는 fetch가 서버/클라이언트 양쪽에서
 * 무기한 매달려 busy 상태가 풀리지 않던 빈틈을 메운다.
 * ky 같은 라이브러리 대신 네이티브 AbortController로 구현했다
 * (docs/NOTICE.md 배치 77 항목 참조). 재시도는 하지 않는다 —
 * 동기화·채점 같은 비멱등 POST 중복 전송을 막기 위해서다.
 */
function linkSignals(controller: AbortController, external?: AbortSignal | null): AbortSignal {
  if (!external) return controller.signal;
  if (typeof AbortSignal !== "undefined" && "any" in AbortSignal) {
    return AbortSignal.any([controller.signal, external]);
  }
  // AbortSignal.any 미지원 환경: 외부 신호를 수동으로 연결한다(배치 78).
  if (external.aborted) controller.abort();
  else external.addEventListener("abort", () => controller.abort(), { once: true });
  return controller.signal;
}

export async function fetchWithTimeout(
  input: string | URL,
  init: RequestInit = {},
  timeoutMs = 15_000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: linkSignals(controller, init.signal) });
  } catch (err) {
    if (controller.signal.aborted && !(init.signal?.aborted ?? false)) {
      throw new Error(
        `요청이 ${Math.round(timeoutMs / 1000)}초 안에 끝나지 않아 중단했습니다. 네트워크 상태를 확인하고 다시 시도하세요.`,
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 배치 78: 응답 본문 읽기까지 타임아웃 안에 넣는다.
 * 헤더만 빨리 오고 본문이 무기한 늘어지면 fetchWithTimeout만으로는
 * busy 상태가 풀리지 않았다(코드 리뷰 P1-2).
 */
export async function fetchBodyWithTimeout<T>(
  input: string | URL,
  init: RequestInit,
  timeoutMs: number,
  read: (res: Response) => Promise<T>,
): Promise<{ res: Response; body: T }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(input, { ...init, signal: linkSignals(controller, init.signal) });
    const body = await read(res);
    return { res, body };
  } catch (err) {
    if (controller.signal.aborted && !(init.signal?.aborted ?? false)) {
      throw new Error(
        `요청이 ${Math.round(timeoutMs / 1000)}초 안에 끝나지 않아 중단했습니다. 네트워크 상태를 확인하고 다시 시도하세요.`,
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJsonWithTimeout<T = unknown>(
  input: string | URL,
  init: RequestInit = {},
  timeoutMs = 15_000,
): Promise<{ res: Response; data: T }> {
  const { res, body } = await fetchBodyWithTimeout(input, init, timeoutMs, async (r) => {
    const text = await r.text();
    if (!text) return null as T;
    try { return JSON.parse(text) as T; } catch { return null as T; }
  });
  return { res, data: body };
}

/** 타임아웃 기본값(밀리초). 채점·튜터는 서버 제공자 순차 시도 상한을 감안한다. */
export const FETCH_TIMEOUTS = {
  /** 서버→외부(법령·Supabase) */
  serverExternal: 10_000,
  /** 클라이언트→내부 API 일반 */
  clientApi: 20_000,
  /** 동기화: 서버 조회+쓰기 상한 합(각 10초)보다 길게(배치 78) */
  sync: 45_000,
  /** 채점·튜터: 서버가 제공자를 순차 시도하므로 길게 잡는다 */
  grade: 150_000,
  /** 정적 팩 데이터(약 6MB) */
  packData: 60_000,
} as const;

export interface YearMockSet {
  year: number;
  questions: Question[];
  /** 그 해 공식 기출 전체 문항 수 */
  totalInYear: number;
  /** 표·수식 누락으로 제외한 문항 수(분모에서 빠짐을 화면에 표시) */
  excludedMissing: number;
}

/**
 * 배치 77: 1차 연도별 실전 세트.
 * 그 해 공식 기출만 과목 순서→문항 번호 순으로 구성한다.
 * 표·수식이 비어 원본 없이 풀 수 없는 문항(missing)은 제외하고
 * 제외 수를 함께 돌려 분모가 깨졌음을 화면에서 알 수 있게 한다.
 * 전사 확인 필요(transcribed) 문항은 포함한다(배치 71 정책 유지).
 */
export function yearMockSet(questions: Question[], year: number): YearMockSet {
  const inYear = questions.filter(
    (q) => q.source === "official" && q.year === year,
  );
  const usable = inYear.filter((q) => originalGrade(q) !== "missing");
  const subjectOrder = new Map(SUBJECTS_1.map((s, i) => [s, i]));
  const sorted = [...usable].sort((a, b) => {
    const bySubject =
      (subjectOrder.get(a.subject) ?? 99) - (subjectOrder.get(b.subject) ?? 99);
    if (bySubject !== 0) return bySubject;
    return (a.examNumber ?? 0) - (b.examNumber ?? 0);
  });
  return {
    year,
    questions: sorted,
    totalInYear: inYear.length,
    excludedMissing: inYear.length - usable.length,
  };
}

/** 연도별 세트 선택지: 최신 연도부터, 문항 수·제외 수 포함 */
export function availableMockYears(
  questions: Question[],
): { year: number; total: number; excludedMissing: number }[] {
  const years = new Set<number>();
  for (const q of questions) {
    if (q.source === "official" && typeof q.year === "number") years.add(q.year);
  }
  return [...years]
    .sort((a, b) => b - a)
    .map((year) => {
      const set = yearMockSet(questions, year);
      return { year, total: set.questions.length, excludedMissing: set.excludedMissing };
    })
    .filter((y) => y.total > 0);
}
