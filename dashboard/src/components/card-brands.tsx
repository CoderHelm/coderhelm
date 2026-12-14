/**
 * Small card brand marks for a saved card ("Visa ending 4242"): one colour
 * (`currentColor`, shown in `text-fg-secondary`), 24 by 16, so they sit in
 * the type like the rest of the icons and never need a brand palette. The
 * marks are simplified shapes, not the brands' artwork; the brand's name is
 * always next to them in words.
 */

const box = {
  width: 24,
  height: 16,
  viewBox: "0 0 24 16",
  "aria-hidden": true,
  focusable: "false",
} as const;

function Frame({ children }: { children?: React.ReactNode }) {
  return (
    <svg {...box} fill="none">
      <rect
        x="0.5"
        y="0.5"
        width="23"
        height="15"
        rx="2.5"
        stroke="currentColor"
        strokeOpacity="0.5"
      />
      {children}
    </svg>
  );
}

function Word({ text, size = 6.5 }: { text: string; size?: number }) {
  return (
    <Frame>
      <text
        x="12"
        y="10.4"
        textAnchor="middle"
        fontSize={size}
        fontWeight="700"
        fontStyle="italic"
        letterSpacing="0.2"
        fill="currentColor"
        fontFamily="inherit"
      >
        {text}
      </text>
    </Frame>
  );
}

function Visa() {
  return <Word text="VISA" />;
}

function Mastercard() {
  return (
    <Frame>
      <circle cx="9.8" cy="8" r="3.6" stroke="currentColor" strokeWidth="1.2" />
      <circle
        cx="14.2"
        cy="8"
        r="3.6"
        stroke="currentColor"
        strokeWidth="1.2"
      />
    </Frame>
  );
}

function Amex() {
  return <Word text="AMEX" size={6} />;
}

function Discover() {
  return (
    <Frame>
      <text
        x="10.5"
        y="10.2"
        textAnchor="middle"
        fontSize="5.2"
        fontWeight="700"
        fill="currentColor"
        fontFamily="inherit"
      >
        DISC
      </text>
      <circle cx="18.6" cy="8.2" r="1.9" fill="currentColor" />
    </Frame>
  );
}

function Generic() {
  return (
    <Frame>
      <path d="M0.5 5h23" stroke="currentColor" strokeOpacity="0.5" />
      <rect x="3.5" y="9.5" width="6" height="2" rx="0.5" fill="currentColor" />
    </Frame>
  );
}

/** A card brand mark from Stripe's brand key ("visa", "mastercard", "amex", "discover"); a plain card for any other. */
export function CardBrandMark({
  brand,
  className = "text-fg-secondary",
}: {
  brand: string;
  className?: string;
}) {
  const b = brand.toLowerCase();
  const mark =
    b === "visa" ? (
      <Visa />
    ) : b === "mastercard" ? (
      <Mastercard />
    ) : b === "amex" ? (
      <Amex />
    ) : b === "discover" ? (
      <Discover />
    ) : (
      <Generic />
    );
  return (
    <span className={`inline-flex shrink-0 ${className}`} data-brand={b}>
      {mark}
    </span>
  );
}
