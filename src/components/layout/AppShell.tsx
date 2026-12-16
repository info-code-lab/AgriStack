import React, {useEffect, useState} from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FilePlus2,
  Files,
  HelpCircle,
  History,
  LayoutDashboard,
  LayoutGrid,
  Menu,
  Palette,
  Settings,
  ShieldCheck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {useOnlineStatus} from '../../hooks/useOnlineStatus';
import {useAppState, type AppRoute} from '../../stores/AppStateContext';
import {PWAInstallButton} from '../feedback/PWAInstallButton';

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{className?: string}>;
}

const NAV_ITEMS: NavItem[] = [
  {id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard},
  {id: 'create', label: 'Create Farmer ID', icon: FilePlus2},
  {id: 'bulk', label: 'Bulk ID Generator', icon: Files},
  {id: 'template-studio', label: 'Template Studio', icon: Palette},
  {id: 'templates', label: 'My Templates', icon: LayoutGrid},
  {id: 'session-history', label: 'Session History', icon: History},
  {id: 'settings', label: 'Settings', icon: Settings},
  {id: 'privacy', label: 'Privacy & Security', icon: ShieldCheck},
  {id: 'help', label: 'Help / User Guide', icon: BookOpen},
];

const ROUTE_TITLES: Record<AppRoute, string> = {
  dashboard: 'Dashboard',
  create: 'Create Farmer ID',
  review: 'Data Review & Verification',
  'card-preview': 'Card Preview & Export',
  bulk: 'Bulk ID Generator',
  'template-studio': 'Template Studio',
  templates: 'My Templates',
  'session-history': 'Session History',
  settings: 'Settings',
  privacy: 'Privacy & Security',
  help: 'Help & User Guide',
};

export const AppShell: React.FC<{children: React.ReactNode}> = ({children}) => {
  const {route, setRoute, activeRecord, filesProcessedCount, cardsGeneratedCount} = useAppState();
  const isOnline = useOnlineStatus();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    window.scrollTo({top: 0, left: 0, behavior: 'instant'});
  }, [route]);

  const isActiveNav = (id: AppRoute): boolean => {
    if (id === 'create' && (route === 'create' || route === 'review' || route === 'card-preview')) {
      return true;
    }
    return route === id;
  };

  const handleNavigate = (target: AppRoute) => {
    setRoute(target);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Primary Sidebar Navigation"
        className={`hidden lg:flex sticky top-0 h-screen flex-col border-r border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900 transition-[width] duration-200 shrink-0 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="h-14 flex items-center justify-between px-4 border-b border-stone-200 dark:border-stone-800">
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="flex items-center gap-2.5 text-left min-w-0 focus-visible:outline-2 focus-visible:outline-emerald-700 rounded"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-800 text-white shrink-0">
              <CreditCard className="h-4 w-4" aria-hidden="true" />
            </span>
            {!sidebarCollapsed && (
              <span className="font-display text-sm font-bold tracking-tight text-stone-900 dark:text-stone-100 truncate">
                Farmer ID Studio
              </span>
            )}
          </button>
          <button
            type="button"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5" aria-label="Main Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActiveNav(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                    : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800/70 dark:hover:text-stone-100'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-emerald-800 dark:text-emerald-400' : 'text-stone-500 dark:text-stone-400'
                  }`}
                />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Active session footnote in sidebar */}
        {!sidebarCollapsed && (
          <div className="border-t border-stone-200 dark:border-stone-800 px-4 py-3 text-xs text-stone-500 dark:text-stone-400 space-y-1">
            <div className="flex items-center justify-between">
              <span>Online extraction</span>
              <span className="font-mono tabular-nums text-stone-700 dark:text-stone-300">
                {filesProcessedCount} PDF · {cardsGeneratedCount} Cards
              </span>
            </div>
            <p className="text-[11px] leading-snug text-stone-500 dark:text-stone-400">
              Ephemeral session · No server storage
            </p>
          </div>
        )}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true" aria-label="Mobile Navigation">
          <div
            className="fixed inset-0 bg-stone-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex w-72 max-w-[82vw] flex-col bg-white dark:bg-stone-900 border-r border-stone-200 dark:border-stone-800">
            <div className="h-14 flex items-center justify-between px-4 border-b border-stone-200 dark:border-stone-800">
              <span className="font-display text-sm font-bold text-stone-900 dark:text-stone-100">
                Farmer ID Studio
              </span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isActiveNav(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                        : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-14 flex items-center justify-between gap-4 border-b border-stone-200 bg-white/95 backdrop-blur-sm px-4 lg:px-6 dark:border-stone-800 dark:bg-stone-900/95">
          {/* Left: Mobile menu + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg p-2 -ml-2 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline font-display font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                Farmer ID Studio
              </span>
              <span className="hidden sm:inline text-stone-300 dark:text-stone-700" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-stone-700 dark:text-stone-200 truncate">
                {ROUTE_TITLES[route]}
              </span>
            </div>
          </div>

          {/* Right: Connectivity, Session Status, Install, Help, Settings */}
          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <div
              className="hidden md:flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400 whitespace-nowrap"
              aria-live="polite"
            >
              {isOnline ? (
                <>
                  <Wifi className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  <span>Online Extraction</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <span className="font-medium text-amber-700 dark:text-amber-300">Offline</span>
                </>
              )}
              <span className="text-stone-300 dark:text-stone-700" aria-hidden="true">
                ·
              </span>
              <span className="tabular-nums">
                {activeRecord
                  ? activeRecord.verifiedByUser
                    ? 'Record verified'
                    : 'Review pending'
                  : 'Empty session'}
              </span>
            </div>

            <PWAInstallButton compact />

            <button
              type="button"
              aria-label="Open Help and User Guide"
              onClick={() => handleNavigate('help')}
              className="rounded-lg p-2 text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100 transition-colors"
            >
              <HelpCircle className="h-4 w-4" />
            </button>

            <button
              type="button"
              aria-label="Open Settings"
              onClick={() => handleNavigate('settings')}
              className="rounded-lg p-2 text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100 transition-colors"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Active Offline Notice Bar when disconnected */}
        {!isOnline && (
          <div
            role="status"
            className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 dark:bg-amber-950/50 dark:border-amber-900 dark:text-amber-200 flex items-center justify-between gap-2"
          >
            <span>
              You are offline — internet access is required for online document extraction. Manual
              entry, template editing, and card exports remain available.
            </span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
