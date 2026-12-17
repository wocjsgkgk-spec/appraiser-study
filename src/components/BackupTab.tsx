"use client";

import { useRef, useState } from "react";
import { exportState, parseImportedState } from "@/lib/store";
import { summarizeUsage } from "@/lib/usage";
import type { AppState } from "@/lib/types";
import type { Updater } from "./shared";

export default function BackupTab({
  state,
  update,
  limits,
}: {
  state: AppState;
  update: Updater;
  limits: { dailyCallLimit: number; monthlyTokenLimit: number };
}) {
  const [message, setMessage] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const usage = summarizeUsage(state.usage, new Date(), limits);

  function download() {
    const blob = new Blob([exportState(state)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `appraiser-study-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage("백업 파일을 내려받았습니다. 안전한 곳에 보관하세요.");
  }

  async function importFile(file: File) {
    try {
      const text = await file.text();
      const imported = parseImportedState(text);
      update(() => imported);
      setMessage("백업을 가져왔습니다. 기존 데이터는 가져온 데이터로 교체됐습니다.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "가져오기에 실패했습니다.");
    }
  }

  return (
    <section>
      <h2>백업·사용량</h2>

      <div className="card">
        <h3>AI 채점 사용량</h3>
        <table>
          <tbody>
            <tr>
              <td>오늘 호출</td>
              <td>{usage.todayCalls}회 (무료 한도 추정 {usage.dailyCallLimit}회/일, 남은 추정 {usage.remainingTodayCalls}회)</td>
            </tr>
            <tr>
              <td>이번 달 호출</td>
              <td>{usage.monthCalls}회</td>
            </tr>
            <tr>
              <td>이번 달 토큰</td>
              <td>
                {usage.monthTokens.toLocaleString()} (무료 한도 추정{" "}
                {usage.monthlyTokenLimit.toLocaleString()}, 남은 추정{" "}
                {usage.remainingMonthTokens.toLocaleString()})
              </td>
            </tr>
          </tbody>
        </table>
        <p className="muted">
          한도는 제공자 정책에 따라 달라지는 추정값입니다. 환경변수
          AI_FREE_DAILY_CALL_LIMIT, AI_FREE_MONTHLY_TOKEN_LIMIT로 조정할 수 있습니다.
          규칙 기반 자가 채점은 토큰을 쓰지 않습니다.
        </p>
        {state.usage.length > 0 && (
          <table>
            <thead>
              <tr><th>시각</th><th>제공자</th><th>입력 토큰</th><th>출력 토큰</th></tr>
            </thead>
            <tbody>
              {[...state.usage].reverse().slice(0, 10).map((u) => (
                <tr key={u.id}>
                  <td>{new Date(u.at).toLocaleString("ko-KR")}</td>
                  <td>{u.provider}</td>
                  <td>{u.tokensIn.toLocaleString()}</td>
                  <td>{u.tokensOut.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h3>데이터 백업 (JSON)</h3>
        <p className="muted">
          데이터는 이 브라우저의 localStorage에 저장됩니다. 브라우저를 바꾸거나
          기록을 지우면 사라지므로 주기적으로 내보내 보관하세요.
          문제 {state.questions.length}개 · 풀이 {state.attempts.length}건 ·
          카드 {state.cards.length}장 · 답안 {state.answers.length}건 ·
          조문 {state.statutes.length}개
        </p>
        <div className="row">
          <button className="primary" onClick={download}>JSON 내보내기</button>
          <button className="ghost" onClick={() => fileRef.current?.click()}>
            JSON 가져오기 (기존 데이터 교체)
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
              e.target.value = "";
            }}
          />
        </div>
        {message && <div className="banner">{message}</div>}
      </div>

      <div className="card">
        <h3>저장 방식 안내</h3>
        <p className="muted">
          MVP는 localStorage 저장 + JSON 백업입니다. 기기 간 동기화가 필요해지면
          후속 단계에서 Supabase(별도 프로젝트, RLS로 소유자만 접근)로 옮기는
          계획을 README에 적어 두었습니다.
        </p>
      </div>
    </section>
  );
}
