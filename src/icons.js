const paths = {
  logo: '<path d="M3.2 10.1 12 5l8.8 5.1L12 15.2l-8.8-5.1Z"/><path d="M6 12.1v4l6 3.4 6-3.4v-4M20.8 10.2v5.1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  settings: '<path d="M12 3h1l.7 2.3 1.7.7 2.1-1 1.4 1.4-1 2.1.7 1.7 2.4.8v2l-2.4.8-.7 1.7 1 2.1-1.4 1.4-2.1-1-1.7.7L13 21h-2l-.7-2.3-1.7-.7-2.1 1-1.4-1.4 1-2.1-.7-1.7L3 13v-2l2.4-.8.7-1.7-1-2.1L6.5 5l2.1 1 1.7-.7L11 3h1Z"/><circle cx="12" cy="12" r="3"/>',
  edit: '<path d="M13.5 6.5 17.5 10.5M4 20l4.2-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  dot: '<circle cx="12" cy="12" r="3"/>',
};

export function icon(name, className = '') {
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}
