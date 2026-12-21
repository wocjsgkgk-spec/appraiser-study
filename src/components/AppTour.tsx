"use client";

// driver.js 1.14.0 (MIT, https://github.com/nilbuild/driver.js) 버전 고정
// 처음 사용 안내 투어. 헤더 버튼으로 언제든 다시 볼 수 있다.
import { useCallback } from "react";
import { driver } from "driver.js";
import "driver.js/dist/driver.css";
import { TOUR_SEEN_KEY, TOUR_STEPS } from "@/lib/batch25";

export function startAppTour() {
  const steps = TOUR_STEPS.filter((s) => document.querySelector(s.selector));
  if (steps.length === 0) return;
  const tour = driver({
    showProgress: true,
    nextBtnText: "다음",
    prevBtnText: "이전",
    doneBtnText: "마치기",
    progressText: "{{current}} / {{total}}",
    onDestroyed: () => {
      try { localStorage.setItem(TOUR_SEEN_KEY, "1"); } catch { /* 무시 */ }
    },
    steps: steps.map((s) => ({
      element: s.selector,
      popover: { title: s.title, description: s.description },
    })),
  });
  tour.drive();
}

export default function AppTourButton() {
  const onClick = useCallback(() => startAppTour(), []);
  return (
    <button type="button" className="ghost" onClick={onClick} aria-label="처음 사용 안내 다시 보기">
      안내
    </button>
  );
}
