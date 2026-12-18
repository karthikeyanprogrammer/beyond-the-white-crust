const paths = {
  overview: '<path d="m3 9 9-5 9 5-9 5z"/><path d="m3 13 9 5 9-5M3 17l9 5 9-5"/>',
  measurement: '<path d="M9 3h6v9H9zM12 12v6m-3 3h6M4 10v4m16-4v4"/>',
  spatial: '<path d="M4 4v16h16M8 5v1m5-1v1m5-1v1M18 10v1m0 4v1"/><circle cx="9" cy="14" r="1"/><circle cx="13" cy="10" r="1"/><circle cx="18" cy="9" r="1"/>',
  analysis: '<path d="M4 20h16M5 15l5-6 4 3 5-8M4 12h16"/><circle cx="14" cy="12" r="1.5"/>',
  accumulation: '<path d="m3 7 9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4"/><path d="M12 11v10"/>',
  evaporation: '<path d="M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6M5 15c3-3 5 3 8 0s4 0 6 0M9 10c-3-3 3-3 0-6m6 6c-3-3 3-3 0-6"/>',
  simulation: '<path d="M5 4v16M12 4v16m7-16v16M3 8h4m3 7h4m3-5h4"/>',
  management: '<path d="m4 10 8-5 8 5-8 5zM4 14l8 5 8-5"/><circle cx="12" cy="10" r="1"/>',
  validation: '<path d="M4 4v16h16M7 15l4-4 3 2 6-7m-5 0h5v5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m9 3-1 3-3 1-2 3 2 2-1 3 2 3 3-1 2 3h3l1-3 3-1 2-3-2-2 1-3-2-3-3 1-2-3z"/>',
  menu: '<path d="M6 8h12M6 12h12M6 16h8"/>',
  fullscreen: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  restore: '<path d="M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1 .7-1.5 1.2-1.5 2.5m0 2.5h.01"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
}

export function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
}
