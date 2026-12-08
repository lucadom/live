type Props = {
  setName: string
  onHome: () => void
  onAdd: () => void
  onSave: () => void
  onSettings: () => void
}

export function MixerHeader({ setName, onHome, onAdd, onSave, onSettings }: Props) {
  return (
    <header className="mixer-toolbar">
      <div className="mixer-identity">
        <span className="status-light" aria-hidden="true" />
        <div className="mixer-identity-text">
          <span className="toolbar-label" title={`Live Mixer - ${setName}`}>LIVE MIXER - {setName}</span>
        </div>
      </div>
      <nav className="mixer-actions" aria-label="Set actions">
        <button className="toolbar-button toolbar-icon" onClick={onHome} aria-label="Home" title="Home">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <button className="toolbar-button toolbar-icon toolbar-add" onClick={onAdd} aria-label="Add audio" title="Add audio">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
        <button className="toolbar-button toolbar-icon" onClick={onSettings} aria-label="Settings" title="Settings">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
            <circle cx="12" cy="12" r="7" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
        <button className="toolbar-button toolbar-icon toolbar-save" onClick={onSave} aria-label="Save set" title="Save set">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 3h13l4 4v14H3V3h1zm3 0v6h9V3M7 21v-8h10v8" />
          </svg>
        </button>
      </nav>
    </header>
  )
}
