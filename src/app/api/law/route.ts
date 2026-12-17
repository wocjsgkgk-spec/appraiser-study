import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, isAuthed } from "@/lib/auth";
import { searchLaws } from "@/lib/law";

/** GET /api/law?query=감정평가 — 국가법령정보 검색. LAW_API_OC 필요. */
export async function GET(req: Request) {
  const store = await cookies();
  if (!isAuthed(store.get(AUTH_COOKIE)?.value)) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const oc = process.env.LAW_API_OC ?? "";
  if (!oc) {
    return NextResponse.json(
      {
        error:
          "LAW_API_OC가 설정되지 않았습니다. open.law.go.kr에서 인증값을 발급해 환경변수에 넣으세요. 그전까지는 조문을 직접 등록해 사용합니다.",
      },
      { status: 501 },
    );
  }
  const query = new URL(req.url).searchParams.get("query") ?? "";
  if (!query.trim()) {
    return NextResponse.json({ error: "query가 필요합니다." }, { status: 400 });
  }
  try {
    const hits = await searchLaws(oc, query.trim());
    return NextResponse.json({ hits });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "법령 API 호출 실패" },
      { status: 502 },
    );
  }
}
