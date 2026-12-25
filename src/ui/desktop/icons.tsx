/** Icônes au trait, 24 × 24. */
const PATHS = {
  terminal: 'M4 6l6 6-6 6M12 18h8',
  browser: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18',
  files: 'M3 19V5h6l2 3h10v11Z',
  plan: 'M9 3h6v5H9ZM3 16h6v5H3ZM15 16h6v5h-6ZM12 8v4M6 16v-4h12v4',
  board: 'M3 5h18v14H3ZM7 9h4M7 12h4M15 9v3l-4 4',
  pin: 'M9 3h6l-1 7 4 4H6l4-4ZM12 14v7',
  edit: 'M6 3h8l4 4v14H6ZM9 11h6M9 15h6',
  up: 'M12 20V5M5 11l7-7 7 7',
  back: 'M20 12H5M11 5l-7 7 7 7',
  forward: 'M4 12h15M13 5l7 7-7 7',
  reload: 'M19 8a8 8 0 1 0 1 6M20 3v6h-6',
  home: 'M4 11l8-7 8 7M6 10v10h12V10',
  min: 'M5 18h14',
  max: 'M5 5h14v14H5Z',
  restore: 'M8 8V4h12v12h-4M4 8h12v12H4Z',
  close: 'M5 5l14 14M19 5L5 19',
  settings: 'M4 7h9M19 7h1M16 4v6M4 17h1M11 17h9M8 14v6',
  leave: 'M13 4H5v16h8M10 12h11M17 8l4 4-4 4',
}
export type IconName = keyof typeof PATHS

export const Icon = ({ name }: { name: IconName }) => (
  <svg className="d-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
)
