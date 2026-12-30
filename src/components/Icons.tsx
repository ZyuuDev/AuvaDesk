import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

const baseProps = (size = 18, className?: string): React.SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.85,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  className,
  'aria-hidden': true,
});

export function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="28" height="28" rx="9" fill="var(--accent)" />
      <rect x="9.2" y="13" width="3" height="10" rx="1.5" fill="var(--on-accent)" />
      <rect x="14.5" y="8" width="3" height="15" rx="1.5" fill="var(--on-accent)" />
      <rect x="19.8" y="11" width="3" height="12" rx="1.5" fill="var(--on-accent)" />
    </svg>
  );
}

export const IconHome = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 10.5L12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H14.5V14h-5v6.5H5.5A1.5 1.5 0 0 1 4 19v-8.5Z" />
  </svg>
);

export const IconSearch = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4" />
  </svg>
);

export const IconLibrary = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M5 5v14" />
    <path d="M10 5v14" />
    <path d="m15 5.5 4.2 13" />
  </svg>
);

export const IconUser = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5.5 19.5c1.2-3.4 3.6-5 6.5-5s5.3 1.6 6.5 5" />
  </svg>
);

export const IconEq = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M6 4v16" />
    <path d="M12 4v16" />
    <path d="M18 4v16" />
    <circle cx="6" cy="9" r="2" fill="currentColor" />
    <circle cx="12" cy="15" r="2" fill="currentColor" />
    <circle cx="18" cy="11" r="2" fill="currentColor" />
  </svg>
);

export const IconSettings = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="3.2" />
    <path d="M12 3v2.2M12 18.8V21M4.2 7.5l1.9 1.1M17.9 15.4l1.9 1.1M4.2 16.5l1.9-1.1M17.9 8.6l1.9-1.1" />
  </svg>
);

export const IconTanya = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4.5 11.5c0-4 3.3-7 7.5-7s7.5 3 7.5 7-3.3 7-7.5 7c-1.2 0-2.3-.2-3.3-.7L4.5 19.5l1-3.4c-.6-1.3-1-2.9-1-4.6Z" />
    <path d="M9.5 10.5h5M9.5 13.5h3.2" />
  </svg>
);

export const IconPlay = ({ size, className }: IconProps) => (
  <svg width={size ?? 18} height={size ?? 18} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M7.5 5.6c0-1.1 1.2-1.8 2.1-1.2l10 6.4c.9.6.9 1.9 0 2.4l-10 6.4c-.9.6-2.1-.1-2.1-1.2V5.6Z" />
  </svg>
);

export const IconPause = ({ size, className }: IconProps) => (
  <svg width={size ?? 18} height={size ?? 18} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <rect x="6.5" y="5" width="4" height="14" rx="1.4" />
    <rect x="13.5" y="5" width="4" height="14" rx="1.4" />
  </svg>
);

export const IconPrev = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M6.5 6v12" />
    <path d="M17.5 6.5 9.5 12l8 5.5V6.5Z" fill="currentColor" />
  </svg>
);

export const IconNext = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M17.5 6v12" />
    <path d="M6.5 6.5 14.5 12l-8 5.5V6.5Z" fill="currentColor" />
  </svg>
);

export const IconShuffle = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M16 4h4v4" />
    <path d="M4 19 20 4" />
    <path d="M16 20h4v-4" />
    <path d="M4 5l5.5 5.5M14.5 14.5 20 20" />
  </svg>
);

export const IconRepeat = ({ size, className, one }: IconProps & { one?: boolean }) => (
  <svg {...baseProps(size, className)}>
    <path d="M17 3l3 3-3 3" />
    <path d="M4 11V9a3 3 0 0 1 3-3h13" />
    <path d="M7 21l-3-3 3-3" />
    <path d="M20 13v2a3 3 0 0 1-3 3H4" />
    {one && <path d="M12 9.5v5" strokeWidth="2.2" />}
  </svg>
);

export const IconHeart = ({ size, className, filled }: IconProps & { filled?: boolean }) => (
  <svg {...baseProps(size, className)} fill={filled ? 'currentColor' : 'none'}>
    <path d="M12 20.2s-7-4.5-7-10.1A4.1 4.1 0 0 1 9.1 6c1.4 0 2.4.7 2.9 1.7.5-1 1.5-1.7 2.9-1.7A4.1 4.1 0 0 1 19 10.1c0 5.6-7 10.1-7 10.1Z" />
  </svg>
);

export const IconLyrics = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 6h16M4 11h12M4 16h8" />
    <circle cx="17.5" cy="17.5" r="2" />
    <path d="M19.5 17.5V11l2-.5" />
  </svg>
);

export const IconQueue = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 7h12M4 12h12M4 17h8" />
    <path d="m17 15 3.5 2-3.5 2v-4Z" fill="currentColor" />
  </svg>
);

export const IconVolume = ({ size, className, muted }: IconProps & { muted?: boolean }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4.5 9.5H8l4.5-4v13L8 14.5H4.5v-5Z" />
    {muted ? (
      <path d="m16 9.5 4.5 5M20.5 9.5 16 14.5" />
    ) : (
      <>
        <path d="M16 9.2a4 4 0 0 1 0 5.6" />
        <path d="M18.6 6.8a7.4 7.4 0 0 1 0 10.4" />
      </>
    )}
  </svg>
);

export const IconExpand = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6" />
  </svg>
);

export const IconMoon = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z" />
  </svg>
);

export const IconAmbient = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="3.5" y="5" width="17" height="14" rx="3" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

export const IconPlus = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const IconFolder = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7.5Z" />
  </svg>
);

export const IconFlame = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 3.5c2 3 5 4.8 5 9a5 5 0 0 1-10 0c0-2.5 1.3-4.3 2.7-5.7.2 1.6 1 2.4 1.8 2.4.8 0 1.2-.8.5-5.7Z" />
  </svg>
);

export const IconRadio = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="2" fill="currentColor" />
    <path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9.2 9.2 0 0 0 0 13M18.5 5.5a9.2 9.2 0 0 1 0 13" />
  </svg>
);

export const IconTrash = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4.5 7h15M9.5 7V4.5h5V7M7.5 7l.8 12.5h7.4L16.5 7" />
  </svg>
);

export const IconClose = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="m6 6 12 12M18 6 6 18" />
  </svg>
);

export const IconRefresh = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M19.5 12a7.5 7.5 0 1 1-2-5.1" />
    <path d="M19.5 4.5v3.8h-3.8" />
  </svg>
);

export const IconTimer = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="13" r="7" />
    <path d="M12 13V9.5M9.5 3.5h5" />
  </svg>
);

export const IconPin = ({ size, className, filled }: IconProps & { filled?: boolean }) => (
  <svg {...baseProps(size, className)} fill={filled ? 'currentColor' : 'none'}>
    <path d="M9 4.5h6l-1 5.5 3 2.5v1.5H7v-1.5l3-2.5-1-5.5ZM12 14v6" />
  </svg>
);

export const IconNote = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M9 17.5V6.5l10-2v11" />
    <circle cx="6.5" cy="17.5" r="2.5" />
    <circle cx="16.5" cy="15.5" r="2.5" />
  </svg>
);

export const IconDownload = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 4.5v10.5M8 11.5l4 4 4-4M5 19h14" />
  </svg>
);

export const IconCheck = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="m5 12.5 4.5 4.5 9.5-9.5" />
  </svg>
);

export const IconStudio = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
    <circle cx="9" cy="10" r="1.5" />
    <path d="m4.5 17 5-4.5 3.5 3 2.5-2 4 3.5" />
  </svg>
);

export const IconUsers = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="9" cy="8.5" r="3" />
    <path d="M3.5 19c1-2.8 3-4.2 5.5-4.2s4.5 1.4 5.5 4.2" />
    <circle cx="16.5" cy="9.5" r="2.3" />
    <path d="M16 14.8c2 .2 3.6 1.3 4.5 3.7" />
  </svg>
);

export const IconRelease = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="2.4" />
    <path d="M12 4v3" />
  </svg>
);

export const IconClock = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 7.5V12l3.2 2" />
  </svg>
);

export const IconChord = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="5" y="4" width="14" height="16" rx="2.5" />
    <path d="M9.5 4v16M14.5 4v16M5 9.5h14M5 14.5h14" />
  </svg>
);

export const IconPlayNext = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 6h10M4 11h10M4 16h6" />
    <path d="m14 14 5 3-5 3v-6Z" fill="currentColor" />
    <path d="M18 6v4M16 8h4" />
  </svg>
);

export const IconBan = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="8" />
    <path d="m6.5 6.5 11 11" />
  </svg>
);

export const IconLock = ({ size, className, locked }: IconProps & { locked?: boolean }) => (
  <svg {...baseProps(size, className)}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    {locked ? (
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    ) : (
      <path d="M8 11V8a4 4 0 0 1 7.6-1.7" />
    )}
  </svg>
);

export const IconArrowUp = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="m18 15-6-6-6 6" />
  </svg>
);

export const IconArrowDown = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);

export const IconWave = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M3 12h2.5l2-6 3 12 3-9 2 5 2-2H21" />
  </svg>
);

export const IconIsland = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="7.5" width="18" height="9" rx="4.5" />
    <circle cx="8" cy="12" r="1.6" fill="currentColor" />
    <path d="M12.5 12h4.5" />
  </svg>
);

export const IconLogin = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M14 4.5h4.5A1.5 1.5 0 0 1 20 6v12a1.5 1.5 0 0 1-1.5 1.5H14" />
    <path d="M10.5 8 14.5 12l-4 4M4 12h10.5" />
  </svg>
);

export const IconDj = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="5" width="18" height="14" rx="2.5" />
    <circle cx="8.5" cy="12" r="3" />
    <circle cx="8.5" cy="12" r="0.8" fill="currentColor" />
    <circle cx="15.5" cy="12" r="3" />
    <circle cx="15.5" cy="12" r="0.8" fill="currentColor" />
  </svg>
);

export const IconMini = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
    <rect x="11.5" y="11" width="7.5" height="6" rx="1.2" fill="currentColor" opacity="0.3" />
    <rect x="11.5" y="11" width="7.5" height="6" rx="1.2" />
  </svg>
);

export const IconStage = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="5" width="18" height="12" rx="2.2" />
    <path d="M8 20h8M12 17v3M8.5 9.5l3 2.5-3 2.5V9.5Z" />
  </svg>
);

export const IconLayers = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="m12 4 8 4.5-8 4.5-8-4.5L12 4Z" />
    <path d="m4 13 8 4.5 8-4.5" />
    <path d="m4 17 8 4.5 8-4.5" />
  </svg>
);

