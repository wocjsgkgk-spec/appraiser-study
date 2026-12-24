// 배치 46 순수 로직: 공개 자료 팩 확인일 최신성.
// 팩 제목이 고정 확인일만 보여 최신 수집분을 오래된 팩처럼 표시하던 결함을
// 막기 위해, 조문·출처에 실제로 기록된 확인일 중 가장 최근 날짜를 계산한다.

export interface CheckedAtLike {
  checkedAt?: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 기록된 확인일 중 가장 최근 날짜. 유효한 날짜가 없으면 빈 문자열. */
export function latestCheckedAt(
  statutes: CheckedAtLike[],
  sources: CheckedAtLike[] = [],
): string {
  let latest = "";
  for (const item of [...statutes, ...sources]) {
    const value = item.checkedAt ?? "";
    if (DATE_RE.test(value) && value > latest) latest = value;
  }
  return latest;
}

/** 확인일별 조문 수(오래된 날짜부터). 확인일이 없는 조문은 세지 않는다. */
export function checkedAtCounts(
  statutes: CheckedAtLike[],
): { checkedAt: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of statutes) {
    const value = s.checkedAt ?? "";
    if (!DATE_RE.test(value)) continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([checkedAt, count]) => ({ checkedAt, count }));
}
