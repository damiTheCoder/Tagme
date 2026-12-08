export function RotatingBadge() {
  return (
    <div className="relative h-[132px] w-[132px] shrink-0">
      <svg
        viewBox="0 0 132 132"
        className="h-full w-full animate-[spin_22s_linear_infinite] motion-reduce:animate-none"
        aria-hidden
      >
        <defs>
          <path
            id="tagly-badge-circle"
            d="M66,66 m-52,0 a52,52 0 1,1 104,0 a52,52 0 1,1 -104,0"
          />
        </defs>
        <text
          fill="#8E8E8E"
          style={{ fontSize: 9, letterSpacing: "0.28em", textTransform: "uppercase" }}
        >
          <textPath href="#tagly-badge-circle">
            Available for early access · 2026 · Available for early access · 2026 ·
          </textPath>
        </text>
      </svg>
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="h-3 w-3 rounded-full bg-[#FF4F1A]" />
      </span>
    </div>
  );
}
