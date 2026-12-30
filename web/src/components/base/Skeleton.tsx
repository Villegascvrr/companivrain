import React from "react";

// The shape of what is coming while it loads, so the page does not jump when it does.
export const Skeleton: React.FC<{ lines?: number; title?: boolean; page?: boolean }> = ({ lines = 6, title = true, page }) => {
  const body = (
    <div className="skeleton" aria-busy="true" aria-label="Loading">
      {title && <div className="sk sk-t" />}
      {Array.from({ length: lines }, (_, i) => <div key={i} className="sk" style={{ width: `${92 - ((i * 17) % 35)}%` }} />)}
    </div>
  );
  return page ? <div className="page">{body}</div> : body;
};
