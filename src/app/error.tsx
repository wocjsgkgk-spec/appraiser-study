"use client";

/** 배치 78: 전역 오류 화면. 헤더·팔레트 등 탭 밖 오류에서도 복구 경로를 준다. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main>
      <div className="card" role="alert">
        <h2>화면을 여는 중 오류가 발생했습니다</h2>
        <p className="muted">
          학습 기록은 이 브라우저 저장소에 그대로 있습니다. 다시 시도하거나
          새로고침하세요. 계속되면 백업·사용량 탭에서 JSON 백업을 먼저 내보내세요.
        </p>
        <button type="button" className="primary" onClick={reset}>다시 시도</button>{" "}
        <button type="button" className="ghost" onClick={() => window.location.reload()}>새로고침</button>
      </div>
    </main>
  );
}
