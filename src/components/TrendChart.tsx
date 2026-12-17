"use client";
// leeoniya/uPlot 1.6.32 (MIT) — 출처 docs/NOTICE.md
import { useEffect, useRef } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";

export interface TrendPoint { date: string; attempts: number; accuracy: number | null }

/** 최근 학습 추세(풀이 수·정답률) 캔버스 차트. 아래 표가 스크린리더 대체다. */
export default function TrendChart({ points }: { points: TrendPoint[] }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || points.length === 0) return;
    const xs = points.map((p) => new Date(`${p.date}T00:00:00`).getTime() / 1000);
    const data: uPlot.AlignedData = [
      xs,
      points.map((p) => p.attempts),
      points.map((p) => p.accuracy),
    ];
    const chart = new uPlot(
      {
        width: Math.max(280, host.clientWidth || 640),
        height: 220,
        legend: { show: true },
        scales: { x: { time: true }, y: { range: [0, 100] } },
        axes: [{}, { label: "정답률 %" }],
        series: [
          {},
          { label: "풀이 수", stroke: "#3d9a71", width: 2, points: { show: true } },
          { label: "정답률 %", stroke: "#b8860b", width: 2, points: { show: true }, spanGaps: true },
        ],
      },
      data,
      host,
    );
    const onResize = () => chart.setSize({ width: Math.max(280, host.clientWidth || 640), height: 220 });
    window.addEventListener("resize", onResize);
    return () => { window.removeEventListener("resize", onResize); chart.destroy(); };
  }, [points]);

  return (
    <div>
      <div ref={hostRef} className="trend-chart" role="img" aria-label="최근 28일 풀이 수와 정답률 추세 그래프" />
      <details>
        <summary>추세 데이터 표로 보기</summary>
        <table>
          <thead><tr><th>날짜</th><th>풀이</th><th>정답률</th></tr></thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.date}><td>{p.date}</td><td>{p.attempts}</td><td>{p.accuracy === null ? "-" : `${p.accuracy}%`}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
