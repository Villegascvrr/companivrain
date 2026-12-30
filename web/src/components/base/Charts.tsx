import React, { useEffect, useRef, useState } from "react";

// Charts without a library: stacked columns, horizontal bars and lines. Thin marks, 4 px of rounding at the end of the data,
// a gap of 2 px between parts, a grid of one line, a legend with two series or more, a tooltip, and the same numbers in a
// table for whoever cannot use the colour or the mouse.

export type Series = { name: string; color: string };

const useWidth = () => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
};

// The top of the axis, rounded: 1, 2, 5, 10, 15, 20, 30, 50...
const niceMax = (v: number) => {
  // Its half is on the axis too, so it has to be a round number.
  if (v <= 4) return v <= 2 ? 2 : 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return (p === 1 ? [6, 8, 10] : [1, 2, 3, 4, 5, 6, 8, 10]).map((m) => m * p).find((x) => x >= v) ?? 10 * p;
};

const figure = (n: number) => n.toLocaleString("en-GB", { useGrouping: "always", maximumFractionDigits: 1 } as unknown as Intl.NumberFormatOptions);

export const Legend: React.FC<{ series: Series[] }> = ({ series }) =>
  series.length < 2 ? null : (
    <div className="g-legend">
      {series.map((s) => (
        <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>
      ))}
    </div>
  );

type Tip = { x: number; y: number; title: string; rows: { name: string; value: string; color?: string }[] } | null;
const TipView: React.FC<{ g: Tip }> = ({ g }) =>
  g ? (
    <div className="g-tip" style={{ left: g.x, top: g.y }} role="status">
      <div className="g-tip-t">{g.title}</div>
      {g.rows.map((f) => (
        <div key={f.name} className="g-tip-row">
          {f.color && <i style={{ background: f.color }} />}<b>{f.value}</b> <span>{f.name}</span>
        </div>
      ))}
    </div>
  ) : null;

// Stacked columns, one for each day or week. The whole height of a column shows its numbers.
export const Columns: React.FC<{ data: { label: string; short: string; title: string; values: number[] }[]; series: Series[]; height?: number }> = ({ data, series, height = 200 }) => {
  const [ref, w] = useWidth();
  const [g, setG] = useState<Tip>(null);
  const [active, setActive] = useState<number | null>(null);
  const bottom = 22;
  const top = 8;
  const total = (v: number[]) => v.reduce((s, x) => s + x, 0);
  const max = niceMax(Math.max(1, ...data.map((d) => total(d.values))));
  const left = Math.max(28, figure(max).length * 6 + 8); // room for the longest number of the axis
  const width = Math.max(0, w - left - 4);
  const slot = data.length ? width / data.length : 0;
  const bar = Math.max(3, Math.min(24, slot * 0.62));
  const plot = height - bottom - top;
  const y = (v: number) => top + plot - (v / max) * plot;
  // Labels that do not step on each other: one of every few, and always the last.
  const every = Math.max(1, Math.ceil(48 / Math.max(1, slot)));
  const show = (i: number) => i === data.length - 1 || (data.length - 1 - i) % every === 0;
  const hover = (i: number, cx: number) => {
    setActive(i);
    const d = data[i];
    setG({ x: Math.min(Math.max(cx + 10, 0), Math.max(0, w - 170)), y: 4, title: d.title, rows: series.map((s, k) => ({ name: s.name, value: figure(d.values[k]), color: s.color })) });
  };
  return (
    <div className="g-box" ref={ref} onMouseLeave={() => { setG(null); setActive(null); }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={`Columns: ${series.map((s) => s.name).join(", ")}`}>
          {[0, max / 2, max].map((t) => (
            <g key={t}>
              <line x1={left} x2={w - 2} y1={y(t)} y2={y(t)} className={t === 0 ? "g-base" : "g-gridline"} />
              <text x={left - 6} y={y(t) + 4} className="g-axis" textAnchor="end">{figure(t)}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = left + slot * i + slot / 2;
            let sum = 0;
            const parts = d.values.map((v, k) => {
              const y0 = y(sum);
              sum += v;
              return { k, v, y1: y(sum), y0 };
            }).filter((t) => t.v > 0);
            return (
              <g key={d.label}>
                {parts.map((t, j) => {
                  const isLast = j === parts.length - 1;
                  // A part too thin for the gap goes without it, or it would not be seen.
                  const h = t.y0 - t.y1 - (j > 0 && t.y0 - t.y1 > 4 ? 2 : 0);
                  const r = isLast ? Math.min(4, h, bar / 2) : 0;
                  const x0 = cx - bar / 2;
                  const y1 = t.y1;
                  const path = `M${x0},${y1 + h} V${y1 + r} Q${x0},${y1} ${x0 + r},${y1} H${x0 + bar - r} Q${x0 + bar},${y1} ${x0 + bar},${y1 + r} V${y1 + h} Z`;
                  return <path key={t.k} d={path} fill={series[t.k].color} opacity={active === null || active === i ? 1 : 0.55} />;
                })}
                <rect
                  x={left + slot * i}
                  y={top}
                  width={slot}
                  height={plot}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${d.title}: ${series.map((s, k) => `${s.name} ${d.values[k]}`).join(", ")}`}
                  onMouseMove={() => hover(i, cx)}
                  onFocus={() => hover(i, cx)}
                  onBlur={() => { setG(null); setActive(null); }}
                />
                {show(i) && <text x={cx} y={height - 6} className="g-axis" textAnchor="middle">{d.short}</text>}
              </g>
            );
          })}
        </svg>
      )}
      <TipView g={g} />
    </div>
  );
};

// One row for each category, with the value at the end.
export const Bars: React.FC<{
  rows: { key: string; label: string; value: number; text?: string; color?: string; detail?: string; href?: string }[];
  color?: string;
  max?: number;
}> = ({ rows, color = "var(--series-1)", max }) => {
  const [g, setG] = useState<Tip>(null);
  const limit = max ?? Math.max(1, ...rows.map((f) => f.value));
  const ref = useRef<HTMLDivElement | null>(null);
  return (
    <div className="g-bars" ref={ref} onMouseLeave={() => setG(null)}>
      {rows.map((f) => {
        const show = (e: React.MouseEvent | React.FocusEvent) => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const box = ref.current?.getBoundingClientRect();
          setG({ x: Math.min(r.left - (box?.left ?? 0) + 120, (box?.width ?? 300) - 180), y: r.top - (box?.top ?? 0) - 6, title: f.label, rows: [{ name: f.detail ?? "", value: f.text ?? String(f.value) }] });
        };
        const inside = (
          <>
            <span className="g-b-label">{f.label}</span>
            <span className="g-b-track"><span className="g-b-bar" style={{ width: `${f.value > 0 ? Math.max(1.5, (100 * f.value) / limit) : 0}%`, background: f.color ?? color }} /></span>
            <span className="g-b-val">{f.text ?? f.value}</span>
          </>
        );
        return f.href ? (
          <a key={f.key} className="g-b-row" href={f.href} onMouseMove={show} onFocus={show} onBlur={() => setG(null)}>{inside}</a>
        ) : (
          <div key={f.key} className="g-b-row" tabIndex={0} onMouseMove={show} onFocus={show} onBlur={() => setG(null)}>{inside}</div>
        );
      })}
      <TipView g={g} />
    </div>
  );
};

// A chart with its numbers in a table one click away.
export const WithTable: React.FC<{ title: string; sub?: React.ReactNode; table: { head: string[]; rows: (string | number)[][] }; children: React.ReactNode; action?: React.ReactNode }> = ({ title, sub, table, children, action }) => {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className="card g-card">
      <div className="g-card-h">
        <h2>{title}</h2>
        <span className="g-card-actions">
          {action}
          <button className="link small" onClick={() => setAsTable(!asTable)}>{asTable ? "Show the chart" : "Show the table"}</button>
        </span>
      </div>
      {sub && <div className="muted small g-sub">{sub}</div>}
      {asTable ? (
        <table className="grid g-table">
          <thead><tr>{table.head.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{table.rows.map((f, i) => <tr key={i}>{f.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
        </table>
      ) : children}
    </section>
  );
};

// One line for each group over a number of days. A line can stop before the others, where its group has not got to yet.
export const Lines: React.FC<{
  series: (Series & { points: { x: number; y: number; detail?: string }[]; dashed?: boolean })[];
  xs: number[];
  fmtX?: (x: number) => string;
  fmtY?: (y: number) => string;
  maxY?: number;
  height?: number;
}> = ({ series, xs, fmtX = String, fmtY = (y) => String(y), maxY, height = 220 }) => {
  const [ref, w] = useWidth();
  const [g, setG] = useState<Tip>(null);
  const [active, setActive] = useState<number | null>(null);
  const left = 40, right = 12, bottom = 22, top = 10;
  const yMax = maxY ?? niceMax(Math.max(0.0001, ...series.flatMap((s) => s.points.map((p) => p.y))));
  const x0 = Math.min(0, ...xs), x1 = Math.max(...xs);
  const X = (x: number) => left + ((x - x0) / Math.max(1e-9, x1 - x0)) * Math.max(0, w - left - right);
  const plot = height - bottom - top;
  const Y = (y: number) => top + plot - (y / yMax) * plot;
  const hover = (i: number) => {
    const x = xs[i];
    setActive(i);
    const rows = series.flatMap((s) => {
      const p = s.points.find((q) => q.x === x);
      return p ? [{ name: `${s.name}${p.detail ? ` · ${p.detail}` : ""}`, value: fmtY(p.y), color: s.color }] : [];
    });
    setG({ x: Math.min(Math.max(X(x) + 10, 0), Math.max(0, w - 210)), y: 4, title: fmtX(x), rows: rows.length ? rows : [{ name: "no group has got this far yet", value: "none" }] });
  };
  return (
    <div className="g-box" ref={ref} onMouseLeave={() => { setG(null); setActive(null); }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={`Lines: ${series.map((s) => s.name).join(", ")}`}>
          {[0, yMax / 2, yMax].map((t) => (
            <g key={t}>
              <line x1={left} x2={w - right} y1={Y(t)} y2={Y(t)} className={t === 0 ? "g-base" : "g-gridline"} />
              <text x={left - 6} y={Y(t) + 4} className="g-axis" textAnchor="end">{fmtY(t)}</text>
            </g>
          ))}
          {xs.map((x) => <text key={x} x={X(x)} y={height - 6} className="g-axis" textAnchor="middle">{fmtX(x)}</text>)}
          {active !== null && <line x1={X(xs[active])} x2={X(xs[active])} y1={top} y2={top + plot} className="g-cross" />}
          {series.map((s) => (
            <g key={s.name}>
              <polyline points={s.points.map((p) => `${X(p.x)},${Y(p.y)}`).join(" ")} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? "4 3" : undefined} />
              {s.points.map((p) => <circle key={p.x} cx={X(p.x)} cy={Y(p.y)} r={active !== null && xs[active] === p.x ? 5 : 4} fill={s.color} className="g-dot" />)}
              {series.length <= 4 && s.points.length > 0 && (() => {
                const lastPoint = s.points[s.points.length - 1];
                const atEnd = X(lastPoint.x) > w - right - 60;
                return <text x={X(lastPoint.x) + (atEnd ? -8 : 8)} y={Y(lastPoint.y) - 8} className="g-axis g-label" textAnchor={atEnd ? "end" : "start"}>{s.name}</text>;
              })()}
            </g>
          ))}
          {xs.map((x, i) => {
            const a = i ? (X(xs[i - 1]) + X(x)) / 2 : left;
            const b = i < xs.length - 1 ? (X(x) + X(xs[i + 1])) / 2 : w - right;
            return <rect key={x} x={a} y={top} width={Math.max(0, b - a)} height={plot} fill="transparent" tabIndex={0} aria-label={fmtX(x)} onMouseMove={() => hover(i)} onFocus={() => hover(i)} onBlur={() => { setG(null); setActive(null); }} />;
          })}
        </svg>
      )}
      <TipView g={g} />
    </div>
  );
};
