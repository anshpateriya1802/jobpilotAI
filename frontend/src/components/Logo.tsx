export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="lg1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#a78bfa" />
          <stop offset="100%" stopColor="#ec4899" />
        </linearGradient>
        <linearGradient id="lg2" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#e9d5ff" stopOpacity="0.7" />
        </linearGradient>
        <filter id="glow">
          <feGaussianBlur stdDeviation="1.5" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
      </defs>
      {/* Outer ring */}
      <circle cx="20" cy="20" r="18" stroke="url(#lg1)" strokeWidth="1.5" strokeOpacity="0.6" />
      {/* Inner filled circle */}
      <circle cx="20" cy="20" r="13" fill="url(#lg1)" />
      {/* Orbit ring — thin, diagonal */}
      <ellipse cx="20" cy="20" rx="18" ry="6" stroke="url(#lg2)" strokeWidth="1" strokeOpacity="0.35"
        transform="rotate(-30 20 20)" />
      {/* Pilot arrow — pointing top-right */}
      <path
        d="M14 26 L20 11 L26 26 L20 22.5 Z"
        fill="white"
        fillOpacity="0.95"
        filter="url(#glow)"
      />
      {/* Center dot */}
      <circle cx="20" cy="22" r="1.5" fill="white" fillOpacity="0.5" />
    </svg>
  );
}

export function LogoFull({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <LogoMark size={32} />
      {!collapsed && (
        <div className="leading-none">
          <span className="font-bold text-[15px] tracking-tight text-white">Job</span>
          <span className="font-bold text-[15px] tracking-tight text-gradient">Pilot</span>
          <span className="ml-1 text-[10px] font-semibold tracking-widest text-white/30 uppercase">AI</span>
        </div>
      )}
    </div>
  );
}
