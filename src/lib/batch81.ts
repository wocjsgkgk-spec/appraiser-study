// 배치 81: 데이터 안전·용량·초안 가드 순수 로직.
// 감사에서 재현된 결함을 컴포넌트 밖에서 테스트 가능하게 분리한다.

/** IndexedDB 값 분류: 값이 있으나 문자열이 아니면 손상으로 본다. */
export function classifyStoredValue(
  value: unknown,
): { status: "empty" } | { status: "error" } | { status: "value"; raw: string } {
  if (value === null || value === undefined || value === "") return { status: "empty" };
  if (typeof value === "string") return { status: "value", raw: value };
  return { status: "error" };
}

/** 상태 교체 뒤 남는 고아 자필 원본(새 상태에 없는 문항) 목록. */
export function orphanHandwrittenIds(
  entries: { essayId: string }[],
  essayIds: Iterable<string>,
): string[] {
  const keep = new Set(essayIds);
  return entries.map((e) => e.essayId).filter((id) => !keep.has(id));
}

/** CSV 가져오기: 기존 항목뿐 아니라 같은 파일 안 중복도 한 번만 넣는다. */
export function dedupeWithinFile<T>(
  items: T[],
  keyOf: (item: T) => string,
  existing: Iterable<string>,
): T[] {
  const seen = new Set(existing);
  const fresh: T[] = [];
  for (const item of items) {
    const key = keyOf(item);
    if (seen.has(key)) continue;
    seen.add(key);
    fresh.push(item);
  }
  return fresh;
}

export const BACKUP_IMPORT_LIMIT_BYTES = 20 * 1024 * 1024;

/** 내보내기 크기 경고: 가져오기 상한에 가까우면 미리 알린다. */
export function backupSizeWarning(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (bytes > BACKUP_IMPORT_LIMIT_BYTES) {
    return ` 백업 파일이 ${mb.toFixed(1)}MB로 가져오기 상한 20MB를 넘어, 이 파일로는 되돌릴 수 없습니다. 기록을 정리하거나 ZIP 안 CSV로 보관하세요.`;
  }
  if (bytes > BACKUP_IMPORT_LIMIT_BYTES * 0.8) {
    return ` 백업 파일이 ${mb.toFixed(1)}MB로 가져오기 상한 20MB에 가까워지고 있습니다.`;
  }
  return "";
}

const MAX_DRAFT_VALUE_CHARS = 8_000_000;

/** 봉투에서 크기 초과로 빠지는 초안 키 목록(조용한 누락 방지). */
export function omittedDraftKeys(
  drafts: Record<string, string | null | undefined>,
  keys: readonly string[],
): string[] {
  return keys.filter((key) => {
    const value = drafts[key];
    return typeof value === "string" && value.length > MAX_DRAFT_VALUE_CHARS;
  });
}

/**
 * 초안 삭제 가드: 저장소에 있는 초안이 내가 아는 것보다 새로우면
 * 다른 탭이 쓴 것이므로 지우지 않는다.
 */
export function shouldClearDraft(
  storedSavedAt: string | number | null | undefined,
  knownSavedAt: string | number | null | undefined,
): boolean {
  if (storedSavedAt === null || storedSavedAt === undefined || storedSavedAt === "") return true;
  if (knownSavedAt === null || knownSavedAt === undefined || knownSavedAt === "") return false;
  const stored = typeof storedSavedAt === "number" ? storedSavedAt : Date.parse(storedSavedAt);
  const known = typeof knownSavedAt === "number" ? knownSavedAt : Date.parse(knownSavedAt);
  if (!Number.isFinite(stored) || !Number.isFinite(known)) return storedSavedAt === knownSavedAt;
  return stored <= known;
}

/**
 * 툼스톤 합집합 상한: 한쪽만 남기지 않도록 양쪽 최신 끝에서
 * 번갈아 취한다. 상한 이하이면 순서 그대로 합집합이다.
 */
export function mergeTombstones(
  remote: string[] | undefined,
  local: string[] | undefined,
  cap: number,
): string[] {
  const union = [...new Set([...(remote ?? []), ...(local ?? [])])];
  if (union.length <= cap) return union;
  const kept = new Set<string>();
  const sides = [remote ?? [], local ?? []];
  let i = 0;
  while (kept.size < cap) {
    let progressed = false;
    for (const side of sides) {
      const value = side[side.length - 1 - i];
      if (value !== undefined && !kept.has(value)) {
        kept.add(value);
        progressed = true;
        if (kept.size >= cap) break;
      }
    }
    if (!progressed && i > Math.max(...sides.map((s) => s.length))) break;
    i += 1;
  }
  return union.filter((v) => kept.has(v));
}
