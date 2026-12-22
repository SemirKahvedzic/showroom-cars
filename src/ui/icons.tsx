import type { SVGProps } from 'react';

const base = (p: SVGProps<SVGSVGElement>) => ({
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...p,
});

export const IconWalk = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="13" cy="4" r="1.6" />
    <path d="M10 21l2-6-2-3 1-4 3 3h3M9 12l-2 3M12 15l3 6" />
  </svg>
);
export const IconOrbit = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <ellipse cx="12" cy="12" rx="9" ry="4" />
    <circle cx="12" cy="12" r="2.2" />
    <path d="M19 9.5l2-1.5M19 9.5l-1-2.2" />
  </svg>
);
export const IconReset = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M4 12a8 8 0 1 0 2.4-5.7" />
    <path d="M4 4v4h4" />
  </svg>
);
export const IconExpand = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </svg>
);
export const IconCollapse = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
  </svg>
);
export const IconWind = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7" />
  </svg>
);
export const IconWindOff = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7" opacity="0.45" />
    <path d="M4 4l16 16" />
  </svg>
);
export const IconHelp = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01" />
  </svg>
);
export const IconGauge = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M4 17a8 8 0 1 1 16 0" />
    <path d="M12 17l4-5" />
    <circle cx="12" cy="17" r="1" />
  </svg>
);
export const IconClose = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
export const IconBack = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M15 6l-6 6 6 6" />
  </svg>
);
export const IconWarn = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M12 3l9.5 17h-19L12 3z" />
    <path d="M12 10v4M12 17h.01" />
  </svg>
);

/** Brand mark (original, abstract). */
export const LogoMark = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 64 24" width={46} height={18} aria-hidden {...p}>
    <path
      d="M2 17 C 12 9, 28 5, 40 6 C 50 6.8, 58 10, 62 14 C 55 11.5, 48 10.5, 40 10.6 C 28 10.8, 14 13.5, 2 17 Z"
      fill="currentColor"
    />
    <path d="M8 20 C 22 16.5, 40 16, 56 18 C 40 17.6, 24 18.2, 8 20 Z" fill="currentColor" opacity="0.7" />
  </svg>
);

// ---- vehicle controls ----
export const IconDoor = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M4 19V9l6-5h10v15H4z" />
    <path d="M4 12h16M15 15h2" />
  </svg>
);
export const IconHood = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M3 17h18l-2-5H8L3 17z" />
    <path d="M8 12l3-6 9 3" />
  </svg>
);
export const IconTrunk = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M21 17H3l2-5h11l5 5z" />
    <path d="M16 12l-3-6-9 3" />
  </svg>
);
export const IconHeadlight = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M10 6c-3 0-5 2.7-5 6s2 6 5 6h2V6h-2z" />
    <path d="M15 8l5-1M15 12h6M15 16l5 1" />
  </svg>
);
export const IconTaillight = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="4" y="8" width="16" height="8" rx="3" />
    <path d="M8 12h8" />
  </svg>
);
export const IconGaugeDash = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="3" y="6" width="18" height="12" rx="3" />
    <path d="M8 14a3 3 0 0 1 6 0M11 14l2-2" />
  </svg>
);
export const IconBulb = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z" />
  </svg>
);
export const IconSignalLeft = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M10 5L3 12l7 7v-4h8V9h-8V5z" />
  </svg>
);
export const IconSignalRight = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M14 5l7 7-7 7v-4H6V9h8V5z" />
  </svg>
);
export const IconHazard = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M12 3l9.5 17h-19L12 3z" />
    <path d="M12 9l4 7H8l4-7z" />
  </svg>
);
export const IconSteer = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="2" />
    <path d="M3.5 10.5L10 12M20.5 10.5L14 12M12 14v7" />
  </svg>
);
export const IconEnter = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M14 4h5v16h-5M3 12h11M10 8l4 4-4 4" />
  </svg>
);
export const IconExit = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M10 4H5v16h5M21 12H10M17 8l4 4-4 4" />
  </svg>
);
export const IconOff = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8" />
    <path d="M7 17L17 7" />
  </svg>
);
export const IconChevron = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M6 9l6 6 6-6" />
  </svg>
);
export const IconLeave = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M14 4h5v16h-5" />
    <path d="M10 8l-4 4 4 4M6 12h10" />
  </svg>
);
