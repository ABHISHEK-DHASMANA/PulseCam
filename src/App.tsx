import React, { useState } from 'react';
import MeasurePage from './components/MeasurePage';
import HistoryPage from './components/HistoryPage';
import HowItWorks from './components/HowItWorks';
import PrivacyBadge from './components/PrivacyBadge';
import Disclaimer from './components/Disclaimer';

type Page = 'measure' | 'history' | 'how';

export default function App(): React.ReactElement {
  const [page, setPage] = useState<Page>('measure');

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col">
      {/* Top Navigation */}
      <nav className="sticky top-0 z-50 bg-slate-900/90 backdrop-blur border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-gradient-to-br from-rose-500 to-pink-600 rounded-lg flex items-center justify-center shadow-lg shadow-rose-500/30">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 text-white">
                  <path d="M12 21.593c-5.63-5.539-11-10.297-11-14.402 0-3.791 3.068-5.191 5.281-5.191 1.312 0 4.151.501 5.719 4.457 1.59-3.968 4.464-4.447 5.726-4.447 2.54 0 5.274 1.621 5.274 5.181 0 4.069-5.136 8.625-11 14.402z"/>
                </svg>
              </div>
              <span className="font-bold text-xl bg-gradient-to-r from-cyan-400 to-rose-400 bg-clip-text text-transparent">
                PulseCam
              </span>
            </div>

            {/* Nav Links */}
            <div className="flex items-center gap-1">
              {(['measure', 'history', 'how'] as Page[]).map((p) => (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                    page === p
                      ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  {p === 'measure' ? '❤️ Measure' : p === 'history' ? '📈 History' : '🔬 How It Works'}
                </button>
              ))}
            </div>

            <PrivacyBadge />
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6">
        {page === 'measure' && <MeasurePage />}
        {page === 'history' && <HistoryPage />}
        {page === 'how' && <HowItWorks />}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800 py-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <Disclaimer />
        </div>
      </footer>
    </div>
  );
}
