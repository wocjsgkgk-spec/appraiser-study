import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  AUTH_COOKIE,
  checkPassword,
  gateEnabled,
  isAuthed,
  sessionToken,
  usageLimits,
} from "@/lib/auth";
import { pruneThrottle, throttleCheck, throttleFail, type ThrottleEntry } from "@/lib/ops";

export async function GET() {
  const store = await cookies();
  return NextResponse.json({
    gateEnabled: gateEnabled(),
    authed: isAuthed(store.get(AUTH_COOKIE)?.value),
    limits: usageLimits(),
  });
}

const throttle = new Map<string, ThrottleEntry>();

export async function POST(req: Request) {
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
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  return res;
}
