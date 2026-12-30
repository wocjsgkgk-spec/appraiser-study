import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  AUTH_COOKIE,
  authMisconfigured,
  checkPassword,
  gateEnabled,
  gateState,
  isAuthed,
  sessionDays,
  sessionToken,
  usageLimits,
} from "@/lib/auth";
import { pruneThrottle, throttleCheck, throttleFail, type ThrottleEntry } from "@/lib/ops";

export async function GET() {
  const store = await cookies();
  // 배치 74: APP_PASSWORD 누락 시 fail-open하지 않는다. 화면이
  // 설정 오류를 표시할 수 있게 본문은 주되 상태는 503으로 닫는다.
  const misconfigured = authMisconfigured();
  return NextResponse.json(
    {
      gateEnabled: gateEnabled(),
      gateState: gateState(),
      misconfigured,
      authed: isAuthed(store.get(AUTH_COOKIE)?.value),
      limits: usageLimits(),
      ...(misconfigured
        ? { error: "서버 인증이 설정되지 않았습니다. 환경변수 APP_PASSWORD를 등록한 뒤 재배포하세요." }
        : {}),
    },
    { status: misconfigured ? 503 : 200 },
  );
}

const throttle = new Map<string, ThrottleEntry>();

export async function POST(req: Request) {
  // 배치 74: 설정 오류 상태에서는 로그인 자체를 503으로 닫는다.
  if (authMisconfigured()) {
    return NextResponse.json(
      { ok: false, error: "서버 인증이 설정되지 않았습니다. 환경변수 APP_PASSWORD를 등록한 뒤 재배포하세요." },
      { status: 503 },
    );
  }
  const key = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  pruneThrottle(throttle, now);
  const check = throttleCheck(throttle.get(key), now);
  if (check.blocked) {
    return NextResponse.json(
      { ok: false, error: `로그인 시도가 많습니다. ${Math.ceil(check.retryAfterSec / 60)}분 후 다시 시도하세요.` },
      { status: 429, headers: { "Retry-After": String(check.retryAfterSec) } },
    );
  }
  // 배치 70(P2): {"password":123} 같은 비문자열 입력이 trim에서
  // throw해 500이 되지 않게 타입을 검사한다. 본문이 객체가 아닌
  // 경우(null·숫자 등)도 빈 비밀번호로 처리해 401로 답한다.
  const body: unknown = await req.json().catch(() => ({}));
  const password =
    typeof body === "object" && body !== null &&
    typeof (body as { password?: unknown }).password === "string"
      ? (body as { password: string }).password
      : "";
  if (!checkPassword(password)) {
    throttle.set(key, throttleFail(throttle.get(key), now));
    return NextResponse.json({ ok: false, error: "비밀번호가 다릅니다." }, { status: 401 });
  }
  throttle.delete(key);
  const res = NextResponse.json({ ok: true });
  if (gateEnabled()) {
    res.cookies.set(AUTH_COOKIE, sessionToken(), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * sessionDays(),
    });
  }
  return res;
}

/** 배치 75: 로그아웃. 쿠키를 지운다(토큰 자체는 만료시각까지 유효하나
 *  이 기기에서는 사라진다. 전 기기 폐기는 비밀번호 변경으로 한다). */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
