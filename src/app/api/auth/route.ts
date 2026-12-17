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

export async function GET() {
  const store = await cookies();
  return NextResponse.json({
    gateEnabled: gateEnabled(),
    authed: isAuthed(store.get(AUTH_COOKIE)?.value),
    limits: usageLimits(),
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  if (!checkPassword(body.password ?? "")) {
    return NextResponse.json({ ok: false, error: "비밀번호가 다릅니다." }, { status: 401 });
  }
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
