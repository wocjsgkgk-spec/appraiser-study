import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, authBlock } from "@/lib/auth";
import {
  MAX_SYNC_BYTES,
  hasSyncConflict,
  normalizeSupabaseUrl,
  parseSyncRow,
  syncWriteMode,
  validateSyncPayload,
} from "@/lib/sync";
import { fetchWithTimeout, FETCH_TIMEOUTS } from "@/lib/batch77";

/**
 * 기기 간 동기화: AppState 전체를 Supabase 테이블 appraiser_state의
 * id='main' 행 하나에 저장한다. 서비스롤 키는 서버에서만 쓰고
 * 응답에 절대 포함하지 않는다. 설정 순서는 docs/supabase-schema.sql 참조.
 */

const SETUP_HINT =
  "동기화가 설정되지 않았습니다. Supabase 프로젝트를 만들고 docs/supabase-schema.sql을 실행한 뒤, 환경변수 SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY를 등록하세요. 그전까지는 JSON 백업으로 옮길 수 있습니다.";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function supabaseConfig(): { url: string; key: string } | null {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL);
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!url || !key) return null;
  return { url, key };
}

function headers(key: string): Record<string, string> {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
}

async function fetchRow(cfg: { url: string; key: string }) {
  const res = await fetchWithTimeout(
    `${cfg.url}/rest/v1/appraiser_state?id=eq.main&select=state,updated_at`,
    { headers: headers(cfg.key), cache: "no-store" }, FETCH_TIMEOUTS.serverExternal,
  );
  if (!res.ok) {
    // 응답 본문은 그대로 내보내지 않는다(내부 정보 노출 방지). 상태 코드만 안내한다.
    throw new Error(
      res.status === 404
        ? "Supabase에 appraiser_state 테이블이 없습니다. docs/supabase-schema.sql을 SQL Editor에서 실행하세요."
        : `Supabase 조회 실패 (HTTP ${res.status}). SUPABASE_URL과 서비스롤 키를 확인하세요.`,
    );
  }
  return parseSyncRow(await res.json());
}

export async function GET() {
  const store = await cookies();
  const block = authBlock(store.get(AUTH_COOKIE)?.value);
  if (block) {
    return json({ error: block.error }, block.status);
  }
  const cfg = supabaseConfig();
  if (!cfg) return json({ error: SETUP_HINT }, 501);
  try {
    const row = await fetchRow(cfg);
    if (!row) return json({ exists: false, updatedAt: null });
    return json({ exists: true, state: row.state, updatedAt: row.updatedAt });
  } catch (e) {
    return json(
      { error: e instanceof Error ? e.message : "동기화 조회 실패" },
      502,
    );
  }
}

export async function PUT(req: Request) {
  const store = await cookies();
  const block = authBlock(store.get(AUTH_COOKIE)?.value);
  if (block) {
    return json({ error: block.error }, block.status);
  }
  const cfg = supabaseConfig();
  if (!cfg) return json({ error: SETUP_HINT }, 501);

  const raw = await req.text().catch(() => "");
  if (new TextEncoder().encode(raw).length > MAX_SYNC_BYTES + 100_000) {
    return json({ error: "동기화 데이터가 너무 큽니다. JSON 백업으로 옮기세요." }, 413);
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "JSON 형식이 아닙니다." }, 400);
  }
  const validated = validateSyncPayload(body);
  if (!validated.ok) return json({ error: validated.error }, 400);
  const { state, baseUpdatedAt, force } = validated.upload;

  try {
    if (!force) {
      const current = await fetchRow(cfg);
      if (current && hasSyncConflict(current.updatedAt, baseUpdatedAt)) {
        return json(
          {
            error:
              "다른 기기가 먼저 업로드했습니다. 서버 데이터를 먼저 다운로드하거나, 확인 후 덮어쓰세요.",
            conflict: true,
            serverUpdatedAt: current.updatedAt,
          },
          409,
        );
      }
    }
    const now = new Date().toISOString();
    // 배치 68: base가 있으면 조건부 PATCH로 원자적으로 검사한다.
    // 조회 후 무조건 upsert하면 동시 업로드 둘 다 검사를 통과한다.
    // 배치 74: base가 없는 첫 업로드는 insert-only로 쓴다. 조회와
    // 쓰기 사이에 다른 기기가 먼저 넣으면 PK 충돌(409)이 나고,
    // 그 행을 덮지 않고 충돌로 답한다.
    const mode = syncWriteMode(force, baseUpdatedAt);
    const conditional = mode === "conditional-patch";
    const res = conditional
      ? await fetchWithTimeout(
          `${cfg.url}/rest/v1/appraiser_state?id=eq.main&updated_at=eq.${encodeURIComponent(baseUpdatedAt as string)}`,
          {
            method: "PATCH",
            headers: { ...headers(cfg.key), Prefer: "return=representation" },
            body: JSON.stringify({ state, updated_at: now }),
            cache: "no-store",
          }, FETCH_TIMEOUTS.serverExternal,
        )
      : mode === "insert-only"
        ? await fetchWithTimeout(`${cfg.url}/rest/v1/appraiser_state`, {
            method: "POST",
            headers: { ...headers(cfg.key), Prefer: "return=representation" },
            body: JSON.stringify({ id: "main", state, updated_at: now }),
            cache: "no-store",
          }, FETCH_TIMEOUTS.serverExternal)
        : await fetchWithTimeout(`${cfg.url}/rest/v1/appraiser_state?on_conflict=id`, {
            method: "POST",
            headers: {
              ...headers(cfg.key),
              Prefer: "resolution=merge-duplicates,return=representation",
            },
            body: JSON.stringify({ id: "main", state, updated_at: now }),
            cache: "no-store",
          }, FETCH_TIMEOUTS.serverExternal);
    if (mode === "insert-only" && res.status === 409) {
      const current = await fetchRow(cfg).catch(() => null);
      return json(
        {
          error:
            "다른 기기가 먼저 업로드했습니다. 서버 데이터를 먼저 다운로드하거나, 확인 후 덮어쓰세요.",
          conflict: true,
          serverUpdatedAt: current?.updatedAt ?? null,
        },
        409,
      );
    }
    if (conditional && res.ok) {
      const rows = await res.json().catch(() => null);
      if (!Array.isArray(rows) || rows.length === 0) {
        const current = await fetchRow(cfg).catch(() => null);
        return json(
          {
            error:
              "다른 기기가 먼저 업로드했습니다. 서버 데이터를 먼저 다운로드하거나, 확인 후 덮어쓰세요.",
            conflict: true,
            serverUpdatedAt: current?.updatedAt ?? null,
          },
          409,
        );
      }
      const saved = parseSyncRow(rows);
      return json({ ok: true, updatedAt: saved?.updatedAt || now });
    }
    if (!res.ok) {
      return json(
        {
          error:
            res.status === 404
              ? "Supabase에 appraiser_state 테이블이 없습니다. docs/supabase-schema.sql을 SQL Editor에서 실행하세요."
              : `Supabase 저장 실패 (HTTP ${res.status}). SUPABASE_URL과 서비스롤 키를 확인하세요.`,
        },
        502,
      );
    }
    const saved = parseSyncRow(await res.json().catch(() => null));
    return json({ ok: true, updatedAt: saved?.updatedAt || now });
  } catch (e) {
    return json(
      { error: e instanceof Error ? e.message : "동기화 저장 실패" },
      502,
    );
  }
}
