/** Vector illustrations used in the approved designs (no external image files, so they recolour with the theme). */
/** Red "V" with the lightning bolt, as in the VIBRANT logo. Used as the first letter of the wordmark. */
export function BrandMark({ size = 56, color = 'var(--primary)', bolt = '#fff' }: { size?: number; color?: string; bolt?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <path d="M3 16 L16 16 L32 46 L48 16 L61 16 L36 62 L28 62 Z" fill={color} />
      <path d="M16 16 L32 46 L28 62 L3 16 Z" fill="#000" opacity=".22" />
      <path d="M40 1 L26 22 H34 L28 36 L47 13 H37 Z" fill={bolt} />
    </svg>
  );
}
/** Neutral Digital Target style mark (used when the brand name does not start with a V). */
export function GeoMark({ size = 56, color = '#fff' }: { size?: number; color?: string }) {
  return (<svg width={size} height={size} viewBox="0 0 64 64" aria-hidden><path fill={color} d="M6 6h24L6 30zM34 6h24v24H44zM6 34h24v24H18zM34 34l24 24H34z" /></svg>);
}

/** Orange bell-flower hanging from a green stem (the VIBRANT lily). */
export function FlowerArt({ height = 130 }: { height?: number }) {
  return (
    <svg height={height} viewBox="0 0 120 130" aria-hidden className="lamp-glow">
      <defs>
        <linearGradient id="fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFD54F" /><stop offset=".6" stopColor="#FFA000" /><stop offset="1" stopColor="#F57C00" /></linearGradient>
        <linearGradient id="fl2" x1="0" x2="1"><stop offset="0" stopColor="#F9A825" /><stop offset=".5" stopColor="#FFE082" /><stop offset="1" stopColor="#EF8A00" /></linearGradient>
      </defs>
      <path d="M60 0 V34" stroke="#5B8C2A" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M60 30c-9 3-18 20-26 40-3 7-14 10-24 12 9 7 28 6 36-4 5 6 9 6 14 6s9 0 14-6c8 10 27 11 36 4-10-2-21-5-24-12-8-20-17-37-26-40Z" fill="url(#fl)" />
      <path d="M60 36c-6 14-8 30-9 46M60 36c6 14 8 30 9 46" stroke="#fff" strokeOpacity=".35" fill="none" />
      <path d="M44 56c4 14 6 22 6 32M76 56c-4 14-6 22-6 32" stroke="#C76A00" strokeOpacity=".4" fill="none" />
      <g fill="#B33A2E"><rect x="52" y="86" width="3.4" height="22" rx="1.7" /><rect x="58.3" y="88" width="3.4" height="26" rx="1.7" /><rect x="64.6" y="86" width="3.4" height="22" rx="1.7" /></g>
    </svg>
  );
}

/** B22 LED bulb: matte white dome stepping into a lower cone, silver base with two pins. */
export function BulbArt({ w = 120, label = 'VIBRANT', tilt = 0 }: { w?: number; label?: string; tilt?: number }) {
  const id = `b${w}${tilt}`.replace('-', 'n');
  return (
    <svg width={w} height={w * 1.42} viewBox="0 0 100 142" style={{ transform: `rotate(${tilt}deg)` }} aria-hidden>
      <defs>
        <radialGradient id={`${id}d`} cx="36%" cy="30%" r="78%"><stop offset="0" stopColor="#fff" /><stop offset=".6" stopColor="#F1F2F5" /><stop offset="1" stopColor="#CDD1D9" /></radialGradient>
        <linearGradient id={`${id}c`} x1="0" x2="1"><stop offset="0" stopColor="#D3D6DD" /><stop offset=".45" stopColor="#FAFAFB" /><stop offset="1" stopColor="#C4C8D0" /></linearGradient>
        <linearGradient id={`${id}m`} x1="0" x2="1"><stop offset="0" stopColor="#7C818B" /><stop offset=".4" stopColor="#F0F1F4" /><stop offset=".6" stopColor="#B6BAC3" /><stop offset="1" stopColor="#6E737D" /></linearGradient>
      </defs>
      <ellipse cx="50" cy="139" rx="26" ry="2.6" fill="#000" opacity=".18" />
      <path d="M50 3C25 3 9 20 9 42c0 11 4 19 9 26h64c5-7 9-15 9-26C91 20 75 3 50 3Z" fill={`url(#${id}d)`} />
      <path d="M18 68h64c-3 10-9 18-9 30v5H27v-5c0-12-6-20-9-30Z" fill={`url(#${id}c)`} />
      <ellipse cx="33" cy="26" rx="8" ry="13" fill="#fff" opacity=".75" transform="rotate(-24 33 26)" />
      <path d="M18 68h64" stroke="#C1C5CD" strokeWidth="1.2" />
      <text x="50" y="92" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#222" fontFamily="Segoe UI, Arial, sans-serif" letterSpacing=".3">{label}</text>
      <rect x="28" y="103" width="44" height="26" rx="3" fill={`url(#${id}m)`} />
      {[110, 116, 122].map((y) => <line key={y} x1="28" x2="72" y1={y} y2={y} stroke="#5F646E" strokeWidth="1.1" opacity=".55" />)}
      <path d="M36 129h28l-4 7H40Z" fill="#4A4D54" /><circle cx="34" cy="116" r="2.2" fill="#3D4046" /><circle cx="66" cy="116" r="2.2" fill="#3D4046" />
    </svg>
  );
}

export function BulbPair({ label }: { label?: string }) {
  return (
    <div className="relative" style={{ width: 150, height: 130 }}>
      <div className="absolute left-0 top-0"><BulbArt w={84} label={label} /></div>
      <div className="absolute right-0 bottom-3"><BulbArt w={60} label={label} tilt={-68} /></div>
    </div>
  );
}

export function PartsArt() {
  return (
    <svg width="158" height="124" viewBox="0 0 190 150" aria-hidden>
      <defs>
        <linearGradient id="met" x1="0" x2="1"><stop offset="0" stopColor="#7E838D" /><stop offset=".45" stopColor="#F1F3F6" /><stop offset="1" stopColor="#6C717B" /></linearGradient>
        <radialGradient id="dome" cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#C9CED8" /></radialGradient>
      </defs>
      <ellipse cx="62" cy="136" rx="52" ry="8" fill="#000" opacity=".15" />
      <rect x="14" y="70" width="96" height="62" rx="6" fill="url(#met)" />
      {[78, 88, 98, 108, 118].map((y) => <line key={y} x1="14" x2="110" y1={y} y2={y} stroke="#555B66" strokeWidth="2" opacity=".55" />)}
      <ellipse cx="62" cy="70" rx="48" ry="12" fill="#D8DBE1" /><ellipse cx="62" cy="70" rx="38" ry="8" fill="#2E3138" />
      <path d="M96 62c0-26 18-44 40-44s40 18 40 44c0 4-3 8-8 8H104c-5 0-8-4-8-8Z" fill="url(#dome)" />
      <g transform="translate(18 18)"><rect width="52" height="38" rx="3" fill="#7C818B" transform="skewX(-18)" /><rect x="8" y="6" width="34" height="26" fill="#F2C94C" transform="skewX(-18)" /><rect x="8" y="6" width="34" height="26" fill="none" stroke="#B88A00" transform="skewX(-18)" /></g>
      <path d="M128 96l22-10 30 10v34l-30 10-22-10Z" fill="#F4F4F6" /><path d="M150 86v54" stroke="#CFCFD6" /><path d="M128 96l22 10 30-10" fill="none" stroke="#D7D7DE" />
      <circle cx="152" cy="122" r="6" fill="none" stroke="var(--primary)" strokeWidth="1.6" />
    </svg>
  );
}
