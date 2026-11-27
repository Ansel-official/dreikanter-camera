const paths = {
  develop: '<path d="M3 5h10M3 8h10M3 11h10"/><circle cx="6" cy="5" r="1.2" fill="currentColor" stroke="none"/><circle cx="10" cy="8" r="1.2" fill="currentColor" stroke="none"/><circle cx="5" cy="11" r="1.2" fill="currentColor" stroke="none"/>',
  camera: '<path d="M2.5 5.5h3l1-1.5h3l1 1.5h3v7h-11z"/><circle cx="8" cy="9" r="2.4"/>',
  library: '<rect x="2.5" y="4" width="11" height="8"/><path d="M2.5 6.5h11M5 2.5v3M11 2.5v3"/>',
  plugins: '<path d="M7 2.5v3M9 2.5v3M5.5 5.5h5v3a2.5 2.5 0 0 1-5 0z"/><path d="M8 11v2.5"/>',
  help: '<circle cx="8" cy="8" r="5.5"/><path d="M6.4 6.2a1.7 1.7 0 1 1 2.4 1.55c-.5.24-.8.55-.8 1.1"/><circle cx="8" cy="11" r=".55" fill="currentColor" stroke="none"/>',
  settings: '<circle cx="8" cy="8" r="2.1"/><path d="M8 2.5v1.3M8 12.2v1.3M2.5 8h1.3M12.2 8h1.3M4.1 4.1l.9.9M11 11l.9.9M11.9 4.1l-.9.9M5 11l-.9.9"/>',
  undo: '<path d="M5.5 4.5h4a3 3 0 0 1 0 6H7"/><path d="m5.5 4.5 2-2M5.5 4.5l2 2"/>',
  redo: '<path d="M10.5 4.5h-4a3 3 0 0 0 0 6H9"/><path d="m10.5 4.5-2-2M10.5 4.5l-2 2"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  minus: '<path d="M3 8h10"/>',
  close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  check: '<path d="m3 8 3.2 3L13 4.5"/>',
  trash: '<path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.6 9h5.8l.6-9M6.5 7v4M9.5 7v4"/>',
  export: '<path d="M8 2.5v7M5.5 4.5 8 2l2.5 2.5M3 9v3.5h10V9"/>',
  import: '<path d="M8 2.5v7M5.5 7 8 9.5 10.5 7M3 11v1.5h10V11"/>',
  rotate: '<path d="M3 5.5A5 5 0 0 1 12.5 8M13 3v4.5H8.5"/><path d="M13 10.5A5 5 0 0 1 3.5 8M3 13V8.5h4.5"/>',
  flipH: '<path d="M8 2.5v11M6 4 3 8l3 4M10 4l3 4-3 4"/>',
  flipV: '<path d="M2.5 8h11M4 6 8 3l4 3M4 10l4 3 4-3"/>',
  reset: '<path d="M3 5.5A5 5 0 1 1 2.7 9M3 2.5v3.2h3.2"/>',
  eye: '<path d="M1.5 8s2.2-4 6.5-4 6.5 4 6.5 4-2.2 4-6.5 4S1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
  grid: '<path d="M2.5 2.5h11v11h-11zM5.8 2.5v11M10.2 2.5v11M2.5 5.8h11M2.5 10.2h11"/>',
  compare: '<path d="M2.5 3.5h11v9h-11z"/><path d="M8 3.5v9"/><path d="m5 6-1.5 2L5 10M11 6l1.5 2L11 10"/>',
  palette: '<circle cx="8" cy="8" r="5.5"/><circle cx="6" cy="5.7" r=".8" fill="currentColor" stroke="none"/><circle cx="10" cy="6.5" r=".8" fill="currentColor" stroke="none"/><circle cx="10.5" cy="9.6" r=".8" fill="currentColor" stroke="none"/><circle cx="6" cy="9.8" r=".8" fill="currentColor" stroke="none"/>',
  cube: '<path d="m8 2 5.5 3v6L8 14l-5.5-3V5z"/><path d="M2.5 5 8 8l5.5-3M8 8v6"/>',
  info: '<circle cx="8" cy="8" r="5.5"/><path d="M8 7v4"/><circle cx="8" cy="5" r=".5" fill="currentColor" stroke="none"/>',
  search: '<circle cx="7" cy="7" r="4"/><path d="m10 10 3.5 3.5"/>',
  arrowLeft: '<path d="M12.5 8h-9M6.5 4.5 3 8l3.5 3.5"/>',
  arrowRight: '<path d="M3.5 8h9M9.5 4.5 13 8l-3.5 3.5"/>',
  chevron: '<path d="m5 6 3 3 3-3"/>',
  folder: '<path d="M2.5 4h4l1 1.5h6V12h-11z"/>',
  keyboard: '<rect x="2" y="4" width="12" height="8"/><path d="M4 6.5h1M6.5 6.5h1M9 6.5h1M11.5 6.5h1M4 9h1M6.5 9h1M9 9h4"/>',
  download: '<path d="M8 2.5v7M5.5 7 8 9.5 10.5 7M3 12.5h10"/>',
  upload: '<path d="M8 9.5v-7M5.5 5 8 2.5 10.5 5M3 12.5h10"/>',
  more: '<circle cx="3.2" cy="8" r=".8" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r=".8" fill="currentColor" stroke="none"/><circle cx="12.8" cy="8" r=".8" fill="currentColor" stroke="none"/>',
};

export function icon(name, cls = '') {
  const body = paths[name] || '';
  return `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${body}</svg>`;
}

export function triangleMark(facetColor = 'currentColor') {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M12 2 22 21H12z" fill="${facetColor}" opacity=".34"/>
    <path d="M12 2 2 21h10z" fill="${facetColor}" opacity=".78"/>
    <path d="M12 13 22 21H12z" fill="${facetColor}" opacity=".52"/>
    <path d="M12 2v11M12 13 2 21M12 13l10 8" fill="none" stroke="currentColor" stroke-width="1"/>
  </svg>`;
}

export const railItems = [
  { id: 'adjust', label: '显影', icon: 'develop' },
  { id: 'camera', label: '相机', icon: 'camera' },
  { id: 'library', label: '图库', icon: 'library' },
  { id: 'plugins', label: '插件', icon: 'plugins' },
];
