import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { BrandMark, IconTanya } from './Icons';

export function Titlebar() {
  const { setRightPanel, rightPanel, copy, updateState } = useApp();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!window.auva) return;
    window.auva.isMaximized().then(setMaximized);
    return window.auva.onMaximizeChange(setMaximized);
  }, []);

  return (
    <header className="titlebar">
      <div className="titlebar-left">
        <BrandMark size={22} />
        <span className="titlebar-brand">AuvaDesk</span>
        <span className="titlebar-version">v{updateState.currentVersion}</span>
      </div>

      <div className="titlebar-center">
        <button
          type="button"
          className="cmd-trigger"
          onClick={() => setRightPanel(rightPanel === 'tanya' ? 'closed' : 'tanya')}
          aria-label={copy.nav.tanya}
        >
          <IconTanya size={14} />
          <span>{copy.nav.tanya}</span>
          <span className="kbd-hint">Ctrl+K</span>
        </button>
      </div>

      <div className="window-controls">
        <button
          type="button"
          className="win-btn"
          onClick={() => window.auva?.windowControl('minimize')}
          aria-label="Minimize window"
          title="Minimize"
        >
          <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M2 6h8" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
        <button
          type="button"
          className="win-btn"
          onClick={() => window.auva?.windowControl('maximize')}
          aria-label={maximized ? 'Restore window' : 'Maximize window'}
          title={maximized ? 'Restore' : 'Maximize'}
        >
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <rect x="2.2" y="2.2" width="7.6" height="7.6" rx="1" stroke="currentColor" strokeWidth="1.3" />
          </svg>
        </button>
        <button
          type="button"
          className="win-btn close"
          onClick={() => window.auva?.windowControl('close')}
          aria-label="Close window"
          title="Close"
        >
          <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
            <path d="m2.5 2.5 7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </header>
  );
}
