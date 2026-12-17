"use client";

import { useRef, useState } from "react";
import { cardsToTsv, exportState, parseImportedState } from "@/lib/store";

const SNAPSHOT_KEY = "appraiser-study-pre-import-snapshot-v1";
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
  const [hasSnapshot, setHasSnapshot] = useState(
    () => typeof window !== "undefined" && !!localStorage.getItem(SNAPSHOT_KEY),
  );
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
      const summary = `문제 ${imported.questions.length}개 · 답안 ${imported.answers.length}건 · 카드 ${imported.cards.length}장 · 조문 ${imported.statutes.length}개`;
      if (
        !window.confirm(
          `가져올 백업: ${summary}\n기존 데이터는 이 백업으로 교체됩니다. 교체 전 상태는 따로 보관해 되돌릴 수 있습니다. 계속할까요?`,
        )
      ) {
        setMessage("가져오기를 취소했습니다.");
        return;
      }
      try {
        localStorage.setItem(SNAPSHOT_KEY, exportState(state));
      } catch { /* 보관 실패 시에도 가져오기는 진행 */ }
      update(() => imported);
      setHasSnapshot(true);
      setMessage("백업을 가져왔습니다. 기존 데이터는 가져온 데이터로 교체됐고, 교체 전 상태로 되돌릴 수 있습니다.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "가져오기에 실패했습니다.");
    }
  }

  function restoreSnapshot() {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return;
    if (!window.confirm("가져오기 전 상태로 되돌릴까요? 지금 데이터는 교체됩니다.")) return;
    try {
      const snapshot = parseImportedState(raw);
      try {
        localStorage.setItem(SNAPSHOT_KEY, exportState(state));
      } catch { /* 무시 */ }
      update(() => snapshot);
      setMessage("가져오기 전 상태로 되돌렸습니다. 다시 누르면 방금 상태로 돌아갑니다.");
    } catch {
      setMessage("보관된 이전 상태를 읽지 못했습니다.");
    }
  }

  function downloadTsv() {
    const blob = new Blob([cardsToTsv(state.cards)], { type: "text/tab-separated-values" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `appraiser-study-cards-${new Date().toISOString().slice(0, 10)}.tsv`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage("암기 카드를 TSV로 내려받았습니다. Anki 등에서 앞면/뒷면/종류 열로 가져올 수 있습니다.");
  }

  return (
    <section className="tab-section">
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
          <br />
          자필 답안 파일(PDF·이미지) 본문은 저장되지 않으므로 이 백업에도
          포함되지 않습니다. 파일 메타데이터·페이지 첨삭 메모·채점 텍스트만
          백업되며, 원본 파일은 따로 보관하세요.
        </p>
        <div className="row">
          <button className="primary" onClick={download}>JSON 내보내기</button>
          <button className="ghost" onClick={() => fileRef.current?.click()}>
            JSON 가져오기 (기존 데이터 교체)
          </button>
          {hasSnapshot && (
            <button className="ghost" onClick={restoreSnapshot}>
              가져오기 전 상태로 되돌리기
            </button>
          )}
          <button className="ghost" onClick={downloadTsv} disabled={state.cards.length === 0}>
            암기 카드 TSV 내보내기 (Anki용)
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
        {message && <div className="banner" role="status">{message}</div>}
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
