type Props = {
  direction: 'in' | 'out'
  active: boolean
  onClick: () => void
  master?: boolean
}

export function FadeButton({ direction, active, onClick, master = false }: Props) {
  const label = active
    ? `Stop ${master ? 'master ' : ''}fade`
    : `${master ? 'Master fade' : 'Fade'} ${direction}`

  return (
    <button
      className={`icon-button ${master ? 'master-fade ' : ''}${direction === 'in' ? 'fade-up' : 'fade-down'}`}
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
    >
      <span aria-hidden="true">{active ? '■' : direction === 'in' ? '↗' : '↘'}</span>
    </button>
  )
}
