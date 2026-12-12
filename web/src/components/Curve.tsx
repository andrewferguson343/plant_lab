import { useEffect, useRef, useState } from 'react';

export interface Series {
  name: string;
  color: string;
  pts: { x: number; y: number }[];
}

/** Cumulative germination or rooting (% of seeds sown or cuttings taken) by day, one line per group, labelled at the right. */
export function Curve({ data, label }: { data: Series[]; label: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(0);
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const H = Math.max(230, Math.min(420, Math.round(W * 0.62)));
  const series = data.filter((s) => s.pts.length > 1);
  const ml = 42, mt = 12, mb = 30, mr = series.length ? Math.min(150, Math.max(84, W * 0.27)) : 14;
  const maxX = Math.max(7, ...series.flatMap((s) => s.pts.map((p) => p.x)));
  const st = [1, 2, 5, 7, 10, 14, 20, 28, 30, 50, 60, 100, 200].find((s) => maxX / s <= 7) || Math.ceil(maxX / 7);
  const X = (v: number) => ml + (v / maxX) * (W - ml - mr), Y = (v: number) => mt + (1 - v / 100) * (H - mt - mb);

  // Spread the end labels so they don't overlap, keeping them inside the plot.
  const labels = series.map((s) => {
    const last = s.pts[s.pts.length - 1];
    return { s, x: X(last.x), y: Y(last.y), ly: Y(last.y) };
  }).sort((a, b) => a.ly - b.ly);
  for (let i = 0; i < labels.length; i++) labels[i].ly = Math.max(labels[i].ly, mt + 8, i ? labels[i - 1].ly + 18 : 0);
  for (let i = labels.length - 1; i >= 0; i--) labels[i].ly = Math.min(labels[i].ly, H - mb - 2 - (labels.length - 1 - i) * 18);
  const maxCh = Math.max(4, Math.floor((mr - 14) / 7.4));
  const ticks: number[] = [];
  for (let v = 0; v <= maxX; v += st) ticks.push(v);

  return (
    <svg ref={ref} role="img" aria-label={label} viewBox={W ? `0 0 ${W} ${H}` : undefined} height={W ? H : undefined}>
      {W > 0 && (
        <>
          {[0, 25, 50, 75, 100].map((v) => (
            <g key={v}>
              <line x1={ml} x2={W - mr} y1={Y(v)} y2={Y(v)} stroke="var(--line)" />
              <text x={ml - 8} y={Y(v) + 4} textAnchor="end" fontSize="13" fill="var(--mut)">{v}%</text>
            </g>
          ))}
          {ticks.map((v) => (
            <text key={v} x={X(v)} y={H - 8} textAnchor="middle" fontSize="13" fill="var(--mut)">{v}</text>
          ))}
          {!series.length && (
            <text x={(ml + W - mr) / 2} y={Y(50)} textAnchor="middle" fontSize="15" fill="var(--mut)">
              {data.length ? 'Log a count to start the curves' : 'Add a plant group to start the curves'}
            </text>
          )}
          {series.map((s, i) => (
            <g key={i}>
              <path d={s.pts.map((p, j) => `${j ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('')}
                fill="none" stroke={s.color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              {s.pts.slice(1).map((p, j) => <circle key={j} cx={X(p.x)} cy={Y(p.y)} r="3.5" fill={s.color} />)}
            </g>
          ))}
          {labels.map((l, i) => {
            const lx = W - mr + 10, txt = `${Math.round(l.s.pts[l.s.pts.length - 1].y)}% ${l.s.name}`;
            const t = txt.length > maxCh ? txt.slice(0, maxCh - 1) + '…' : txt;
            return (
              <g key={i}>
                {(lx - l.x > 6 || Math.abs(l.ly - l.y) > 2) && (
                  <path d={`M${l.x + 5},${l.y}L${lx - 4},${l.ly}`} stroke={l.s.color} strokeWidth="1" strokeDasharray="2 3" fill="none" />
                )}
                <text x={lx} y={l.ly + 4.5} fontSize="13" fontWeight="600" fill={l.s.color}>{t}</text>
              </g>
            );
          })}
        </>
      )}
    </svg>
  );
}
