/**
 * 배치 31: 감사 결함 수정 순수 로직.
 * - 다중 탭 저장 신호: 오래된 탭이 다른 탭의 최신 기록을 덮지 않게 한다.
 * - 모바일 독 활성 탭 스크롤 위치 계산.
 * - 백업 정규화 수치 범위(비현실적 큰 값·범위 밖 FSRS 상태 차단).
 */

export const SAVE_PING_KEY = "appraiser-study-save-ping-v1";

export interface SavePing {
  tabId: string;
  at: number;
}

export function serializeSavePing(ping: SavePing): string {
  return JSON.stringify(ping);
}

export function parseSavePing(raw: string | null): SavePing | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const { tabId, at } = data as Record<string, unknown>;
    if (typeof tabId !== "string" || !tabId || tabId.length > 100) return null;
    if (typeof at !== "number" || !Number.isFinite(at) || at <= 0) return null;
    return { tabId, at };
  } catch {
    return null;
  }
}

/**
 * 다른 탭이 저장했는지 판정한다.
 * - 자기 탭의 신호는 무시한다.
 * - 이미 본 신호(lastSeenRaw와 같은 원문)는 다시 처리하지 않는다.
 * - 앱을 연 시점(baselineAt) 이전 신호는 이미 초기 로드에 반영돼 있어 무시한다.
 */
export function isForeignSavePing(
  raw: string | null,
  ownTabId: string,
  lastSeenRaw: string | null,
  baselineAt: number,
): boolean {
  if (!raw || raw === lastSeenRaw) return false;
  const ping = parseSavePing(raw);
  if (!ping) return false;
  if (ping.tabId === ownTabId) return false;
  return ping.at >= baselineAt;
}

/** 입력 중이면 자동 재로딩 대신 배너로 알린다(쓰던 내용 보호). */
export function foreignSaveAction(typing: boolean): "reload" | "banner" {
  return typing ? "banner" : "reload";
}

/**
 * 모바일 독에서 활성 탭이 가운데 오도록 독 자체의 scrollLeft를 계산한다.
 * scrollIntoView는 페이지 스크롤까지 건드리고 타이밍에 따라 소실돼,
 * 컨테이너 스크롤만 직접 맞춘다.
 */
export function dockScrollLeft(
  containerClientWidth: number,
  containerScrollWidth: number,
  activeOffsetLeft: number,
  activeWidth: number,
): number {
  const max = Math.max(0, containerScrollWidth - containerClientWidth);
  const centered = activeOffsetLeft + activeWidth / 2 - containerClientWidth / 2;
  return Math.min(max, Math.max(0, Math.round(centered)));
}

/** 유한한 수를 [min, max] 범위로 자른다. 깨진 값은 fallback. */
export function clampNumber(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v)
    ? Math.min(max, Math.max(min, v))
    : fallback;
}
