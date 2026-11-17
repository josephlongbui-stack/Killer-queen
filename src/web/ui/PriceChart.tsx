import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import './chart.css';

const PAD_R = 40;
/** Share of the width kept after the last trade for the settlement marker, when there is one. */
const SETTLE_GAP = 0.1;

const whenShort = (ms: number): string => new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/**
 * Baseline for the settlement label: the first candidate whose text (about 12 px tall) clears the last trade's line by
 * 4 px and stays inside the plot. Candidates: under the marker, over it, over the line, under the line.
 */
function labelY(marker: number, line: number, H: number): number {
  const fits = (b: number) => b - 12 >= 0 && b + 2 <= H && (b + 2 < line - 4 || b - 12 > line + 4);
  return [marker + 14, marker - 6, line - 8, line + 16].find(fits) ?? marker - 6;
}

export interface ChartPoint {
  at: number;
  price: number;
  quantity?: number;
}

export interface ChartSettlement {
  /** Yes paid this many cents: 100 or 0 on a test result, the closing price otherwise. */
  price: number;
  tone: 'yes' | 'no' | 'neutral';
  label: string;
}

/**
 * Yes price per trade as a step line on the full 1–99 axis, drawn at the container's real size so nothing
 * stretches. Hovering, dragging or focusing it and pressing the arrow keys reads out each trade; a settled
 * market ends in a marker at what Yes paid, so the chart and the headline agree.
 */
export function PriceChart({ points, last, height, settled }: { points: ChartPoint[]; last?: number | null; height?: number; settled?: ChartSettlement | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 600, h: height ?? 180 });
  const [active, setActive] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const W = Math.max(60, size.w - PAD_R);
  const H = Math.max(40, size.h);
  const n = points.length;
  // Settlement at 0 or 100 sits on the axis edge: the axis is the 1–99 price range.
  const y = (p: number) => H - 1 - ((Math.min(99, Math.max(1, p)) - 1) / 98) * (H - 2);
  const plotW = settled && n >= 1 ? W * (1 - SETTLE_GAP) : W;
  const x = (i: number) => (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  /** Where the settlement connector turns from the last trade's price to what Yes paid. */
  const vx = plotW + (W - plotW) / 2;
  let d = '';
  if (n >= 2) {
    d = `M0,${y(points[0]!.price).toFixed(1)}`;
    for (let i = 1; i < n; i++) d += ` H${x(i).toFixed(1)} V${y(points[i]!.price).toFixed(1)}`;
  }
  const label =
    n === 0
      ? 'No trades yet'
      : `${n === 1 ? `One trade at ${points[0]!.price} cents` : `Yes price over ${n} trades, from ${points[0]!.price} to ${points[n - 1]!.price} cents`}${settled ? `. ${settled.label}` : ''}`;

  const pick = (clientX: number) => {
    const el = ref.current;
    if (!el || n === 0) return;
    const px = clientX - el.getBoundingClientRect().left;
    const i = n === 1 ? 0 : Math.round((Math.min(plotW, Math.max(0, px)) / plotW) * (n - 1));
    setActive(i);
  };
  const onKey = (e: KeyboardEvent) => {
    if (n === 0) return;
    const cur = active ?? n - 1;
    const next = e.key === 'ArrowLeft' ? cur - 1 : e.key === 'ArrowRight' ? cur + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (e.key === 'Escape') return setActive(null);
    if (next === null) return;
    e.preventDefault();
    setActive(Math.min(n - 1, Math.max(0, next)));
  };
  const pt = active !== null ? points[active] : null;
  const readout = pt ? `${pt.price}¢${pt.quantity ? `, ${pt.quantity.toLocaleString('en-US')} ${pt.quantity === 1 ? 'contract' : 'contracts'}` : ''}, ${whenShort(pt.at)}` : '';
  const tipLeft = pt ? Math.min(Math.max(x(active!), 0), W) : 0;

  return (
    <div
      class={`chart ${n > 0 ? 'interactive' : ''}`}
      ref={ref}
      data-testid="chart"
      tabIndex={n > 0 ? 0 : undefined}
      aria-label={n > 0 ? `${label}. Left and right arrow keys step through the trades.` : undefined}
      onPointerMove={(e: PointerEvent) => pick(e.clientX)}
      onPointerDown={(e: PointerEvent) => pick(e.clientX)}
      onPointerLeave={(e: PointerEvent) => e.pointerType === 'mouse' && setActive(null)}
      onPointerUp={(e: PointerEvent) => e.pointerType !== 'mouse' && setActive(null)}
      onPointerCancel={() => setActive(null)}
      onFocus={() => setActive((a) => a ?? n - 1)}
      onBlur={() => setActive(null)}
      onKeyDown={onKey}
    >
      {n === 0 ? (
        <div class="chart-empty">No trades yet. The first trade starts the price history.</div>
      ) : (
        <svg viewBox={`0 0 ${size.w} ${H}`} width={size.w} height={H} role="img" aria-label={label}>
          {[1, 25, 50, 75, 99].map((p) => (
            <g key={p}>
              <line class={`grid ${p === 1 || p === 99 ? 'edge' : ''}`} x1="0" x2={W} y1={y(p)} y2={y(p)} />
              <text class="axis" x={W + 8} y={y(p) + (p === 1 ? 0 : p === 99 ? 10 : 4)}>
                {p}¢
              </text>
            </g>
          ))}
          {d && <path class="line" d={d} />}
          {n >= 2 && (
            <>
              <text class="axis" x="0" y={H + 14}>
                {whenShort(points[0]!.at)}
              </text>
              <text class="axis end" x={settled ? plotW : W} y={H + 14}>
                {whenShort(points[n - 1]!.at)}
              </text>
            </>
          )}
          {n === 1 && <circle class="last" cx={x(0)} cy={y(points[0]!.price)} r="4" />}
          {n >= 2 && !settled && last !== null && last !== undefined && <circle class="last" cx={W} cy={y(last)} r="3.5" />}
          {settled && (
            <g class={`settle-mark ${settled.tone}`}>
              <path class="settle-path" d={`M${plotW.toFixed(1)},${y(points[n - 1]!.price).toFixed(1)} H${vx.toFixed(1)} V${y(settled.price).toFixed(1)} H${W.toFixed(1)}`} />
              <circle cx={W} cy={y(settled.price)} r="4" />
              {/* Left of the connector, on whichever side keeps the words off the price line and inside the plot. */}
              <text class="settle-label" x={vx - 6} y={labelY(y(settled.price), y(points[n - 1]!.price), H)}>
                {settled.label}
              </text>
            </g>
          )}
          {pt && (
            <g class="cursor" aria-hidden="true">
              <line x1={x(active!)} x2={x(active!)} y1="0" y2={H} />
              <circle cx={x(active!)} cy={y(pt.price)} r="4" />
            </g>
          )}
        </svg>
      )}
      {pt && (
        <div class={`chart-tip ${tipLeft > W / 2 ? 'left' : ''}`} style={{ left: `${tipLeft}px` }} aria-hidden="true">
          <b>{pt.price}¢</b>
          {pt.quantity ? <span>{pt.quantity.toLocaleString('en-US')} {pt.quantity === 1 ? 'contract' : 'contracts'}</span> : null}
          <span>{whenShort(pt.at)}</span>
        </div>
      )}
      <span class="sr-only" aria-live="polite">
        {readout}
      </span>
    </div>
  );
}
