import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, isAuthed } from "@/lib/auth";
import { connectionStatus } from "@/lib/status";

/**
 * GET /api/status — 환경변수 설정 여부만 반환한다.
 * 값(키·비밀번호·URL·모델명)은 절대 포함하지 않는다. 인증 필요.
 */
export async function GET() {
  const store = await cookies();
  if (!isAuthed(store.get(AUTH_COOKIE)?.value)) {
    return NextResponse.json(
      { error: "인증이 필요합니다." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json(connectionStatus(process.env), {
    headers: { "Cache-Control": "no-store" },
  });
}
