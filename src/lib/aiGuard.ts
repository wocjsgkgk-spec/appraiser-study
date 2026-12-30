/**
 * 배치 75: AI 호출 서버 가드(최선 노력형).
 *
 * 지금까지 한도는 클라이언트 표시 전용이라 키를 넣는 순간 상한 없는
 * 과금 경로가 열렸다. 서버리스 인스턴스 메모리 카운터라 콜드 스타트·
 * 다중 인스턴스에서는 초기화·분리되지만, 한 번의 폭주(연타·루프)는
 * 막는다. 진짜 강제는 제공자 콘솔 예산 상한이며, 그 안내는 백업 탭
 * 사용량 카드에 적었다. 로컬 AI·추출형·규칙 기반은 과금이 없어
 * 카운터에서 제외한다(호출부에서 유료 제공자 설정 시에만 검사).
 */

export interface AiGuardState {
  /** 한국시간 날짜 키(YYYY-MM-DD). 일 호출 카운터 기준 */
  day: string;
  calls: number;
  /** 한국시간 월 키(YYYY-MM). 월 토큰 카운터 기준(배치 78 분리) */
  month: string;
  tokens: number;
}

export function kstDayKey(nowMs: number): string {
  return new Date(nowMs + 9 * 3600_000).toISOString().slice(0, 10);
}

export function kstMonthKey(nowMs: number): string {
  return kstDayKey(nowMs).slice(0, 7);
}

export function emptyAiGuard(nowMs: number): AiGuardState {
  return { day: kstDayKey(nowMs), calls: 0, month: kstMonthKey(nowMs), tokens: 0 };
}

/** 날짜가 바뀌면 일 호출만, 달이 바뀌면 월 토큰까지 새로 시작한다. */
function rollGuard(state: AiGuardState, nowMs: number): AiGuardState {
  const today = kstDayKey(nowMs);
  const month = kstMonthKey(nowMs);
  return {
    day: today,
    calls: state.day === today ? state.calls : 0,
    month,
    tokens: state.month === month ? state.tokens : 0,
  };
}

/**
 * 호출 1건을 예약한다. 한도 안이면 카운터를 올린 새 상태와 ok,
 * 넘으면 상태 그대로 blocked. 날짜가 바뀌면 카운터를 새로 시작한다.
 */
export function reserveAiCall(
  state: AiGuardState,
  nowMs: number,
  limits: { dailyCallLimit: number; monthlyTokenLimit: number },
): { state: AiGuardState; ok: boolean; reason?: string } {
  const base = rollGuard(state, nowMs);
  if (base.calls >= limits.dailyCallLimit) {
    return {
      state: base,
      ok: false,
      reason: `오늘 AI 호출 한도(${limits.dailyCallLimit}회)에 닿아 무료 대체로 답했습니다. 한도는 환경변수 AI_FREE_DAILY_CALL_LIMIT로 조정할 수 있습니다.`,
    };
  }
  if (base.tokens >= limits.monthlyTokenLimit) {
    return {
      state: base,
      ok: false,
      reason: `이번 달 AI 토큰 한도(${limits.monthlyTokenLimit.toLocaleString("ko-KR")})에 닿아 무료 대체로 답했습니다. 한도는 환경변수 AI_FREE_MONTHLY_TOKEN_LIMIT로 조정할 수 있습니다.`,
    };
  }
  return { state: { ...base, calls: base.calls + 1 }, ok: true };
}

/** 실제 사용 토큰을 카운터에 반영한다(다음 호출 판정에 쓴다). */
export function recordAiTokens(
  state: AiGuardState,
  nowMs: number,
  tokens: number,
): AiGuardState {
  const base = rollGuard(state, nowMs);
  const add = Number.isFinite(tokens) && tokens > 0 ? Math.floor(tokens) : 0;
  return { ...base, tokens: base.tokens + add };
}

/** 인스턴스 메모리 카운터(라우트 공유). */
let guardState: AiGuardState = emptyAiGuard(Date.now());

export function serverAiGuard(
  limits: { dailyCallLimit: number; monthlyTokenLimit: number },
  nowMs: number = Date.now(),
): { ok: boolean; reason?: string } {
  const r = reserveAiCall(guardState, nowMs, limits);
  guardState = r.state;
  return { ok: r.ok, reason: r.reason };
}

export function serverAiRecordTokens(tokens: number, nowMs: number = Date.now()): void {
  guardState = recordAiTokens(guardState, nowMs, tokens);
}

/** 로컬 AI만으로 성공해 유료 시도가 없었으면 예약한 호출 수를 돌려준다. */
export function refundAiCall(state: AiGuardState, nowMs: number): AiGuardState {
  const base = rollGuard(state, nowMs);
  return { ...base, calls: Math.max(0, base.calls - 1) };
}
export function serverAiRefundCall(nowMs: number = Date.now()): void {
  guardState = refundAiCall(guardState, nowMs);
}
