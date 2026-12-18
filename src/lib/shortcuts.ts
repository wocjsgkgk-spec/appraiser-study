/**
 * 키보드 단축키 정의. 실제 바인딩은 tinykeys 4.0.1
 * (MIT, https://github.com/jamiebuilds/tinykeys, 버전 고정)이 맡고,
 * 여기서는 어떤 키가 어느 탭으로 가는지만 순수하게 정의한다.
 * 입력칸에 타이핑 중일 때는 tinykeys 기본 필터가 단축키를 무시한다.
 */

export const TAB_ORDER = [
  "today",
  "quiz",
  "essay",
  "calc",
  "cards",
  "law",
  "tutor",
  "stats",
  "backup",
] as const;

export type ShortcutTab = (typeof TAB_ORDER)[number];

/** Alt+1 ~ Alt+9 → 탭 순서대로 이동 */
export function shortcutBindings(
  go: (tab: ShortcutTab) => void,
): Record<string, (event: KeyboardEvent) => void> {
  const bindings: Record<string, (event: KeyboardEvent) => void> = {};
  TAB_ORDER.forEach((tab, i) => {
    bindings[`Alt+${i + 1}`] = (event) => {
      event.preventDefault();
      go(tab);
    };
  });
  return bindings;
}

export const SHORTCUT_HINT = "단축키: Alt+1~9로 탭 이동 (오늘·1차·2차·계산·카드·법령·튜터·성적·백업)";
