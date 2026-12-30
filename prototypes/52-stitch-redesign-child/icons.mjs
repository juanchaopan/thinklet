const base = (body, cls = 'size-5', sw = '1.5') =>
  `<svg class="${cls} shrink-0" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const icons = {
  back: (cls = 'size-5') => base(`<path d="M15.5 10h-11"/><path d="M9.5 5 4.5 10l5 5"/>`, cls, '1.6'),
  close: (cls = 'size-4') => base(`<path d="m5.5 5.5 9 9m0-9-9 9"/>`, cls, '1.6'),
  eye: (cls = 'size-5') =>
    base(`<path d="M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5Z"/><circle cx="10" cy="10" r="2.25"/>`, cls),
  key: (cls = 'size-5') =>
    base(`<circle cx="6.75" cy="10" r="3"/><path d="M9.75 10h7.5"/><path d="M14.5 10v2.25"/><path d="M17 10v1.75"/>`, cls),
  seedling: (cls = 'size-8') =>
    base(`<path d="M10 16.75V9.5"/><path d="M10 10.25c0-3.25 2.5-5.5 6.25-5.5 0 3.5-2.25 5.5-6.25 5.5Z"/><path d="M10 12.25c0-2.75-2.1-4.75-5.5-4.75 0 3 1.9 4.75 5.5 4.75Z"/><path d="M6.5 16.75h7"/>`, cls),
  search: (cls = 'size-5') =>
    base(`<circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 3.3 3.3"/>`, cls),
  pencil: (cls = 'size-4') =>
    base(`<path d="M13.5 3.75a2 2 0 0 1 2.83 2.83L7.1 15.8l-3.6.75.75-3.6 9.25-9.2Z"/>`, cls),
  logout: (cls = 'size-5') =>
    base(`<path d="M11 3.5H5.75a1.5 1.5 0 0 0-1.5 1.5v10a1.5 1.5 0 0 0 1.5 1.5H11"/><path d="M13.5 7 16.75 10l-3.25 3"/><path d="M8.5 10h8"/>`, cls),
  lock: (cls = 'size-3.5') =>
    base(`<rect x="4.5" y="9" width="11" height="7.75" rx="2"/><path d="M7 9V6.75a3 3 0 0 1 6 0V9"/>`, cls),
  check: (cls = 'size-4') => base(`<path d="m4.5 10.5 3.5 3.2L15.5 6.5"/>`, cls, '2.4'),
  cross: (cls = 'size-4') => base(`<path d="m5.5 5.5 9 9m0-9-9 9"/>`, cls, '2.4'),
  library: (cls = 'size-8') =>
    base(`<path d="M10 5.5C8.4 4.3 6.2 3.75 3 3.75v11.5c3.2 0 5.4.55 7 1.75 1.6-1.2 3.8-1.75 7-1.75V3.75c-3.2 0-5.4.55-7 1.75Z"/><path d="M10 5.5V17"/>`, cls),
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
