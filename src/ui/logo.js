let counter = 0;

export function logoSvg(size = 24) {
  const id = `ng${++counter}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true">
    <defs>
      <linearGradient id="${id}" x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
        <stop stop-color="#9184ff"/><stop offset=".52" stop-color="#6f7cff"/><stop offset="1" stop-color="#22d3ee"/>
      </linearGradient>
      <linearGradient id="${id}h" x1="12" y1="6" x2="34" y2="28" gradientUnits="userSpaceOnUse">
        <stop stop-color="#ffffff" stop-opacity=".26"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <rect x="4" y="4" width="40" height="40" rx="12" fill="url(#${id})"/>
    <rect x="4" y="4" width="40" height="40" rx="12" fill="url(#${id}h)"/>
    <path d="M16.5 32.5V16.2c0-.6.7-.9 1.1-.5l13.8 16.1c.4.5 1.1.2 1.1-.5V15.5" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="36.2" cy="11.8" r="2.6" fill="#fff" fill-opacity=".92"/>
  </svg>`;
}