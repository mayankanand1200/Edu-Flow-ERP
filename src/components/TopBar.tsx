import { useState } from 'react';
import {
  Cpu,
  Database,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  RotateCcw,
  Terminal,
  X,
} from 'lucide-react';
import { ROLE_PROFILES } from '../core/blueprintData';
import type { UserRole } from '../core/types';
import { ThemeToggleButton } from './ThemeToggleButton';

export type WorkspaceTab =
  | 'university'
  | 'swarm'
  | 'operations'
  | 'architecture'
  | 'cognitive';

interface TopBarProps {
  activeRole: UserRole;
  actorId: string;
  actorName: string;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  notificationCount: number;
  onResetDemo: () => void;
  resetting: boolean;
  onGoHome: () => void;
  onSignOut: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: typeof Terminal;
  studentOnly?: boolean;
}> = [
  { id: 'university', label: 'Exam Portal', icon: GraduationCap, studentOnly: true },
  { id: 'swarm', label: 'Swarm Command', icon: Terminal },
  { id: 'operations', label: 'Academic Ops', icon: LayoutDashboard },
  { id: 'architecture', label: 'Architecture', icon: Layers },
  { id: 'cognitive', label: 'Cognitive Layer', icon: Database },
];

export function TopBar({
  activeRole,
  actorId,
  actorName,
  activeTab,
  onSelectTab,
  notificationCount,
  onResetDemo,
  resetting,
  onGoHome,
  onSignOut,
  theme,
  onToggleTheme,
}: TopBarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const profile = ROLE_PROFILES[activeRole];
  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.studentOnly || activeRole === 'student'
  );

  return (
    <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-2 sm:gap-4">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onGoHome}
              className="flex items-center gap-2 text-left shrink-0 sm:gap-2.5"
              title="Go to Edu Flow ERP Landing Page"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-sky-600 sm:h-8 sm:w-8">
                <Cpu className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              </span>
              <span className="font-display text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap dark:text-slate-100 sm:text-base">
                Edu Flow ERP
              </span>
            </button>
          </div>

          <nav
            aria-label="Workspace navigation"
            className="hidden items-center gap-1 lg:flex"
          >
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 xl:gap-2 xl:px-3 ${
                    isActive
                      ? 'bg-slate-900 text-white dark:bg-sky-600'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.id === 'cognitive' && notificationCount > 0 && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        isActive
                          ? 'text-sky-200'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {notificationCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1 shrink-0 sm:gap-2">
            <ThemeToggleButton
              theme={theme}
              onToggleTheme={onToggleTheme}
              compactOnMobile
            />

            <button
              type="button"
              onClick={onResetDemo}
              disabled={resetting}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 sm:gap-1.5 sm:px-3 sm:py-2"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="sm:hidden">{resetting ? '...' : 'Reset'}</span>
              <span className="hidden sm:inline">
                {resetting ? 'Resetting...' : 'Reset Data'}
              </span>
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2 py-1.5 text-xs font-medium text-white transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0 sm:gap-1.5 sm:px-3 sm:py-2"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Switch Portal / Sign Out</span>
              <span className="sm:hidden">Sign Out</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close header menu' : 'Open header menu'}
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 sm:p-2 lg:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Authenticated Session Context Strip (strictly reflects logged-in role) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 py-2 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {profile.portalTitle}
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-slate-700 dark:text-slate-300">
              {actorId}
            </span>
            <span
              className="hidden text-slate-300 dark:text-slate-700 sm:inline"
              aria-hidden="true"
            >
              ·
            </span>
            <span>{actorName}</span>
          </div>
          <div className="hidden text-slate-500 dark:text-slate-400 md:block">
            IAM Scope: {profile.clearanceSummary}
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="space-y-2 border-t border-slate-100 py-3 dark:border-slate-800 lg:hidden">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Workspace Views
            </p>
            <nav
              aria-label="Mobile workspace navigation"
              className="grid grid-cols-1 gap-1.5 sm:grid-cols-2"
            >
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'bg-slate-50 text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'cognitive' && notificationCount > 0 && (
                      <span className="font-mono tabular-nums">{notificationCount}</span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        )}
      </div>
    </header>
  );
}
