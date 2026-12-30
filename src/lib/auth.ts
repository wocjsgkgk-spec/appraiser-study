import { createHash, timingSafeEqual } from "node:crypto";

/** 서버 전용: 단일 사용자 비밀번호 게이트. */
export const AUTH_COOKIE = "appraiser-auth";

/**
 * 배치 74(P0): fail-open 제거. APP_PASSWORD가 없으면 기본은 닫힘이다.
 * - 비밀번호 있음: 게이트 동작("password")
 * - 비밀번호 없음 + APP_ALLOW_NO_PASSWORD=1 + 비프로덕션·비Vercel:
 *   로컬 측정용 명시 허용("local-open"). 프로덕션/Vercel에서는
 *   플래그를 무시한다.
 * - 그 외: 설정 오류("misconfigured")로 API를 503으로 닫는다.
 *   배포 환경에서 환경변수 누락이 무인증 공개로 이어지지 않게 한다.
 */
export type GateState = "password" | "local-open" | "misconfigured";
export type AuthEnv = Record<string, string | undefined>;

export function appPassword(env: AuthEnv = process.env): string {
  return (env.APP_PASSWORD ?? "").trim();
}

function isProductionLike(env: AuthEnv): boolean {
  return (
    env.NODE_ENV === "production" ||
    env.VERCEL === "1" ||
    env.VERCEL === "true" ||
    Boolean((env.VERCEL_ENV ?? "").trim())
  );
}

export function gateState(env: AuthEnv = process.env): GateState {
  if (appPassword(env).length > 0) return "password";
  const flag = (env.APP_ALLOW_NO_PASSWORD ?? "").trim();
  if ((flag === "1" || flag === "true") && !isProductionLike(env)) {
    return "local-open";
  }
  return "misconfigured";
}

/** 비밀번호 게이트가 실제로 비밀번호를 묻는 상태인지. */
export function gateEnabled(env: AuthEnv = process.env): boolean {
  return gateState(env) === "password";
}

export function authMisconfigured(env: AuthEnv = process.env): boolean {
  return gateState(env) === "misconfigured";
}

function tokenFor(password: string): string {
  return createHash("sha256")
    .update(`appraiser-study:${password}`)
    .digest("hex");
}

export function checkPassword(input: unknown, env: AuthEnv = process.env): boolean {
  const pw = appPassword(env);
  // 배치 74: 비밀번호가 없으면 어떤 입력도 통과시키지 않는다.
  // 로컬 허용(local-open)은 라우트가 gateState로 따로 판단한다.
  if (!pw) return false;
  // 배치 70(P2): 호출부가 타입 검사를 빠뜨려도 비문자열 입력이
  // trim에서 throw하지 않게 방어한다(토큰 로직은 그대로).
  if (typeof input !== "string") return false;
  // 환경변수 값도 trim하므로 입력 앞뒤 공백은 같은 기준으로 본다(배치 67).
  const a = Buffer.from(tokenFor(input.trim()));
  const b = Buffer.from(tokenFor(pw));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** 배치 75: 세션 수명(일). 기본 30일, 환경변수로 1~90일 조정. */
export function sessionDays(env: AuthEnv = process.env): number {
  const n = Number(env.APP_SESSION_DAYS ?? "30");
  return Number.isFinite(n) ? Math.min(90, Math.max(1, Math.floor(n))) : 30;
}

function sessionSignature(password: string, exp: number): string {
  return createHash("sha256")
    .update(`appraiser-study-session:${password}:${exp}`)
    .digest("hex");
}

/**
 * 배치 75: 만료시각을 서명에 묶은 세션 토큰(v2.<exp>.<sig>).
 * 이전 고정 해시 토큰은 복사하면 무기한 유효했다. 이제 서버가
 * 만료를 검증하므로 쿠키를 복사해도 수명이 지나면 통하지 않는다.
 * 기존 쿠키는 다음 방문 때 1회 재로그인으로 교체된다.
 */
export function sessionToken(env: AuthEnv = process.env, nowMs: number = Date.now()): string {
  const exp = Math.floor(nowMs / 1000) + sessionDays(env) * 86400;
  return `v2.${exp}.${sessionSignature(appPassword(env), exp)}`;
}

/** 토큰 만료시각(초). 형식이 다르거나 서명이 틀리면 null. */
export function sessionExpiry(
  cookieValue: string | undefined,
  env: AuthEnv = process.env,
): number | null {
  if (!cookieValue) return null;
  const m = /^v2\.(\d{1,12})\.([0-9a-f]{64})$/.exec(cookieValue);
  if (!m) return null;
  const exp = Number(m[1]);
  const a = Buffer.from(m[2]);
  const b = Buffer.from(sessionSignature(appPassword(env), exp));
  return a.length === b.length && timingSafeEqual(a, b) ? exp : null;
}

export function isAuthed(
  cookieValue: string | undefined,
  env: AuthEnv = process.env,
): boolean {
  const state = gateState(env);
  if (state === "local-open") return true;
  if (state === "misconfigured") return false;
  const exp = sessionExpiry(cookieValue, env);
  if (exp === null) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  // 만료됐거나, 발급 수명보다 훨씬 먼 미래로 조작된 토큰은 거부한다.
  return exp > nowSec && exp <= nowSec + (sessionDays(env) + 1) * 86400;
}

/**
 * API 라우트 공통 차단 판정(배치 74).
 * 설정 오류면 503, 비밀번호 게이트에서 미인증이면 401, 통과면 null.
 */
export function authBlock(
  cookieValue: string | undefined,
  env: AuthEnv = process.env,
): { status: 401 | 503; error: string } | null {
  if (gateState(env) === "misconfigured") {
    return {
      status: 503,
      error:
        "서버 인증이 설정되지 않아 API를 닫았습니다. 환경변수 APP_PASSWORD를 등록한 뒤 재배포하세요. (로컬 개발에서만 APP_ALLOW_NO_PASSWORD=1로 명시 허용할 수 있습니다.)",
    };
  }
  if (!isAuthed(cookieValue, env)) {
    return { status: 401, error: "인증이 필요합니다." };
  }
  return null;
}

export function usageLimits(): { dailyCallLimit: number; monthlyTokenLimit: number } {
  const daily = Number(process.env.AI_FREE_DAILY_CALL_LIMIT ?? "100");
  const monthly = Number(process.env.AI_FREE_MONTHLY_TOKEN_LIMIT ?? "1000000");
  return {
    dailyCallLimit: Number.isFinite(daily) && daily > 0 ? daily : 100,
    monthlyTokenLimit:
      Number.isFinite(monthly) && monthly > 0 ? monthly : 1_000_000,
  };
}
