import React, { createContext, useContext, useId, useState } from 'react';

export type GaugeTone = 'cyan' | 'emerald' | 'amber' | 'crimson';

const TONE_HEX: Record<GaugeTone, { stroke: string; glow: string; text: string; led: string; dim: string }> = {
  cyan: {
    stroke: '#34D8F8',
    glow: 'rgba(52, 216, 248, 0.45)',
    text: 'text-[#6EE7FF]',
    led: 'bg-[#34D8F8]',
    dim: 'border-[#1E475C]',
  },
  emerald: {
    stroke: '#2EF2A8',
    glow: 'rgba(46, 242, 168, 0.45)',
    text: 'text-[#6BFFCA]',
    led: 'bg-[#2EF2A8]',
    dim: 'border-[#1C4D3E]',
  },
  amber: {
    stroke: '#F5B942',
    glow: 'rgba(245, 185, 66, 0.45)',
    text: 'text-[#FFD479]',
    led: 'bg-[#F5B942]',
    dim: 'border-[#57441E]',
  },
  crimson: {
    stroke: '#FF5263',
    glow: 'rgba(255, 82, 99, 0.48)',
    text: 'text-[#FF8591]',
    led: 'bg-[#FF5263]',
    dim: 'border-[#5C222B]',
  },
};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/**
 * Aircraft / submarine 240-degree dial gauge with calibrated tick marks,
 * glowing phosphor arc, needle pointer, and center digital LCD readout.
 */
export const CockpitRadialGauge: React.FC<{
  label: string;
  valueText: string;
  ratio: number; // 0..1
  unit?: string;
  sub?: string;
  minLabel?: string;
  maxLabel?: string;
  tone?: GaugeTone;
  tag?: string;
}> = ({
  label,
  valueText,
  ratio,
  unit,
  sub,
  minLabel = '0',
  maxLabel = '100',
  tone = 'cyan',
  tag,
}) => {
  const uid = useId().replace(/:/g, '');
  const palette = TONE_HEX[tone];
  const clamped = clamp01(ratio);

  const cx = 74;
  const cy = 66;
  const r = 46;
  const startAngle = -120;
  const endAngle = 120;
  const sweep = endAngle - startAngle; // 240 deg
  const activeAngle = startAngle + clamped * sweep;

  const trackPath = describeArc(cx, cy, r, startAngle, endAngle);
  const activePath = clamped > 0.005 ? describeArc(cx, cy, r, startAngle, activeAngle) : '';

  const needleTip = polarToCartesian(cx, cy, r - 9, activeAngle);
  const needleTail = polarToCartesian(cx, cy, 8, activeAngle + 180);

  const ticks = Array.from({ length: 25 }, (_, i) => {
    const frac = i / 24;
    const deg = startAngle + frac * sweep;
    const isMajor = i % 6 === 0;
    const inner = polarToCartesian(cx, cy, r - (isMajor ? 7.5 : 4.5), deg);
    const outer = polarToCartesian(cx, cy, r + 1.5, deg);
    const lit = frac <= clamped + 0.001 && clamped > 0;
    return { inner, outer, isMajor, lit, key: i };
  });

  return (
    <div
      className={`relative bg-[#070B10] border ${palette.dim} rounded-sm p-3 flex flex-col justify-between overflow-hidden`}
    >
      {/* Subtle cockpit corner registration ticks */}
      <span className="pointer-events-none absolute top-1 left-1 w-1.5 h-1.5 border-t border-l border-[#34D8F8]/35" aria-hidden="true" />
      <span className="pointer-events-none absolute top-1 right-1 w-1.5 h-1.5 border-t border-r border-[#34D8F8]/35" aria-hidden="true" />
      <span className="pointer-events-none absolute bottom-1 left-1 w-1.5 h-1.5 border-b border-l border-[#34D8F8]/35" aria-hidden="true" />
      <span className="pointer-events-none absolute bottom-1 right-1 w-1.5 h-1.5 border-b border-r border-[#34D8F8]/35" aria-hidden="true" />

      <div className="flex items-center justify-between gap-1.5 mb-1">
        <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#8FB1C6] truncate">
          {label}
        </span>
        {tag && (
          <span className="text-[9px] font-mono uppercase tracking-wider text-[#5A7B90] shrink-0">
            {tag}
          </span>
        )}
      </div>

      <div className="relative flex items-center justify-center">
        <svg
          viewBox="0 0 148 112"
          className="w-full max-w-[168px] h-auto select-none"
          role="img"
          aria-label={`${label}: ${valueText}${unit ? ' ' + unit : ''}`}
        >
          <defs>
            <filter id={`glow-${uid}`} x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="2.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Recessed dial face */}
          <circle cx={cx} cy={cy} r={r + 8} fill="#04070B" stroke="#162836" strokeWidth="1.2" />
          <circle cx={cx} cy={cy} r={r - 12} fill="none" stroke="#10202C" strokeWidth="0.75" strokeDasharray="2 3" />

          {/* Unlit track arc */}
          <path
            d={trackPath}
            fill="none"
            stroke="#132634"
            strokeWidth="6.5"
            strokeLinecap="butt"
          />

          {/* Lit phosphor arc */}
          {activePath && (
            <path
              d={activePath}
              fill="none"
              stroke={palette.stroke}
              strokeWidth="6.5"
              strokeLinecap="butt"
              filter={`url(#glow-${uid})`}
            />
          )}

          {/* Calibrated bezel ticks */}
          {ticks.map((t) => (
            <line
              key={t.key}
              x1={t.inner.x}
              y1={t.inner.y}
              x2={t.outer.x}
              y2={t.outer.y}
              stroke={t.lit ? palette.stroke : t.isMajor ? '#3E6075' : '#1E3545'}
              strokeWidth={t.isMajor ? '1.3' : '0.8'}
            />
          ))}

          {/* Analog-digital pointer needle */}
          <line
            x1={needleTail.x}
            y1={needleTail.y}
            x2={needleTip.x}
            y2={needleTip.y}
            stroke={palette.stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity="0.9"
          />
          <circle cx={cx} cy={cy} r="3.2" fill="#0B131B" stroke={palette.stroke} strokeWidth="1.4" />

          {/* Recessed LCD numeric box at lower dial */}
          <rect
            x="34"
            y="77"
            width="80"
            height="24"
            rx="2"
            fill="#020508"
            stroke="#1A3547"
            strokeWidth="1"
          />
          <text
            x={cx}
            y="93.5"
            textAnchor="middle"
            fill={palette.stroke}
            fontSize={valueText.length > 7 ? '11' : '13.5'}
            fontWeight="700"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
          >
            {valueText}
            {unit ? ` ${unit}` : ''}
          </text>

          {/* Scale endpoints */}
          <text
            x="24"
            y="102"
            textAnchor="middle"
            fill="#4F7085"
            fontSize="7.5"
            fontFamily="ui-monospace, SFMono-Regular, monospace"
          >
            {minLabel}
          </text>
          <text
            x="124"
            y="102"
            textAnchor="middle"
            fill="#4F7085"
            fontSize="7.5"
            fontFamily="ui-monospace, SFMono-Regular, monospace"
          >
            {maxLabel}
          </text>
        </svg>
      </div>

      {sub && (
        <p className="mt-1 text-[10px] font-mono text-[#7C9BB0] text-center leading-snug tabular-nums">
          {sub}
        </p>
      )}
    </div>
  );
};

/**
 * Recessed submarine / cockpit digital LED numeric readout module.
 */
export const CockpitDigitalReadout: React.FC<{
  label: string;
  value: string | number;
  sub?: string;
  tone?: GaugeTone;
  ratio?: number; // optional 0..1 mini LED strip
  tag?: string;
}> = ({ label, value, sub, tone = 'cyan', ratio, tag }) => {
  const palette = TONE_HEX[tone];
  const segments = 12;
  const litCount = ratio !== undefined ? Math.round(clamp01(ratio) * segments) : 0;

  return (
    <div className={`relative bg-[#070B10] border ${palette.dim} rounded-sm p-3 min-w-0 flex flex-col justify-between`}>
      <span className="pointer-events-none absolute top-1 right-1 w-1 h-1 bg-[#34D8F8]/30" aria-hidden="true" />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#8FB1C6] truncate">
          {label}
        </span>
        {tag && (
          <span className="text-[9px] font-mono uppercase tracking-wider text-[#54758A] shrink-0">
            {tag}
          </span>
        )}
      </div>

      <div className="mt-2 bg-[#03060A] border border-[#152B3A] rounded-[2px] px-2.5 py-2">
        <div
          className={`text-xl sm:text-2xl font-mono font-bold tracking-tight tabular-nums break-words ${palette.text}`}
          style={{ textShadow: `0 0 12px ${palette.glow}` }}
        >
          {typeof value === 'number' ? value.toLocaleString() : value}
        </div>
        {ratio !== undefined && (
          <div className="mt-2 grid grid-cols-12 gap-[2px]" aria-hidden="true">
            {Array.from({ length: segments }, (_, i) => (
              <span
                key={i}
                className={`h-1.5 rounded-[1px] ${
                  i < litCount ? palette.led : 'bg-[#101E29]'
                }`}
                style={i < litCount ? { boxShadow: `0 0 6px ${palette.glow}` } : undefined}
              />
            ))}
          </div>
        )}
      </div>

      {sub && (
        <p className="mt-1.5 text-[10px] font-mono text-[#7C9BB0] leading-snug tabular-nums">
          {sub}
        </p>
      )}
    </div>
  );
};

/**
 * Segmented digital LED bar graph meter (sonar / avionics VU bar).
 */
export const CockpitLedBar: React.FC<{
  ratio: number; // 0..1
  segments?: number;
  tone?: GaugeTone | 'vu';
  heightClass?: string;
}> = ({ ratio, segments = 20, tone = 'cyan', heightClass = 'h-2' }) => {
  const clamped = clamp01(ratio);
  const lit = clamped > 0 ? Math.max(1, Math.round(clamped * segments)) : 0;

  return (
    <div
      className="grid gap-[2px] bg-[#04070B] border border-[#142736] p-[2px] rounded-[2px]"
      style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}
      aria-hidden="true"
    >
      {Array.from({ length: segments }, (_, i) => {
        const isLit = i < lit;
        let segTone: GaugeTone = tone === 'vu' ? 'emerald' : tone;
        if (tone === 'vu') {
          const pos = (i + 1) / segments;
          if (pos > 0.82) segTone = 'crimson';
          else if (pos > 0.58) segTone = 'amber';
          else segTone = 'emerald';
        }
        const palette = TONE_HEX[segTone];
        return (
          <span
            key={i}
            className={`${heightClass} rounded-[1px] ${isLit ? palette.led : 'bg-[#0F1C26]'}`}
            style={isLit ? { boxShadow: `0 0 5px ${palette.glow}` } : undefined}
          />
        );
      })}
    </div>
  );
};

/**
 * Digital submarine / oscilloscope vertical column analyzer for daily trends.
 */
export const CockpitSignalBars: React.FC<{
  items: { key: string; label: string; value: number; title?: string }[];
  tone?: GaugeTone;
  ariaLabel: string;
  heightClass?: string;
}> = ({ items, tone = 'cyan', ariaLabel, heightClass = 'h-36' }) => {
  const palette = TONE_HEX[tone];
  const maxVal = Math.max(1, ...items.map((it) => it.value));

  return (
    <div
      className="relative bg-[#04080D] border border-[#193548] rounded-sm p-3 overflow-x-auto"
      role="img"
      aria-label={ariaLabel}
    >
      {/* Calibrated oscilloscope gridlines */}
      <div
        className="pointer-events-none absolute inset-3 flex flex-col justify-between opacity-35"
        aria-hidden="true"
      >
        <div className="border-t border-dashed border-[#234B63]" />
        <div className="border-t border-dashed border-[#234B63]" />
        <div className="border-t border-dashed border-[#234B63]" />
        <div className="border-t border-[#234B63]" />
      </div>

      <div
        className={`relative flex items-end gap-[3px] ${heightClass}`}
        style={{ minWidth: items.length > 24 ? `${items.length * 14}px` : undefined }}
      >
        {items.map((item) => {
          const pct = item.value > 0 ? Math.max(6, (item.value / maxVal) * 100) : 2;
          return (
            <div
              key={item.key}
              title={item.title || `${item.label}: ${item.value.toLocaleString()}`}
              className="flex-1 min-w-[4px] h-full flex flex-col justify-end group"
            >
              <div
                className={`w-full rounded-t-[1px] transition-all ${
                  item.value > 0 ? palette.led : 'bg-[#122533]'
                }`}
                style={{
                  height: `${pct}%`,
                  boxShadow: item.value > 0 ? `0 0 8px ${palette.glow}` : undefined,
                  opacity: item.value > 0 ? 0.92 : 0.45,
                }}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};

export interface DigitalHeatmapCell {
  sessions: number;
  totalMinutes: number;
}

const HEATMAP_DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;

function fmtHr24(hour: number): string {
  return String(hour).padStart(2, '0');
}

function fmtHr12(hour: number): string {
  if (hour === 0) return '12 AM';
  if (hour < 12) return `${hour} AM`;
  if (hour === 12) return '12 PM';
  return `${hour - 12} PM`;
}

function fmtMinsShort(mins: number): string {
  if (!Number.isFinite(mins) || mins <= 0) return '0.0m';
  if (mins >= 120) return `${(mins / 60).toFixed(1)}h`;
  return `${mins.toFixed(1)}m`;
}

function digitalHeatStyle(intensity: number): {
  bg: string;
  border: string;
  text: string;
  glow?: string;
} {
  if (intensity <= 0) {
    return { bg: 'bg-[#081017]', border: 'border-[#122534]', text: 'text-[#284558]' };
  }
  if (intensity < 0.25) {
    return {
      bg: 'bg-[#0A303D]',
      border: 'border-[#18687D]',
      text: 'text-[#6FE7FF]',
      glow: 'inset 0 0 6px rgba(52,216,248,0.22)',
    };
  }
  if (intensity < 0.52) {
    return {
      bg: 'bg-[#0D5B6B]',
      border: 'border-[#28B7D4]',
      text: 'text-[#B8F6FF]',
      glow: '0 0 8px rgba(52,216,248,0.32)',
    };
  }
  if (intensity < 0.8) {
    return {
      bg: 'bg-[#12896B]',
      border: 'border-[#2EF2A8]',
      text: 'text-[#D6FFEF]',
      glow: '0 0 10px rgba(46,242,168,0.42)',
    };
  }
  return {
    bg: 'bg-[#C48B1F]',
    border: 'border-[#FFE08A]',
    text: 'text-[#05080C] font-bold',
    glow: '0 0 12px rgba(245,185,66,0.65)',
  };
}

/**
 * True Digital Submarine / Avionics 7x24 Matrix Heatmap for Chester County ET listener telemetry.
 */
export const CockpitDigitalHeatmap: React.FC<{
  cells: DigitalHeatmapCell[][];
  maxSessions: number;
  maxMinutes: number;
  peakLabel: string;
}> = ({ cells, maxSessions, maxMinutes, peakLabel }) => {
  const [metric, setMetric] = useState<'sessions' | 'minutes'>('sessions');
  const [selected, setSelected] = useState<{ dayIdx: number; hour: number } | null>(null);

  const activeCell = selected ? cells[selected.dayIdx]?.[selected.hour] : null;
  const maxVal = metric === 'sessions' ? maxSessions : maxMinutes;
  const activeVal = activeCell
    ? metric === 'sessions'
      ? activeCell.sessions
      : activeCell.totalMinutes
    : 0;
  const activeSignalPct = maxVal > 0 && activeVal > 0 ? Math.round((activeVal / maxVal) * 100) : 0;

  return (
    <div className="relative bg-[#050A0F] border border-[#1E445A] rounded-sm p-4 space-y-3.5 overflow-hidden">
      {/* Subtle avionics corner brackets */}
      <span className="pointer-events-none absolute top-1.5 left-1.5 w-2 h-2 border-t border-l border-[#34D8F8]/55" aria-hidden="true" />
      <span className="pointer-events-none absolute top-1.5 right-1.5 w-2 h-2 border-t border-r border-[#34D8F8]/55" aria-hidden="true" />
      <span className="pointer-events-none absolute bottom-1.5 left-1.5 w-2 h-2 border-b border-l border-[#34D8F8]/55" aria-hidden="true" />
      <span className="pointer-events-none absolute bottom-1.5 right-1.5 w-2 h-2 border-b border-r border-[#34D8F8]/55" aria-hidden="true" />

      {/* Digital Instrument Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#163446] pb-3">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.2em] text-[#34D8F8]">
            <span>SONAR MATRIX 07×24</span>
            <span className="text-[#28536B]">·</span>
            <span className="text-[#2EF2A8]">CHESTER COUNTY ET</span>
          </div>
          <h4 className="mt-1 text-sm sm:text-base font-mono font-semibold text-[#DDF6FF]">
            Listener Heatmap (Days &amp; Hours · Chester County ET)
          </h4>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-[#03070B] border border-[#F5B942]/50 px-2.5 py-1 rounded-[2px] text-[10px] font-mono uppercase tracking-wider text-[#FFD479]">
            PEAK LOCK: <span className="text-white font-bold">{peakLabel}</span>
          </div>
          <div className="inline-flex bg-[#03070B] border border-[#1E445A] rounded-[2px] overflow-hidden text-[10px] font-mono uppercase">
            <button
              type="button"
              onClick={() => setMetric('sessions')}
              className={`px-2.5 py-1.5 cursor-pointer transition-colors ${
                metric === 'sessions'
                  ? 'bg-[#34D8F8]/20 text-[#7CEBFF]'
                  : 'text-[#6A8EA3] hover:text-[#B9DFEE]'
              }`}
            >
              SESSIONS
            </button>
            <button
              type="button"
              onClick={() => setMetric('minutes')}
              className={`px-2.5 py-1.5 border-l border-[#1E445A] cursor-pointer transition-colors ${
                metric === 'minutes'
                  ? 'bg-[#2EF2A8]/20 text-[#7EFFCF]'
                  : 'text-[#6A8EA3] hover:text-[#B9DFEE]'
              }`}
            >
              MINUTES
            </button>
          </div>
        </div>
      </div>

      {/* Recessed Digital CRT / LCD Matrix Grid */}
      <div className="bg-[#03070B] border border-[#143040] rounded-[2px] p-2.5 sm:p-3 overflow-x-auto">
        <div className="min-w-[660px] space-y-1">
          {/* 24-hour digital clock header */}
          <div className="grid grid-cols-[42px_repeat(24,minmax(0,1fr))] gap-[3px] text-[9px] font-mono text-[#5D87A0] text-center pb-1 border-b border-[#112838]">
            <span className="text-left text-[#34D8F8]/80">DAY</span>
            {Array.from({ length: 24 }, (_, hr) => (
              <span
                key={hr}
                className={selected?.hour === hr ? 'text-[#FFE08A] font-bold' : ''}
              >
                {fmtHr24(hr)}
              </span>
            ))}
          </div>

          {/* 7 Day rows × 24 Digital LED Matrix Cells */}
          {cells.map((row, dayIdx) => (
            <div
              key={HEATMAP_DAYS[dayIdx]}
              className="grid grid-cols-[42px_repeat(24,minmax(0,1fr))] gap-[3px] items-center"
            >
              <span
                className={`text-[10px] font-mono tracking-wider ${
                  selected?.dayIdx === dayIdx ? 'text-[#FFE08A] font-bold' : 'text-[#73A3BD]'
                }`}
              >
                {HEATMAP_DAYS[dayIdx]}
              </span>

              {row.map((cell, hr) => {
                const val = metric === 'sessions' ? cell.sessions : cell.totalMinutes;
                const intensity = maxVal > 0 && val > 0 ? val / maxVal : 0;
                const style = digitalHeatStyle(intensity);
                const isSelected = selected?.dayIdx === dayIdx && selected?.hour === hr;
                const displayDigit =
                  val <= 0
                    ? '·'
                    : metric === 'sessions'
                    ? val > 99
                      ? '99+'
                      : String(val)
                    : val >= 60
                    ? `${Math.round(val / 60)}h`
                    : `${Math.max(1, Math.round(val))}`;
                const aria = `${HEATMAP_DAYS[dayIdx]} ${fmtHr12(hr)} ET: ${cell.sessions} sessions, ${fmtMinsShort(cell.totalMinutes)}`;

                return (
                  <button
                    key={hr}
                    type="button"
                    title={aria}
                    aria-label={aria}
                    onMouseEnter={() => setSelected({ dayIdx, hour: hr })}
                    onFocus={() => setSelected({ dayIdx, hour: hr })}
                    onClick={() => setSelected({ dayIdx, hour: hr })}
                    className={`h-6 rounded-[1px] border font-mono text-[9px] leading-none flex items-center justify-center tabular-nums cursor-pointer transition-transform ${style.bg} ${style.border} ${style.text} ${
                      isSelected ? 'ring-1 ring-[#FFE08A] scale-110 z-10' : 'hover:scale-105'
                    }`}
                    style={style.glow ? { boxShadow: style.glow } : undefined}
                  >
                    {displayDigit}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Live Digital Cursor Telemetry Strip + Signal Scale */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-3 items-center bg-[#03070B] border border-[#163446] rounded-[2px] px-3 py-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-mono tabular-nums">
          <div>
            <span className="block text-[#547A91]">SLOT LOCK</span>
            <span className="text-[#6EE7FF] font-semibold">
              {selected
                ? `${HEATMAP_DAYS[selected.dayIdx]} · ${fmtHr24(selected.hour)}:00 (${fmtHr12(selected.hour)})`
                : 'SELECT CELL'}
            </span>
          </div>
          <div>
            <span className="block text-[#547A91]">SESSIONS</span>
            <span className="text-[#6BFFCA] font-semibold">
              {activeCell ? activeCell.sessions.toLocaleString() : '---'}
            </span>
          </div>
          <div>
            <span className="block text-[#547A91]">PLAYTIME</span>
            <span className="text-[#FFD479] font-semibold">
              {activeCell ? fmtMinsShort(activeCell.totalMinutes) : '---'}
            </span>
          </div>
          <div>
            <span className="block text-[#547A91]">SIGNAL LOAD</span>
            <span className="text-[#DDF6FF] font-semibold">
              {activeCell ? `${activeSignalPct}%` : '---'}
            </span>
          </div>
        </div>

        {/* Calibrated Digital Phosphor Scale Legend */}
        <div className="flex items-center gap-1.5 font-mono text-[9px] text-[#6A94AD] justify-end">
          <span>0%</span>
          <span className="w-3.5 h-3.5 rounded-[1px] bg-[#081017] border border-[#122534]" />
          <span className="w-3.5 h-3.5 rounded-[1px] bg-[#0A303D] border border-[#18687D]" />
          <span className="w-3.5 h-3.5 rounded-[1px] bg-[#0D5B6B] border border-[#28B7D4]" />
          <span className="w-3.5 h-3.5 rounded-[1px] bg-[#12896B] border border-[#2EF2A8]" />
          <span className="w-3.5 h-3.5 rounded-[1px] bg-[#C48B1F] border border-[#FFE08A]" />
          <span>100%</span>
        </div>
      </div>
    </div>
  );
};

/**
 * Context allowing profile-page panels (including zero-prop widgets like AppUpdatePanel)
 * to automatically adopt the digital cockpit style exclusively on the administrator's profile.
 */
export const AdminCockpitContext = createContext<boolean>(false);

export const useAdminCockpit = (override?: boolean): boolean => {
  const fromContext = useContext(AdminCockpitContext);
  return override ?? fromContext;
};

