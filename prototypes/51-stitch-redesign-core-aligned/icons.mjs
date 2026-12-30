const base = (body, cls = 'size-5', sw = '1.5') =>
  `<svg class="${cls} shrink-0" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const icons = {
  library: (cls = 'size-5') =>
    base(`<path d="M10 5.5C8.4 4.3 6.2 3.75 3 3.75v11.5c3.2 0 5.4.55 7 1.75 1.6-1.2 3.8-1.75 7-1.75V3.75c-3.2 0-5.4.55-7 1.75Z"/><path d="M10 5.5V17"/>`, cls),
  children: (cls = 'size-5') =>
    base(`<circle cx="10" cy="10" r="7.25"/><path d="M7.5 11.75a3.2 3.2 0 0 0 5 0"/><circle cx="7.6" cy="8.6" r=".7" fill="currentColor" stroke="none"/><circle cx="12.4" cy="8.6" r=".7" fill="currentColor" stroke="none"/>`, cls),
  family: (cls = 'size-5') =>
    base(`<path d="M3.25 9.25 10 3.75l6.75 5.5"/><path d="M5 8.5v7.25a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8.5"/><path d="M8.25 16.75v-4.25a1.75 1.75 0 0 1 3.5 0v4.25"/>`, cls),
  mail: (cls = 'size-5') =>
    base(`<path d="M10 3a5 5 0 0 0-5 5v3.25L3.75 13.5h12.5L15 11.25V8a5 5 0 0 0-5-5Z"/><path d="M8.25 15.75a1.85 1.85 0 0 0 3.5 0"/>`, cls),
  key: (cls = 'size-5') =>
    base(`<circle cx="6.75" cy="10" r="3"/><path d="M9.75 10h7.5"/><path d="M14.5 10v2.25"/><path d="M17 10v1.75"/>`, cls),
  userPlus: (cls = 'size-5') =>
    base(`<circle cx="8" cy="6.75" r="2.9"/><path d="M2.75 16.25a5.25 5.25 0 0 1 10.5 0"/><path d="M15.5 7.5v4.5M13.25 9.75h4.5"/>`, cls),
  settings: (cls = 'size-5') =>
    base(`<circle cx="10" cy="10" r="2.5"/><path d="M10 3v1.5M10 15.5V17M3 10h1.5M15.5 10H17M5.05 5.05l1.1 1.1M13.85 13.85l1.1 1.1M14.95 5.05l-1.1 1.1M6.15 13.85l-1.1 1.1"/>`, cls),
  seedling: (cls = 'size-5') =>
    base(`<path d="M10 16.75V9.5"/><path d="M10 10.25c0-3.25 2.5-5.5 6.25-5.5 0 3.5-2.25 5.5-6.25 5.5Z"/><path d="M10 12.25c0-2.75-2.1-4.75-5.5-4.75 0 3 1.9 4.75 5.5 4.75Z"/><path d="M6.5 16.75h7"/>`, cls),
  door: (cls = 'size-5') =>
    base(`<path d="M11 3.5H5.75a1.5 1.5 0 0 0-1.5 1.5v10a1.5 1.5 0 0 0 1.5 1.5H11"/><path d="M13.5 7 16.75 10l-3.25 3"/><path d="M8.5 10h8"/>`, cls),
  search: (cls = 'size-5') =>
    base(`<circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 3.3 3.3"/>`, cls),
  wrench: (cls = 'size-5') =>
    base(`<circle cx="10" cy="10" r="7"/><path d="M10 6.5v4.25"/><circle cx="10" cy="13.5" r=".75" fill="currentColor" stroke="none"/>`, cls),
  grade: (cls = 'size-4') =>
    base(`<path d="m2.5 7.5 7.5-3.5 7.5 3.5-7.5 3.5-7.5-3.5Z"/><path d="M5.25 9v4.25c0 1.25 2.1 2.25 4.75 2.25s4.75-1 4.75-2.25V9"/>`, cls),
  subject: (cls = 'size-4') =>
    base(`<circle cx="10" cy="10" r="6.75"/><polygon points="12.6,7.4 11.1,11.1 7.4,12.6 8.9,8.9"/>`, cls),
  scope: (cls = 'size-4') =>
    base(`<path d="M4.25 4.5h11.5v11h-11.5z" rx="1.5"/><path d="M7.5 4.5v11"/><path d="M10.5 8.25h2.75M10.5 11.5h2.75"/>`, cls),
  chevron: (cls = 'size-4') => base(`<path d="M5.5 7.5 10 12l4.5-4.5"/>`, cls, '1.6'),
  check: (cls = 'size-4') => base(`<path d="m4.5 10.5 3.5 3.2L15.5 6.5"/>`, cls, '2'),
  checkCircle: (cls = 'size-5') => base(`<circle cx="10" cy="10" r="7.25"/><path d="m6.75 10.25 2.25 2.25 4.5-4.75"/>`, cls, '1.6'),
  tick: (cls = 'size-3.5') => base(`<path d="m4.5 10.5 3.5 3.2L15.5 6.5"/>`, cls, '2.1'),
  plus: (cls = 'size-4') => base(`<path d="M10 4.5v11M4.5 10h11"/>`, cls, '1.75'),
  back: (cls = 'size-5') => base(`<path d="M15.5 10h-11"/><path d="M9.5 5 4.5 10l5 5"/>`, cls, '1.6'),
  close: (cls = 'size-5') => base(`<path d="m5.5 5.5 9 9m0-9-9 9"/>`, cls, '1.6'),
  more: (cls = 'size-4') =>
    `<svg class="${cls} shrink-0" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor"><circle cx="4.5" cy="10" r="1.4"/><circle cx="10" cy="10" r="1.4"/><circle cx="15.5" cy="10" r="1.4"/></svg>`,
  lock: (cls = 'size-3.5') =>
    base(`<rect x="4.5" y="9" width="11" height="7.75" rx="2"/><path d="M7 9V6.75a3 3 0 0 1 6 0V9"/>`, cls),
  globe: (cls = 'size-4') =>
    base(`<circle cx="10" cy="10" r="7"/><ellipse cx="10" cy="10" rx="3.1" ry="7"/><path d="M3.4 7.5h13.2M3.4 12.5h13.2"/>`, cls, '1.5'),
  apple: (cls = 'size-4') =>
    `<svg class="${cls} shrink-0" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor"><path d="M13.65 10.45c-.02-1.85 1.51-2.74 1.58-2.79-.86-1.26-2.2-1.43-2.68-1.45-1.13-.12-2.22.67-2.8.67-.58 0-1.46-.65-2.4-.63-1.23.02-2.37.72-3 1.82-1.29 2.23-.33 5.53.92 7.34.61.88 1.34 1.87 2.3 1.84.93-.04 1.28-.6 2.4-.6s1.43.6 2.41.58c1-.02 1.63-.9 2.24-1.78.71-1.03 1-2.03 1.01-2.08-.02-.01-1.95-.75-1.98-2.92ZM11.82 5.02c.51-.62.85-1.47.76-2.32-.73.03-1.63.49-2.15 1.1-.47.54-.88 1.42-.77 2.25.82.06 1.65-.42 2.16-1.03Z"/></svg>`,
  android: (cls = 'size-4') =>
    `<svg class="${cls} shrink-0" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor"><path d="M13.38 7.57 14.5 5.6a.45.45 0 0 0-.78-.45l-1.16 2.02a7.1 7.1 0 0 0-5.12 0L6.28 5.15a.45.45 0 1 0-.78.45l1.12 1.97C4.83 8.55 3.63 10.4 3.5 12.6h13c-.13-2.2-1.33-4.05-3.12-5.03ZM7.6 10.7a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Zm4.8 0a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Z"/></svg>`,
  shield: (cls = 'size-3.5') =>
    base(`<path d="M10 2.5 4 5v4.5c0 4 2.6 6.8 6 8 3.4-1.2 6-4 6-8V5l-6-2.5Z"/><path d="M7.5 10.2 9.2 12l3.3-3.5"/>`, cls, '1.5'),
  wifiOff: (cls = 'size-5') =>
    base(`<path d="M3 3l14 14"/><path d="M7.4 7.4A9 9 0 0 1 17 9.5"/><path d="M3 9.5a9 9 0 0 1 2.2-1.4"/><path d="M6.2 12.6a5.4 5.4 0 0 1 5.6-.9"/><circle cx="10" cy="15.75" r="1" fill="currentColor" stroke="none"/>`, cls),
};

export const iconBadge = (name, tone = 'tint', size = 'md') => {
  const tones = {
    tint: 'bg-tint text-accent border border-line',
    rose: 'bg-rose text-rose-ink border border-rose-ink/15',
    sun: 'bg-sun text-sun-ink border border-sun-ink/15',
    canvas: 'bg-canvas text-ink border border-line',
  };
  const sizes = {
    md: ['size-10 rounded-full', 'size-5'],
    lg: ['size-12 rounded-full', 'size-6'],
  };
  const [box, ic] = sizes[size];
  return `<span class="inline-flex ${box} shrink-0 items-center justify-center ${tones[tone]}">${icons[name](ic)}</span>`;
};
