import React, {useState} from 'react';

interface TrackArtworkProps {
  title: string;
  coverDataUrl?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  isPlaying?: boolean;
  circular?: boolean;
  className?: string;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const SIZE_CLASSES: Record<NonNullable<TrackArtworkProps['size']>, string> = {
  sm: 'w-11 h-11',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
  xl: 'w-full aspect-square',
};

const RADIUS_CLASSES: Record<NonNullable<TrackArtworkProps['size']>, string> = {
  sm: 'rounded-xl',
  md: 'rounded-xl',
  lg: 'rounded-2xl',
  xl: 'rounded-3xl',
};

export const TrackArtwork: React.FC<TrackArtworkProps> = ({
  title,
  coverDataUrl,
  size = 'md',
  isPlaying = false,
  circular = false,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const seed = hashSeed(title || 'VaultPlay');
  const bars = [0, 1, 2, 3, 4].map((i) => 22 + ((seed >> (i * 4)) % 56));
  const ringRadius = 28 + (seed % 10);

  const showImg = Boolean(coverDataUrl) && !imgFailed;
  const radiusClass = circular ? 'rounded-full' : RADIUS_CLASSES[size];

  return (
    <div
      className={`relative shrink-0 overflow-hidden bg-[#080D0A] border ${
        isPlaying ? 'border-[#00FF66]/60' : 'border-[#10B981]/20'
      } ${SIZE_CLASSES[size]} ${radiusClass} ${className}`}
    >
      {showImg ? (
        <img
          src={coverDataUrl!}
          alt={`${title} artwork`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <svg
          viewBox="0 0 100 100"
          className="h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`vp-grad-${seed}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#080D0A" />
              <stop offset="100%" stopColor="#040604" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill={`url(#vp-grad-${seed})`} />
          <circle
            cx="50"
            cy="50"
            r={ringRadius}
            fill="none"
            stroke="var(--vp-secondary)"
            strokeOpacity="0.24"
            strokeWidth="1.5"
          />
          <circle
            cx="50"
            cy="50"
            r={ringRadius - 11}
            fill="none"
            stroke="var(--vp-accent)"
            strokeOpacity="0.35"
            strokeWidth="1.2"
          />
          <g transform="translate(24, 0)">
            {bars.map((height, idx) => (
              <rect
                key={idx}
                x={idx * 11}
                y={50 - height / 2}
                width="6"
                height={height}
                rx="3"
                fill={idx === 2 ? 'var(--vp-accent)' : 'var(--vp-secondary)'}
                fillOpacity={idx === 2 ? 0.85 : 0.45}
              />
            ))}
          </g>
        </svg>
      )}
    </div>
  );
};
