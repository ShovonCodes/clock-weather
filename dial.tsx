import type { ReactNode } from "react";

const SWEEP_DEGREES = 270;

type RingProps = { size: number; ticks: number; tickLength: number; percent: number };

function litTicksOf(percent: number, ticks: number): number {
  if (percent <= 0) return 0;
  return Math.max(1, Math.floor((percent * ticks) / 100));
}

export function Ring({ size, ticks, tickLength, percent }: RingProps) {
  const lit = litTicksOf(percent, ticks);
  const center = size / 2;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} aria-hidden>
      {Array.from({ length: ticks }, (_, index) => (
        <line
          key={index}
          className="tick"
          data-lit={index < lit || undefined}
          x1={center}
          x2={center}
          y1="0"
          y2={tickLength}
          transform={`rotate(${(index * SWEEP_DEGREES) / (ticks - 1) - SWEEP_DEGREES / 2} ${center} ${center})`}
        />
      ))}
    </svg>
  );
}

type DialProps = { label: string; percent: number; tone?: string; says: string; children: ReactNode };

export function Dial({ label, percent, tone = "ok", says, children }: DialProps) {
  return (
    <div className="dial" data-tone={tone} role="img" aria-label={says} title={says}>
      <div className="face">
        <Ring size={44} ticks={31} tickLength={5.5} percent={percent} />
        <span className="figure">{children}</span>
      </div>
      <span className="label">{label}</span>
    </div>
  );
}
