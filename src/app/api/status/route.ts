import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, authBlock } from "@/lib/auth";
import { connectionStatus } from "@/lib/status";

/**
 * GET /api/status — 환경변수 설정 여부만 반환한다.
 * 값(키·비밀번호·URL·모델명)은 절대 포함하지 않는다. 인증 필요.
 */
export async function GET() {
  const store = await cookies();
  const block = authBlock(store.get(AUTH_COOKIE)?.value);
  if (block) {
    return NextResponse.json(
      { error: block.error },
      { status: block.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json(connectionStatus(process.env), {
    headers: { "Cache-Control": "no-store" },
  });
}
