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
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  if (!checkPassword(body.password ?? "")) {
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
