import React, {useCallback, useRef, useState} from 'react';

interface RotaryKnobProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  bipolar?: boolean;
  disabled?: boolean;
  size?: number;
  formatValue?: (val: number) => string;
  onChange: (nextValue: number) => void;
}

const START_ANGLE = -135;
const END_ANGLE = 135;
const SWEEP = END_ANGLE - START_ANGLE;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  if (Math.abs(endAngle - startAngle) < 0.01) return '';
  const lo = Math.min(startAngle, endAngle);
  const hi = Math.max(startAngle, endAngle);
  const start = polarToCartesian(cx, cy, r, hi);
  const end = polarToCartesian(cx, cy, r, lo);
  const largeArc = hi - lo <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export const RotaryKnob: React.FC<RotaryKnobProps> = ({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = '%',
  bipolar = false,
  disabled = false,
  size = 112,
  formatValue,
  onChange,
}) => {
  const dragStateRef = useRef<{startY: number; startX: number; startVal: number} | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const clamped = Math.max(min, Math.min(max, value));
  const ratio = max > min ? (clamped - min) / (max - min) : 0;
  const currentAngle = START_ANGLE + ratio * SWEEP;

  const snapAndEmit = useCallback(
    (raw: number) => {
      const bounded = Math.max(min, Math.min(max, raw));
      const stepped = Math.round((bounded - min) / step) * step + min;
      const finalVal = Math.max(min, Math.min(max, Number(stepped.toFixed(2))));
      onChange(finalVal);
    },
    [max, min, onChange, step],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      startY: e.clientY,
      startX: e.clientX,
      startVal: clamped,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current || disabled) return;
    const dy = dragStateRef.current.startY - e.clientY;
    const dx = e.clientX - dragStateRef.current.startX;
    const deltaPx = dy + dx * 0.45;
    const range = max - min;
    const next = dragStateRef.current.startVal + (deltaPx / 150) * range;
    snapAndEmit(next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current) {
      dragStateRef.current = null;
      setIsDragging(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const coarse = Math.max(step, (max - min) / 20);
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      snapAndEmit(clamped + coarse);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      snapAndEmit(clamped - coarse);
    } else if (e.key === 'Home') {
      e.preventDefault();
      snapAndEmit(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      snapAndEmit(max);
    }
  };

  const handleDoubleClick = () => {
    if (disabled) return;
    snapAndEmit(bipolar ? (min + max) / 2 : min);
  };

  const cx = 60;
  const cy = 60;
  const trackR = 46;
  const trackPath = describeArc(cx, cy, trackR, START_ANGLE, END_ANGLE);
  const centerAngle = 0;
  const activePath = bipolar
    ? describeArc(cx, cy, trackR, Math.min(centerAngle, currentAngle), Math.max(centerAngle, currentAngle))
    : describeArc(cx, cy, trackR, START_ANGLE, currentAngle);

  const indicatorTip = polarToCartesian(cx, cy, 29, currentAngle);
  const indicatorBase = polarToCartesian(cx, cy, 17, currentAngle);

  const tickCount = 19;
  const ticks = Array.from({length: tickCount}, (_, idx) => {
    const t = idx / (tickCount - 1);
    const ang = START_ANGLE + t * SWEEP;
    const pt = polarToCartesian(cx, cy, 54, ang);
    const active = bipolar
      ? (currentAngle >= 0 ? ang >= 0 && ang <= currentAngle : ang <= 0 && ang >= currentAngle)
      : ang <= currentAngle + 0.5;
    return {pt, active, idx};
  });

  const displayText = formatValue
    ? formatValue(clamped)
    : `${Math.round(clamped)}${unit}`;

  return (
    <div className="flex flex-col items-center gap-2 select-none">
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Math.round(clamped)}
        aria-valuetext={displayText}
        aria-disabled={disabled}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        onDoubleClick={handleDoubleClick}
        style={{width: size, height: size}}
        className={`relative flex items-center justify-center rounded-full touch-none focus-visible:outline-2 focus-visible:outline-[#00FF66] ${
          disabled ? 'opacity-45 cursor-not-allowed' : isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <svg viewBox="0 0 120 120" className="h-full w-full overflow-visible">
          <defs>
            <radialGradient id={`knob-cap-${label.replace(/\s+/g, '-')}`} cx="35%" cy="30%" r="75%">
              <stop offset="0%" stopColor="#16211A" />
              <stop offset="55%" stopColor="#0A100C" />
              <stop offset="100%" stopColor="#040604" />
            </radialGradient>
          </defs>

          {/* Outer LED dot ring */}
          {ticks.map((tick) => (
            <circle
              key={tick.idx}
              cx={tick.pt.x}
              cy={tick.pt.y}
              r={tick.active && !disabled ? 1.8 : 1.3}
              fill={
                tick.active && !disabled
                  ? 'var(--vp-accent)'
                  : 'rgba(var(--vp-secondary-rgb), 0.25)'
              }
            />
          ))}

          {/* Base arc */}
          <path
            d={trackPath}
            fill="none"
            stroke="rgba(var(--vp-secondary-rgb), 0.2)"
            strokeWidth="5"
            strokeLinecap="round"
          />

          {/* Active neon arc */}
          {activePath && (
            <path
              d={activePath}
              fill="none"
              stroke={disabled ? '#5F6E65' : 'var(--vp-accent)'}
              strokeWidth="5"
              strokeLinecap="round"
              style={
                disabled
                  ? undefined
                  : {filter: 'drop-shadow(0 0 6px rgba(var(--vp-accent-rgb), 0.55))'}
              }
            />
          )}

          {/* Knob metallic cap */}
          <circle
            cx={cx}
            cy={cy}
            r="34"
            fill={`url(#knob-cap-${label.replace(/\s+/g, '-')})`}
            stroke={isDragging ? 'var(--vp-accent)' : 'rgba(var(--vp-secondary-rgb), 0.35)'}
            strokeWidth={isDragging ? '1.8' : '1.2'}
          />

          {/* Inner mirror bevel */}
          <circle
            cx={cx}
            cy={cy}
            r="30"
            fill="none"
            stroke="rgba(255, 255, 255, 0.06)"
            strokeWidth="1"
          />

          {/* Pointer notch */}
          <line
            x1={indicatorBase.x}
            y1={indicatorBase.y}
            x2={indicatorTip.x}
            y2={indicatorTip.y}
            stroke={disabled ? '#5F6E65' : 'var(--vp-accent)'}
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>

        {/* Center Readout Badge */}
        <span className="pointer-events-none absolute font-mono-tabular text-xs font-bold text-[#F4F7F5]">
          {displayText}
        </span>
      </div>

      <span className="text-xs font-semibold tracking-tight text-[#F4F7F5] text-center whitespace-nowrap">
        {label}
      </span>
    </div>
  );
};
