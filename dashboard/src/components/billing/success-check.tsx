"use client";

/**
 * The one moment of motion after a payment: a circle draws in 240 ms, then
 * the tick. Nothing bounces, nothing else moves. With reduced motion it is
 * simply there.
 */
export function SuccessCheck() {
  return (
    <svg
      aria-hidden="true"
      width="48"
      height="48"
      viewBox="0 0 48 48"
      fill="none"
      className="text-good"
      data-testid="success-check"
    >
      <circle
        cx="24"
        cy="24"
        r="22"
        stroke="currentColor"
        strokeWidth="2"
        pathLength={1}
        strokeDasharray="1"
        className="motion-safe:animate-[ch-draw_240ms_ease-out_both]"
      />
      <path
        d="M15 24.5l6 6 12-13"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        strokeDasharray="1"
        className="motion-safe:animate-[ch-draw_160ms_ease-out_240ms_both]"
      />
      <style>
        {"@keyframes ch-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}"}
      </style>
    </svg>
  );
}
