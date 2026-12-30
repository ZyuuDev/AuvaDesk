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

export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M5.5 21.5a10.5 10.5 0 1 1 21 0" stroke="currentColor" strokeWidth="2.9" strokeLinecap="round" />
      <rect x="9.8" y="15.2" width="2.8" height="9.2" rx="1.4" fill="currentColor" />
      <rect x="14.6" y="10.8" width="2.8" height="13.6" rx="1.4" fill="currentColor" />
      <rect x="19.4" y="14" width="2.8" height="10.4" rx="1.4" fill="currentColor" />
    </svg>
  );
}

/** Realistic glowing 3D flame SVG matching Topbar pill & Kamu Streak card */
export function FlameGraphic({ size = 20, lit = true, className }: { size?: number; lit?: boolean; className?: string }) {
  const id = React.useId();
  if (!lit) {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
        <path
          d="M16.5 3.5c1.6 4.1 6.2 6.6 6.2 12.6a6.7 6.7 0 1 1-13.4 0c0-3.2 1.7-5.6 3.5-7.4.3 2.1 1.4 3.2 2.4 3.2 1.1 0 1.8-1.4 1.3-8.4Z"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinejoin="round"
          opacity="0.72"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-glow`} cx="50%" cy="62%" r="50%">
          <stop offset="0%" stopColor="#ff7a18" stopOpacity="0.58" />
          <stop offset="100%" stopColor="#ff3b1f" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-outer`} x1="24" y1="4" x2="24" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ff511c" />
          <stop offset="52%" stopColor="#ff7b1b" />
          <stop offset="100%" stopColor="#e62b1e" />
        </linearGradient>
        <linearGradient id={`${id}-mid`} x1="24" y1="15" x2="24" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffd13b" />
          <stop offset="65%" stopColor="#ff9a1f" />
          <stop offset="100%" stopColor="#ff551c" />
        </linearGradient>
        <linearGradient id={`${id}-core`} x1="24" y1="24" x2="24" y2="41" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fff9cc" />
          <stop offset="100%" stopColor="#ffcf33" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="28" r="20" fill={`url(#${id}-glow)`} />
      <path
        d="M24.6 5.2c1.8 6.4 10.6 10.4 10.6 21.1 0 6.9-5.1 12.5-11.4 12.5S12.4 33.2 12.4 26.3c0-4.9 2.4-9.1 5.6-12.1.4 3.4 2.1 5.1 3.7 5.1 1.7 0 3.1-2.5 2.9-14.1Z"
        fill={`url(#${id}-outer)`}
      />
      <path
        d="M24.1 15.8c1.5 4.2 6.8 6.9 6.8 13.4 0 4.3-3.1 7.8-7.1 7.8s-7.1-3.5-7.1-7.8c0-3 1.4-5.5 3.4-7.4.3 2.1 1.3 3.2 2.3 3.2 1 0 1.8-1.6 1.7-9.2Z"
        fill={`url(#${id}-mid)`}
      />
      <path
        d="M23.8 25c1 2.2 3.7 3.8 3.7 7.1 0 2.4-1.7 4.3-3.8 4.3s-3.8-1.9-3.8-4.3c0-1.6.7-3 1.8-4 .2 1.1.7 1.7 1.2 1.7.6 0 1-.9.9-4.8Z"
        fill={`url(#${id}-core)`}
      />
    </svg>
  );
}

export const IconHome = ({ size, className, filled }: IconProps & { filled?: boolean }) => (
  <svg {...baseProps(size, className)} fill={filled ? 'currentColor' : 'none'}>
    <path d="M4 10.8 12 4.2l8 6.6V19a1.6 1.6 0 0 1-1.6 1.6H14.5V14.2h-5v6.4H5.6A1.6 1.6 0 0 1 4 19v-8.2Z" />
  </svg>
);

export const IconSearch = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4" />
  </svg>
);

export const IconNote = ({ size, className, filled }: IconProps & { filled?: boolean }) => (
  <svg {...baseProps(size, className)}>
    <path d="M10 17.5V6.5l8-2v3.6l-5.6 1.4" />
    <circle cx="7.6" cy="17.5" r="2.7" fill={filled ? 'currentColor' : 'none'} />
  </svg>
);

export const IconUsers = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="9.2" cy="8.5" r="3" />
    <path d="M3.5 19c1-2.8 3.1-4.2 5.7-4.2s4.6 1.4 5.6 4.2" />
    <circle cx="16.8" cy="9.5" r="2.3" />
    <path d="M16.2 14.8c1.9.3 3.5 1.4 4.3 3.7" />
  </svg>
);

/** Turntable disc + tonearm icon matching ref rail Studio icon */
export const IconDj = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="10.5" cy="13.2" r="5.4" />
    <circle cx="10.5" cy="13.2" r="1.4" fill="currentColor" stroke="none" />
    <path d="M18.5 5.5v6.8l-3.2 2.4" />
    <circle cx="18.5" cy="5.5" r="1.2" fill="currentColor" stroke="none" />
  </svg>
);

export const IconUser = ({ size, className, filled }: IconProps & { filled?: boolean }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="8.2" r="3.6" fill={filled ? 'currentColor' : 'none'} />
    <path d="M5.2 19.6c1.2-3.5 3.7-5.2 6.8-5.2s5.6 1.7 6.8 5.2" fill={filled ? 'currentColor' : 'none'} />
  </svg>
);

/** Crisp 8-tooth gear cog matching ref Pengaturan icon */
export const IconSettings = ({ size, className, filled }: IconProps & { filled?: boolean }) => (
  <svg {...baseProps(size, className)}>
    <path
      d="M10.3 3.4h3.4l.6 2.1a6.6 6.6 0 0 1 1.7.7l1.9-1.1 2.4 2.4-1.1 1.9c.3.5.5 1.1.7 1.7l2.1.6v3.4l-2.1.6a6.6 6.6 0 0 1-.7 1.7l1.1 1.9-2.4 2.4-1.9-1.1c-.5.3-1.1.5-1.7.7l-.6 2.1h-3.4l-.6-2.1a6.6 6.6 0 0 1-1.7-.7l-1.9 1.1-2.4-2.4 1.1-1.9a6.6 6.6 0 0 1-.7-1.7L2 13.7v-3.4l2.1-.6c.2-.6.4-1.2.7-1.7L3.7 6.1l2.4-2.4 1.9 1.1c.5-.3 1.1-.5 1.7-.7l.6-2.1Z"
      fill={filled ? 'currentColor' : 'none'}
      strokeWidth={filled ? 1.4 : 1.7}
    />
    <circle cx="12" cy="12" r="2.8" fill={filled ? 'var(--pill-active-bg, #ffffff)' : 'none'} />
  </svg>
);

/** 4 vertical audio equalizer bars matching ref Suara icon */
export const IconWave = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M5 10v4M9.5 6.5v11M14.5 4.5v15M19 8.5v7" strokeWidth="2.1" />
  </svg>
);

/** Speech-bubble lyrics icon matching ref Lirik icon */
export const IconLyrics = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4.5 6.8A2.8 2.8 0 0 1 7.3 4h9.4a2.8 2.8 0 0 1 2.8 2.8v6.9a2.8 2.8 0 0 1-2.8 2.8h-6.1l-3.7 3.1v-3.1h-.6a2.8 2.8 0 0 1-2.8-2.8V6.8Z" />
    <path d="M8.5 9.2h7M8.5 12.6h4.6" />
  </svg>
);

export const IconQueue = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 6.5h15M4 11.5h10M4 16.5h7" />
    <path d="m14.8 14.2 5.2 2.9-5.2 2.9v-5.8Z" fill="currentColor" stroke="none" />
  </svg>
);

export const IconPlay = ({ size, className }: IconProps) => (
  <svg width={size ?? 18} height={size ?? 18} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M7.5 5.6c0-1.1 1.2-1.8 2.1-1.2l10 6.4c.9.6.9 1.9 0 2.4l-10 6.4c-.9.6-2.1-.1-2.1-1.2V5.6Z" />
  </svg>
);

export const IconPause = ({ size, className }: IconProps) => (
  <svg width={size ?? 18} height={size ?? 18} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <rect x="6.2" y="4.8" width="4.2" height="14.4" rx="1.4" />
    <rect x="13.6" y="4.8" width="4.2" height="14.4" rx="1.4" />
  </svg>
);

export const IconPrev = ({ size, className }: IconProps) => (
  <svg width={size ?? 18} height={size ?? 18} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <rect x="5" y="6" width="2.2" height="12" rx="1" />
    <path d="M18.2 6.8c0-.9-1-1.4-1.8-.9l-7.5 5.2c-.7.5-.7 1.4 0 1.9l7.5 5.2c.8.5 1.8 0 1.8-.9V6.8Z" />
  </svg>
);

export const IconNext = ({ size, className }: IconProps) => (
  <svg width={size ?? 18} height={size ?? 18} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <rect x="16.8" y="6" width="2.2" height="12" rx="1" />
    <path d="M5.8 6.8c0-.9 1-1.4 1.8-.9l7.5 5.2c.7.5.7 1.4 0 1.9l-7.5 5.2c-.8.5-1.8 0-1.8-.9V6.8Z" />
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

export const IconVolume = ({ size, className, muted }: IconProps & { muted?: boolean }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4.5 9.5H8l4.5-4v13L8 14.5H4.5v-5Z" fill="currentColor" stroke="none" />
    {muted ? (
      <path d="m15.5 9.5 4.5 5M20 9.5l-4.5 5" />
    ) : (
      <>
        <path d="M15.6 9.2a4 4 0 0 1 0 5.6" />
        <path d="M18.3 6.8a7.4 7.4 0 0 1 0 10.4" />
      </>
    )}
  </svg>
);

export const IconExpand = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6" />
  </svg>
);

export const IconMini = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="4.5" width="18" height="15" rx="2.8" />
    <rect x="11.5" y="11" width="7.2" height="5.8" rx="1.4" fill="currentColor" stroke="none" />
  </svg>
);

/** Vertical screen with top Dynamic Island notch matching ref */
export const IconIsland = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="3.5" y="5" width="17" height="14" rx="3" />
    <rect x="8.5" y="7.8" width="7" height="2.4" rx="1.2" fill="currentColor" stroke="none" />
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
    <path d="m14 14 5 3-5 3v-6Z" fill="currentColor" stroke="none" />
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

export const IconLogin = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M14 4.5h4.5A1.5 1.5 0 0 1 20 6v12a1.5 1.5 0 0 1-1.5 1.5H14" />
    <path d="M10.5 8 14.5 12l-4 4M4 12h10.5" />
  </svg>
);

export const IconEq = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M6 4v16M12 4v16M18 4v16" />
    <circle cx="6" cy="9" r="2" fill="currentColor" />
    <circle cx="12" cy="15" r="2" fill="currentColor" />
    <circle cx="18" cy="11" r="2" fill="currentColor" />
  </svg>
);

export const IconLibrary = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M5 5v14M10 5v14M15 5.5l4.2 13" />
  </svg>
);

/** Additional crisp icons matching ref Settings, Kamu, Pustaka & Context Menus */
export const IconGamepad = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M6.5 9.5h11a3.5 3.5 0 0 1 3.4 4.3l-.7 3a2.4 2.4 0 0 1-4.1 1l-1.9-1.8H9.8l-1.9 1.8a2.4 2.4 0 0 1-4.1-1l-.7-3A3.5 3.5 0 0 1 6.5 9.5Z" />
    <path d="M8.5 12v3M7 13.5h3" />
    <circle cx="15.5" cy="12.5" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="17.3" cy="14.2" r="0.8" fill="currentColor" stroke="none" />
  </svg>
);

export const IconBolt = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M13 2.8 5.8 13h5.4L10.6 21.2 18.2 11h-5.4L13 2.8Z" fill="currentColor" stroke="none" />
  </svg>
);

export const IconContrast = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 4a8 8 0 0 1 0 16V4Z" fill="currentColor" stroke="none" />
  </svg>
);

export const IconGlobe = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="8" />
    <ellipse cx="12" cy="12" rx="3.8" ry="8" />
    <path d="M4.5 9.5h15M4.5 14.5h15" />
  </svg>
);

export const IconShield = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 3.5 5 6.3v5.4c0 4.5 3 7.6 7 9 4-1.4 7-4.5 7-9V6.3L12 3.5Z" />
  </svg>
);

export const IconWindow = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <path d="M3.5 9h17" />
  </svg>
);

export const IconDisk = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <ellipse cx="12" cy="6.5" rx="7.5" ry="2.8" />
    <path d="M4.5 6.5v11c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8v-11" />
    <path d="M4.5 12c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8" />
  </svg>
);

export const IconBox = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="4" y="4.5" width="16" height="4.5" rx="1.2" />
    <path d="M5.5 9v9.5A1.5 1.5 0 0 0 7 20h10a1.5 1.5 0 0 0 1.5-1.5V9" />
    <path d="M10 13h4" />
  </svg>
);

export const IconInfo = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="8.2" />
    <path d="M12 11v5" />
    <circle cx="12" cy="8" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const IconMore = ({ size, className }: IconProps) => (
  <svg width={size ?? 18} height={size ?? 18} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <circle cx="6" cy="12" r="1.7" />
    <circle cx="12" cy="12" r="1.7" />
    <circle cx="18" cy="12" r="1.7" />
  </svg>
);

export const IconStar = ({ size, className, filled }: IconProps & { filled?: boolean }) => (
  <svg {...baseProps(size, className)} fill={filled ? 'currentColor' : 'none'}>
    <path d="m12 3.6 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8L12 3.6Z" />
  </svg>
);

export const IconImport = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 4v10M8.5 10.5 12 14l3.5-3.5" />
    <path d="M4.5 15.5v2.3A2.2 2.2 0 0 0 6.7 20h10.6a2.2 2.2 0 0 0 2.2-2.2v-2.3" />
  </svg>
);

export const IconBack = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="m14.5 6.5-5.5 5.5 5.5 5.5" />
  </svg>
);

export const IconChevronRight = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />
  </svg>
);

export const IconSort = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 7h16M6 12h12M9 17h6" />
  </svg>
);

export const IconHistory = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4.8 12a7.2 7.2 0 1 0 2.1-5.1L4.5 9.2" />
    <path d="M4.5 5.2v4h4" />
    <path d="M12 8.2V12l2.8 1.8" />
  </svg>
);

export const IconLink = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M9.5 14.5 14.5 9.5" />
    <path d="M11 7.2 13.2 5a3.5 3.5 0 0 1 5 5L16 12.2" />
    <path d="M13 16.8 10.8 19a3.5 3.5 0 0 1-5-5L8 11.8" />
  </svg>
);

export const IconCopy = ({ size, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
    <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
  </svg>
);
