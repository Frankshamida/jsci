// The drawings on the error pages, one per kind of trouble. Flat shapes in
// the site's golds, coloured through the --ep-* variables in errorPages.css so
// dark mode repaints them. Every one shares the same 360 x 280 stage - a sun,
// a cloud and a patch of ground - so they read as one set.

const Stage = ({ children, label }) => (
  <svg className="ep-svg" viewBox="0 0 360 280" preserveAspectRatio="xMidYMid meet" role="img" aria-label={label}>
    <circle cx="270" cy="72" r="44" fill="var(--ep-sun)" />
    <g fill="var(--ep-cloud)">
      <circle cx="66" cy="66" r="13" /><circle cx="84" cy="58" r="18" /><circle cx="102" cy="66" r="12" />
      <rect x="66" y="64" width="36" height="15" rx="7" />
    </g>
    <ellipse cx="180" cy="252" rx="152" ry="15" fill="var(--ep-ground)" />
    {children}
  </svg>
);

// A signpost whose arrows are the pages the visitor most likely wanted. The
// same pages are listed beside it as links, so these are for the mouse only.
export function Signpost({ pages = [] }) {
  const ys = [84, 134, 184];
  return (
    <Stage label="A signpost pointing to other pages">
      <path d="M58 112q8-8 16 0q8-8 16 0M108 96q6-6 12 0q6-6 12 0" stroke="var(--ep-art-ink)" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity=".55" />
      <rect x="172" y="64" width="16" height="190" rx="4" fill="var(--ep-deep)" />
      <rect x="172" y="64" width="5" height="190" rx="2" fill="var(--ep-gold-art)" opacity=".6" />
      <path d="M164 68 180 50 196 68Z" fill="var(--ep-gold-art)" />
      {pages.slice(0, 3).map((p, i) => {
        const y = ys[i];
        const right = i % 2 === 0;
        const face = right
          ? `150,${y} 272,${y} 294,${y + 18} 272,${y + 36} 150,${y + 36}`
          : `210,${y} 88,${y} 66,${y + 18} 88,${y + 36} 210,${y + 36}`;
        const shade = right
          ? `150,${y + 4} 272,${y + 4} 294,${y + 22} 272,${y + 40} 150,${y + 40}`
          : `210,${y + 4} 88,${y + 4} 66,${y + 22} 88,${y + 40} 210,${y + 40}`;
        return (
          <a key={p.path} href={p.path} className="ep-board" tabIndex={-1} aria-hidden="true">
            <polygon points={shade} fill="var(--ep-shadow)" />
            <polygon className="ep-board-face" points={face} fill="var(--ep-deep)" />
            <text x={right ? 212 : 148} y={y + 23.5} textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">{p.short}</text>
          </a>
        );
      })}
      <path d="M146 252q4-14 8 0M156 252q3-10 6 0M204 252q4-14 8 0M214 252q3-9 6 0" stroke="var(--ep-gold-art)" strokeWidth="3" fill="none" strokeLinecap="round" />
    </Stage>
  );
}

// A ticket torn in two, stamped CLOSED: an event that is over.
export function TornTicket() {
  const zig = Array.from({ length: 11 }, (_, i) => `${180 + (i % 2 ? 6 : -6)},${100 + i * 10}`);
  const back = [...zig].reverse();
  return (
    <Stage label="A torn event ticket stamped closed">
      <g transform="rotate(-9 130 150) translate(-14 6)">
        <path d={`M78,100 L${zig.join(' L')} L78,200Z`} fill="var(--ep-deep)" />
        <circle cx="78" cy="150" r="13" fill="var(--ep-tint)" />
        <path d="M96 114H160M96 186H160" stroke="#fff" strokeWidth="2" strokeDasharray="4 5" opacity=".55" />
        <text x="128" y="158" textAnchor="middle" fontSize="22" fontWeight="800" fill="#fff">ADMIT</text>
      </g>
      <g transform="rotate(10 232 150) translate(16 12)">
        <path d={`M282,100 L282,200 L${back.join(' L')}Z`} fill="var(--ep-deep)" />
        <circle cx="282" cy="150" r="13" fill="var(--ep-tint)" />
        <path d="M200 114H262M200 186H262" stroke="#fff" strokeWidth="2" strokeDasharray="4 5" opacity=".55" />
        <text x="232" y="158" textAnchor="middle" fontSize="22" fontWeight="800" fill="#fff">ONE</text>
      </g>
      <g transform="rotate(-14 240 84)">
        <rect x="194" y="68" width="94" height="32" rx="6" fill="var(--ep-face)" stroke="#dc2626" strokeWidth="3" />
        <text x="241" y="90" textAnchor="middle" fontSize="16" fontWeight="800" fill="#dc2626">CLOSED</text>
      </g>
    </Stage>
  );
}

const gearPoints = (cx, cy, r, n, h) => {
  const step = (2 * Math.PI) / n;
  const pts = [];
  for (let i = 0; i < n; i += 1) {
    const a = i * step;
    [[a - step * 0.28, r], [a - step * 0.14, r + h], [a + step * 0.14, r + h], [a + step * 0.28, r]]
      .forEach(([g, rr]) => pts.push(`${(cx + rr * Math.cos(g)).toFixed(1)},${(cy + rr * Math.sin(g)).toFixed(1)}`));
  }
  return pts.join(' ');
};

// Two gears, the small one cracked: something broke on our side.
export function BrokenGears() {
  return (
    <Stage label="Two gears, one of them cracked">
      <ellipse cx="170" cy="236" rx="96" ry="10" fill="var(--ep-shadow)" opacity=".15" />
      <polygon points={gearPoints(150, 158, 58, 11, 13)} fill="var(--ep-gold-art)" />
      <circle cx="150" cy="158" r="36" fill="none" stroke="var(--ep-shadow)" strokeWidth="3" opacity=".35" />
      <circle cx="150" cy="158" r="17" fill="var(--ep-tint)" />
      <polygon points={gearPoints(246, 100, 32, 8, 10)} fill="var(--ep-deep)" />
      <circle cx="246" cy="100" r="10" fill="var(--ep-tint)" />
      <path d="M234 72 246 90 238 100 254 120" stroke="var(--ep-tint)" strokeWidth="5" fill="none" strokeLinejoin="round" />
      <path d="M284 72l12-8M288 86h14M280 60l4-12" stroke="#FFC300" strokeWidth="4" strokeLinecap="round" />
      <polygon points="262,214 280,206 286,222 268,228" fill="var(--ep-deep)" />
    </Stage>
  );
}

// An arched church door with a padlock: a room for some roles only.
export function LockedDoor() {
  return (
    <Stage label="A locked church door">
      <rect x="70" y="80" width="220" height="172" rx="6" fill="var(--ep-faint)" />
      <path d="M70 120H290M70 160H290M70 200H290M110 80v40M250 80v40M90 120v40M270 120v40" stroke="var(--ep-cloud)" strokeWidth="2" opacity=".7" />
      <path d="M110 252V150a70 70 0 0 1 140 0v102Z" fill="var(--ep-gold-art)" />
      <path d="M124 252V152a56 56 0 0 1 112 0v100Z" fill="var(--ep-deep)" />
      <path d="M180 96v156" stroke="var(--ep-shadow)" strokeWidth="3" />
      <rect x="136" y="200" width="34" height="40" rx="4" fill="none" stroke="var(--ep-shadow)" strokeWidth="3" />
      <rect x="190" y="200" width="34" height="40" rx="4" fill="none" stroke="var(--ep-shadow)" strokeWidth="3" />
      <path d="M168 172v-12a12 12 0 0 1 24 0v12" stroke="#e8e2d2" strokeWidth="5" fill="none" />
      <rect x="161" y="170" width="38" height="32" rx="6" fill="#FFC300" />
      <circle cx="180" cy="183" r="4" fill="var(--ep-shadow)" />
      <rect x="178.5" y="184" width="3" height="9" fill="var(--ep-shadow)" />
      <rect x="100" y="248" width="160" height="8" rx="3" fill="var(--ep-shadow)" opacity=".6" />
    </Stage>
  );
}

// An hourglass run nearly dry: the visit needs a fresh sign-in.
export function Hourglass() {
  return (
    <Stage label="An hourglass">
      <rect x="118" y="60" width="124" height="15" rx="6" fill="var(--ep-deep)" />
      <rect x="118" y="232" width="124" height="15" rx="6" fill="var(--ep-deep)" />
      <rect x="124" y="75" width="7" height="157" fill="var(--ep-shadow)" />
      <rect x="229" y="75" width="7" height="157" fill="var(--ep-shadow)" />
      <path d="M138 75C138 126 172 140 172 154S138 182 138 232H222C222 182 188 168 188 154S222 126 222 75Z" fill="var(--ep-glass)" stroke="var(--ep-gold-art)" strokeWidth="3" />
      <path d="M160 128H200C196 140 186 146 182 152H178C174 146 164 140 160 128Z" fill="var(--ep-gold-art)" />
      <path className="ep-sand" d="M180 152V212" stroke="var(--ep-gold-art)" strokeWidth="2.5" strokeDasharray="3 5" />
      <path d="M144 232C152 206 170 196 180 194S208 206 216 232Z" fill="var(--ep-gold-art)" />
      <path d="M146 84C148 104 156 116 166 124" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" opacity=".7" />
    </Stage>
  );
}

// Wi-Fi bars struck through: no connection.
export function NoSignal() {
  const arc = (r, color) => {
    const k = r * 0.7071;
    return <path d={`M${180 - k} ${206 - k}A${r} ${r} 0 0 1 ${180 + k} ${206 - k}`} stroke={color} strokeWidth="16" fill="none" strokeLinecap="round" />;
  };
  return (
    <Stage label="A Wi-Fi sign with a line through it">
      {arc(124, 'var(--ep-faint)')}
      {arc(84, 'var(--ep-faint)')}
      {arc(44, 'var(--ep-gold-art)')}
      <circle cx="180" cy="216" r="12" fill="var(--ep-deep)" />
      {/* the gap the line cuts through the bars, kept inside the line's own ends */}
      <path d="M110 98 252 230" stroke="var(--ep-tint)" strokeWidth="24" strokeLinecap="round" />
      <path d="M104 92 258 236" stroke="var(--ep-art-ink)" strokeWidth="10" strokeLinecap="round" />
    </Stage>
  );
}

// A "Back soon" sign and a traffic cone: work in progress.
export function BackSoon({ sign = 'Back soon' }) {
  const half = (y) => 6 + ((y - 108) / 128) * 26;
  const band = (a, b) => (
    <polygon points={`${258 - half(a)},${a} ${258 + half(a)},${a} ${258 + half(b)},${b} ${258 - half(b)},${b}`} fill="#fff" opacity=".92" />
  );
  return (
    <Stage label="A sign and a traffic cone">
      <path d="M88 170 80 250M182 170 190 250" stroke="var(--ep-deep)" strokeWidth="7" strokeLinecap="round" />
      <rect x="66" y="104" width="138" height="66" rx="10" fill="var(--ep-face)" stroke="var(--ep-deep)" strokeWidth="4" />
      <text x="135" y="144" textAnchor="middle" fontSize="20" fontWeight="800" fill="var(--ep-art-ink)">{sign}</text>
      <path d="M252 108H264L290 236H226Z" fill="var(--ep-gold-art)" />
      {band(148, 166)}
      {band(190, 208)}
      <rect x="214" y="232" width="88" height="13" rx="4" fill="var(--ep-deep)" />
      <path d="M252 108H258L244 236H226Z" fill="var(--ep-shadow)" opacity=".18" />
    </Stage>
  );
}

const arcPath = (f) => {
  if (f <= 0) return '';
  const r = 56; const cx = 180; const cy = 156;
  if (f >= 0.999) return `M${cx} ${cy - r}A${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r}`;
  const a = -Math.PI / 2 + f * 2 * Math.PI;
  return `M${cx} ${cy - r}A${r} ${r} 0 ${f > 0.5 ? 1 : 0} 1 ${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
};

// A stopwatch whose gold ring is the wait that is left.
export function Stopwatch({ left = 1, label = '' }) {
  const ticks = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    return `M${(180 + 68 * Math.sin(a)).toFixed(1)} ${(156 - 68 * Math.cos(a)).toFixed(1)}L${(180 + 74 * Math.sin(a)).toFixed(1)} ${(156 - 74 * Math.cos(a)).toFixed(1)}`;
  }).join('');
  return (
    <Stage label="A stopwatch counting down">
      <rect x="168" y="56" width="24" height="18" rx="4" fill="var(--ep-deep)" />
      <rect x="226" y="78" width="18" height="12" rx="3" fill="var(--ep-deep)" transform="rotate(42 235 84)" />
      <circle cx="180" cy="156" r="84" fill="var(--ep-face)" stroke="var(--ep-deep)" strokeWidth="10" />
      <path d={ticks} stroke="var(--ep-deep)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="180" cy="156" r="56" fill="none" stroke="var(--ep-faint)" strokeWidth="12" />
      <path d={arcPath(left)} stroke="var(--ep-gold-art)" strokeWidth="12" fill="none" strokeLinecap="round" />
      <text x="180" y="168" textAnchor="middle" fontSize={label.length > 4 ? 28 : 34} fontWeight="800" fill="var(--ep-art-ink)">{label}</text>
    </Stage>
  );
}
