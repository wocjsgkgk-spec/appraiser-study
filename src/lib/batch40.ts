/**
 * 배치 40: 디자인/UI·UX 시스템 보완.
 *
 * 외부 사례 검사(2026-12-23, docs/NOTICE.md 기록):
 * - HKUDS/Vibe-Trading(MIT)은 Python 거래 에이전트+React 프론트라
 *   학습 앱에 코드를 복사하지 않고, 연구 워크스페이스의 단계 라벨·
 *   목차식 이동·빈 상태 안내 원칙만 자체 구현한다.
 * - nextlevelbuilder/ui-ux-pro-max-skill(MIT)은 Python/CLI 디자인
 *   인텔리전스 스킬이라 런타임 코드를 넣지 않고, 대비 4.5:1·포커스
 *   표시·모션 축소·텍스트 탄력성·이모지 아이콘 금지 체크리스트를
 *   자체 CSS와 아래 순수 로직으로 반영한다.
 */

export interface StudyStage {
  id: "prepare" | "execute" | "finish";
  label: string;
  detail: string;
  state: "done" | "active" | "todo";
}

/** 오늘 큐 진행을 준비→실행→마무리 단계로 표시한다(합격 예측 아님). */
export function studyStages(done: number, total: number, nextTitle?: string): StudyStage[] {
  const safeTotal = Math.max(0, Math.floor(total));
  const safeDone = Math.min(safeTotal, Math.max(0, Math.floor(done)));
  const activeIndex = safeTotal === 0 ? 0 : safeDone === 0 ? 1 : safeDone >= safeTotal ? 2 : 1;
  const labels: [StudyStage["id"], string, string][] = [
    ["prepare", "준비", safeTotal === 0 ? "오늘 큐를 확인하세요" : `오늘 큐 ${safeTotal}개`],
    ["execute", "실행", nextTitle ? `다음: ${nextTitle}` : safeDone > 0 ? `${safeDone}개 완료` : "첫 항목부터 시작"],
    ["finish", "마무리", safeTotal > 0 && safeDone >= safeTotal ? "오늘 큐 완료" : "복습·백업으로 정리"],
  ];
  return labels.map(([id, label, detail], i) => ({
    id,
    label,
    detail,
    state: safeTotal > 0 && safeDone >= safeTotal && i < 2 ? "done" : i < activeIndex ? "done" : i === activeIndex ? "active" : "todo",
  }));
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** #rrggbb 색상 쌍의 WCAG 대비율. 잘못된 입력은 0. */
export function contrastRatio(a: string, b: string): number {
  const parse = (hex: string): [number, number, number] | null => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb) return 0;
  const lum = ([r, g, bl]: [number, number, number]) =>
    0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(bl);
  const [hi, lo] = [lum(pa), lum(pb)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** 헤더 아이콘은 이모지·글리프 대신 인라인 SVG 경로를 쓴다. */
export const HEADER_ICONS = {
  search: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12ZM20 20l-3.8-3.8",
  densityComfortable: "M4 6h16M4 12h16M4 18h10",
  densityCompact: "M4 5h16M4 9h16M4 13h16M4 17h16M4 21h10",
  themeSystem: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 3v18",
  themeLight: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  themeDark: "M20 13.5A8.5 8.5 0 1 1 10.5 4a7 7 0 0 0 9.5 9.5Z",
  drag: "M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01",
} as const;
