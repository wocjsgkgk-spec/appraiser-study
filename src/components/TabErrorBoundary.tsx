"use client";

// react-error-boundary 6.1.7 (MIT, https://github.com/bvaughn/react-error-boundary)
// 버전 고정, 런타임 의존성 0. 탭 하나가 렌더 오류를 내도 화면 전체가
// 죽지 않게 탭 단위로 격리한다(배치 77).
import { ErrorBoundary } from "react-error-boundary";
import type { ReactNode } from "react";

export default function TabErrorBoundary({
  tab,
  children,
}: {
  tab: string;
  children: ReactNode;
}) {
  return (
    <ErrorBoundary
      resetKeys={[tab]}
      fallbackRender={({ resetErrorBoundary }) => (
        <section className="tab-section" aria-label="화면 오류">
          <div className="card" role="alert">
            <h3>이 화면을 표시하다가 오류가 났습니다</h3>
            <p className="muted">
              학습 기록은 이 브라우저에 저장돼 있어 사라지지 않습니다.
              다시 시도하거나 다른 탭으로 이동했다가 돌아오세요.
            </p>
            <button type="button" className="primary" onClick={resetErrorBoundary}>
              다시 시도
            </button>
          </div>
        </section>
      )}
    >
      {children}
    </ErrorBoundary>
  );
}
