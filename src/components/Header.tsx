import React, { useEffect, useState } from 'react'
import { Download, RefreshCw, History, Settings, Info, BarChart3, LogOut } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import packageJson from '../../package.json'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface DragRegionStyle extends React.CSSProperties {
  WebkitAppRegion?: 'drag' | 'no-drag'
}

interface HeaderProps {
  activeTab: 'converter' | 'history' | 'settings' | 'about' | 'dashboard'
  setActiveTab: (tab: 'converter' | 'history' | 'settings' | 'about' | 'dashboard') => void
  historyCount: number
  activeDownloadsCount: number
  onToggleQueue: () => void
  isAdmin: boolean
}

export function Header({ activeTab, setActiveTab, historyCount, activeDownloadsCount, onToggleQueue, isAdmin }: HeaderProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [isInstallable, setIsInstallable] = useState(false)

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
      setIsInstallable(true)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    }
  }, [])

  const handleInstallClick = async () => {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === 'accepted') {
      setIsInstallable(false)
    }
    setDeferredPrompt(null)
  }

  return (
    <header className="sticky top-0 z-50 backdrop-blur-xl bg-[#08080a]/80 border-b border-white/[0.06] transition-all flex flex-col">
      {/* Electron Drag Region */}
      <div className="w-full h-8 flex-shrink-0" style={{ WebkitAppRegion: 'drag' } as DragRegionStyle} />

      <div className="max-w-6xl mx-auto px-6 pb-3 pt-1 w-full flex flex-col md:flex-row items-center justify-between gap-4 md:gap-0">

        {/* Brand Logo */}
        <div className="flex items-center gap-2.5 group cursor-pointer" onClick={() => setActiveTab('converter')}>
          <img
            src="./icon-192x192.png"
            alt="ConvertTube Logo"
            className="w-9 h-9 rounded-xl shadow-lg shadow-brand-500/20 group-hover:scale-105 transition-transform duration-200 object-cover"
          />
          <div className="flex items-baseline">
            <span className="text-xl font-extrabold tracking-tight text-white">
              Convert<span className="text-brand-500">Tube</span>
            </span>
          </div>
        </div>

        {/* Global Navigation */}
        <nav className="flex items-center p-1 bg-black/40 rounded-full border border-white/[0.04] shadow-inner max-w-full overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveTab('converter')}
            className={`flex-none px-5 py-1.5 rounded-full text-xs tracking-wide transition-all duration-200 flex items-center justify-center gap-1.5 ${activeTab === 'converter'
              ? 'font-semibold bg-white/[0.12] text-white shadow-sm'
              : 'font-medium text-neutral-400 hover:text-neutral-200 hover:bg-white/[0.04]'
              }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Converter
          </button>

          <button
            onClick={() => setActiveTab('history')}
            className={`flex-none px-5 py-1.5 rounded-full text-xs tracking-wide transition-all duration-200 flex items-center justify-center gap-1.5 ${activeTab === 'history'
              ? 'font-semibold bg-white/[0.12] text-white shadow-sm'
              : 'font-medium text-neutral-400 hover:text-neutral-200 hover:bg-white/[0.04]'
              }`}
          >
            <History className="w-3.5 h-3.5" />
            Histórico
            <span className="bg-white/[0.08] px-1.5 py-0.5 rounded-md text-[10px] text-neutral-300 font-bold ml-0.5">
              {historyCount}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('settings')}
            className={`flex-none px-5 py-1.5 rounded-full text-xs tracking-wide transition-all duration-200 flex items-center justify-center gap-1.5 ${activeTab === 'settings'
              ? 'font-semibold bg-white/[0.12] text-white shadow-sm'
              : 'font-medium text-neutral-400 hover:text-neutral-200 hover:bg-white/[0.04]'
              }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Configurações
          </button>

          <button
            onClick={() => setActiveTab('about')}
            className={`flex-none px-5 py-1.5 rounded-full text-xs tracking-wide transition-all duration-200 flex items-center justify-center gap-1.5 ${activeTab === 'about'
              ? 'font-semibold bg-white/[0.12] text-white shadow-sm'
              : 'font-medium text-neutral-400 hover:text-neutral-200 hover:bg-white/[0.04]'
              }`}
          >
            <Info className="w-3.5 h-3.5" />
            Sobre
          </button>

          {isAdmin && (
            <button
              onClick={() => setActiveTab('dashboard')}
              className={`flex-none px-5 py-1.5 rounded-full text-xs tracking-wide transition-all duration-200 flex items-center justify-center gap-1.5 ${activeTab === 'dashboard'
                ? 'font-semibold bg-brand-500/20 text-brand-400 shadow-sm'
                : 'font-medium text-neutral-400 hover:text-neutral-200 hover:bg-white/[0.04]'
                }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Admin
            </button>
          )}
        </nav>

        {/* System Status & Quick Actions */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => supabase.auth.signOut()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/[0.06] bg-white/[0.04] text-neutral-400 hover:bg-white/[0.08] hover:text-white transition-all duration-300 text-xs font-semibold"
            title="Sair"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sair</span>
          </button>
          <button
            onClick={onToggleQueue}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border transition-all duration-300 text-xs font-semibold ${activeDownloadsCount > 0
              ? 'bg-brand-500/20 border-brand-500/30 text-brand-400 shadow-[0_0_15px_rgba(239,68,68,0.2)]'
              : 'bg-white/[0.04] border-white/[0.06] text-neutral-400 hover:bg-white/[0.08] hover:text-white'
              }`}
            title="Fila de Downloads"
          >
            <Download className={`w-3.5 h-3.5 ${activeDownloadsCount > 0 ? 'animate-bounce' : ''}`} />
            <span>Fila</span>
            {activeDownloadsCount > 0 && (
              <span className="bg-brand-500 text-white px-1.5 rounded-md text-[10px] ml-0.5 animate-pulse">
                {activeDownloadsCount}
              </span>
            )}
          </button>

          {isInstallable ? (
            <button
              onClick={handleInstallClick}
              className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-brand-500/10 border border-brand-500/20 text-brand-400 hover:bg-brand-500/20 transition-colors text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Instalar App</span>
            </button>
          ) : (
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>v{packageJson.version}</span>
            </div>
          )}
        </div>

      </div>
    </header>
  )
}
