import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, authBlock } from "@/lib/auth";
import { fetchLawArticles, isValidLawId, searchLaws } from "@/lib/law";

/**
 * GET /api/law?query=감정평가 — 국가법령정보 검색.
 * GET /api/law?lawId=123456 — 해당 법령 조문 목록 (lawService 상세).
 * LAW_API_OC 필요, 인증 필요.
 */
export async function GET(req: Request) {
  const store = await cookies();
  const block = authBlock(store.get(AUTH_COOKIE)?.value);
  if (block) {
    return NextResponse.json({ error: block.error }, { status: block.status });
  }
  const oc = (process.env.LAW_API_OC ?? "").trim();
  if (!oc) {
    return NextResponse.json(
      {
        error:
          "LAW_API_OC가 설정되지 않았습니다. open.law.go.kr에서 인증값을 발급해 환경변수에 넣으세요. 그전까지는 조문을 직접 등록해 사용합니다.",
      },
      { status: 501 },
    );
  }
  const params = new URL(req.url).searchParams;
  const lawId = params.get("lawId") ?? "";
  try {
    if (lawId) {
      if (!isValidLawId(lawId)) {
        return NextResponse.json(
          { error: "lawId 형식이 올바르지 않습니다." },
          { status: 400 },
        );
      }
      const articles = await fetchLawArticles(oc, lawId);
      return NextResponse.json({ articles });
    }
    const query = params.get("query") ?? "";
    if (!query.trim()) {
      return NextResponse.json({ error: "query가 필요합니다." }, { status: 400 });
    }
    if (query.length > 200) {
      return NextResponse.json({ error: "검색어가 너무 깁니다." }, { status: 400 });
    }
    const hits = await searchLaws(oc, query.trim());
    return NextResponse.json({ hits });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "법령 API 호출 실패" },
      { status: 502 },
    );
  }
}
