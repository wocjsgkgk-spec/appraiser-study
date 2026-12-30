import { createHash, timingSafeEqual } from "node:crypto";

/** 서버 전용: 단일 사용자 비밀번호 게이트. */
export const AUTH_COOKIE = "appraiser-auth";

export function appPassword(): string {
  return (process.env.APP_PASSWORD ?? "").trim();
}

export function gateEnabled(): boolean {
  return appPassword().length > 0;
}

function tokenFor(password: string): string {
  return createHash("sha256")
    .update(`appraiser-study:${password}`)
    .digest("hex");
}

export function checkPassword(input: string): boolean {
  const pw = appPassword();
  if (!pw) return true;
  // 배치 70(P2): 호출부가 타입 검사를 빠뜨려도 비문자열 입력이
  // trim에서 throw하지 않게 방어한다(토큰 로직은 그대로).
  if (typeof input !== "string") return false;
  // 환경변수 값도 trim하므로 입력 앞뒤 공백은 같은 기준으로 본다(배치 67).
  const a = Buffer.from(tokenFor(input.trim()));
  const b = Buffer.from(tokenFor(pw));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function sessionToken(): string {
  return tokenFor(appPassword());
}

export function isAuthed(cookieValue: string | undefined): boolean {
  if (!gateEnabled()) return true;
  if (!cookieValue) return false;
  const a = Buffer.from(cookieValue);
  const b = Buffer.from(sessionToken());
  return a.length === b.length && timingSafeEqual(a, b);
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
