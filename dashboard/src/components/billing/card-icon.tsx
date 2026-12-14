// Billing's own icons, drawn like components/icons.tsx (16px, 1.5 stroke).

const s = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };

/** A payment card: Billing in Settings. */
export const CardIcon = () => (
  <svg {...s}>
    <rect x="2.5" y="5" width="19" height="14" rx="2" />
    <path d="M2.5 9.5h19" />
    <path d="M6 15h4" />
  </svg>
);

/** A page with an arrow down: download a PDF. */
export const DownloadIcon = () => (
  <svg {...s}>
    <path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" />
    <path d="M14 3v5h5" />
    <path d="M12 11v6" />
    <path d="M9.5 14.5L12 17l2.5-2.5" />
  </svg>
);

/** An envelope with an arrow: send a copy. */
export const SendCopyIcon = () => (
  <svg {...s}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M3.5 6.5L12 13l8.5-6.5" />
  </svg>
);
