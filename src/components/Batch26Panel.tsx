"use client";
import { useRef, useState } from "react";
// sonner 2.0.8 (MIT, https://github.com/emilkowalski/sonner) 버전 고정 — 토스트 알림
import { toast } from "sonner";
import { studyBadges, toastMessage, weeklyReportMarkdown } from "@/lib/batch26";
import type { AppState } from "@/lib/types";

export default function Batch26Panel({ state, today }: { state: AppState; today: string }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [pngBusy, setPngBusy] = useState(false);
  const badges = studyBadges(state, today);
  const earned = badges.filter((b) => b.earned).length;
  async function copyReport() {
    const md = weeklyReportMarkdown(state, today);
    try {
      await navigator.clipboard.writeText(md);
      toast.success(toastMessage("report"));
    } catch {
      toast.error("복사에 실패했습니다. 브라우저 권한을 확인하세요.");
    }
  }
  // 배치 64: html-to-image 1.11.13 (MIT, https://github.com/bubkoo/html-to-image)
  // 버전 고정·의존성 0. 동적 import로 초기 번들에서 분리하고, 실패하면
  // 마크다운 복사로 폴백 안내한다.
  async function savePng() {
    if (!panelRef.current || pngBusy) return;
    setPngBusy(true);
    try {
      const { toPng } = await import("html-to-image");
      const url = await toPng(panelRef.current, { pixelRatio: 2, cacheBust: true });
      const a = document.createElement("a");
      a.href = url;
      a.download = `appraiser-study-weekly-${today}.png`;
      a.click();
      toast.success("주간 리포트 PNG를 저장했습니다.");
    } catch {
      toast.error("PNG 저장에 실패했습니다. 마크다운 복사를 이용해 주세요.");
    } finally {
      setPngBusy(false);
    }
  }
  return (
    <div className="card batch26-panel" ref={panelRef}>
      <div className="section-head">
        <h3>학습 배지 · 주간 리포트</h3>
        <span className="muted">획득 {earned}/{badges.length}</span>
      </div>
      <div className="badge-grid" aria-label="학습 배지">
        {badges.map((b) => (
          <div key={b.id} className={`study-badge${b.earned ? " earned" : ""}`}>
            <strong>{b.label} {b.earned ? <span className="badge good">달성</span> : <span className="badge">미달성</span>}</strong>
            <span>{b.detail}</span>
            <small>{b.progress}</small>
          </div>
        ))}
      </div>
      <p className="muted">배지는 최근 7일 기록 기준입니다. 1차와 2차를 같은 비중으로 봅니다.</p>
      <div className="row">
        <button type="button" className="primary" onClick={() => void copyReport()}>
          주간 리포트 마크다운 복사
        </button>
        <button type="button" className="ghost" disabled={pngBusy} onClick={() => void savePng()}>
          {pngBusy ? "PNG 만드는 중…" : "주간 리포트 PNG 저장"}
        </button>
      </div>
    </div>
  );
}
