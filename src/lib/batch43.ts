// 배치 43: 팩 분포 점검을 과목별로 묶어 다음 수집 우선순위를 보여준다.
// 순수 로직만 둔다. 법령 탭 팩 카드 안 접이식 점검 표시와 테스트가 쓴다.

export interface ThinUnitGroup {
  subject: string;
  units: string[];
}

/** "과목/단원" 목록을 과목별로 묶는다(입력 순서 유지, 단원명만 남긴다). */
export function thinUnitsBySubject(thinUnits: string[]): ThinUnitGroup[] {
  const groups = new Map<string, string[]>();
  for (const key of thinUnits) {
    const slash = key.indexOf("/");
    const subject = slash >= 0 ? key.slice(0, slash) : key;
    const unit = slash >= 0 ? key.slice(slash + 1) : key;
    const list = groups.get(subject) ?? [];
    list.push(unit);
    groups.set(subject, list);
  }
  return [...groups.entries()].map(([subject, units]) => ({ subject, units }));
}

/** 정답 위치 분포에서 가장 몰린 번호와 가장 적은 번호를 찾는다. */
export function answerPositionExtremes(counts: number[]): {
  most: number;
  mostCount: number;
  least: number;
  leastCount: number;
} {
  let most = 0;
  let least = 0;
  counts.forEach((n, i) => {
    if (n > counts[most]) most = i;
    if (n < counts[least]) least = i;
  });
  return {
    most: most + 1,
    mostCount: counts[most] ?? 0,
    least: least + 1,
    leastCount: counts[least] ?? 0,
  };
}
