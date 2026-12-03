export function BookmarkIcon({ filled, compact = false }: { filled: boolean; compact?: boolean }) {
  return <svg className={compact ? 'number-bookmark' : undefined} viewBox={compact ? '3 1 18 22' : '0 0 24 24'}
    aria-hidden="true" focusable="false" fill={filled ? 'currentColor' : 'none'} stroke="currentColor"
    strokeWidth={compact ? 2.3 : 1.7} strokeLinejoin="round">
    <path d="M6 3.5h12v17l-6-4-6 4z"/>
  </svg>;
}
