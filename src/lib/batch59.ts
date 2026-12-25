/**
 * 배치 59: 관련 자격 기출 구분 + 법령 탭 지연 렌더링 판정.
 * 관련 자격 기출(source="related")은 감정평가사 기출과 섞지 않는다.
 * 법령 그룹은 열렸을 때만 조문 카드를 렌더링해 DOM을 줄인다.
 */

export const LAW_GROUP_PAGE = 30;

/** 법령 그룹이 펼쳐져 조문을 렌더링해야 하는지 판정한다. */
export function isLawGroupOpen(args: {
  lawName: string;
  openGroups: ReadonlySet<string>;
  searching: boolean;
  itemIds: readonly string[];
  focusId: string | null;
}): boolean {
  if (args.searching) return true;
  if (args.focusId && args.itemIds.includes(args.focusId)) return true;
  return args.openGroups.has(args.lawName);
}

/** 열린 그룹에서 실제로 렌더링할 조문 수(검색 시 상한 + 더 보기). */
export function lawGroupRenderCount(
  total: number,
  shown: number | undefined,
): number {
  if (total <= 0) return 0;
  const want = shown ?? LAW_GROUP_PAGE;
  return Math.min(total, Math.max(LAW_GROUP_PAGE, want));
}
