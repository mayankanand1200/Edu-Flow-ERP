import { Moon, Sun } from 'lucide-react';

interface ThemeToggleButtonProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  compactOnMobile?: boolean;
}

export function ThemeToggleButton({
  theme,
  onToggleTheme,
  compactOnMobile = false,
}: ThemeToggleButtonProps) {
  const isDark = theme === 'dark';
  const nextLabel = isDark ? 'Light' : 'Dark';

  return (
    <button
      type="button"
      onClick={onToggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 sm:px-2.5 sm:py-2"
    >
      {isDark ? (
        <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
      ) : (
        <Moon className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
      )}
      <span className={compactOnMobile ? 'hidden sm:inline' : 'inline'}>
        {nextLabel}
      </span>
    </button>
  );
}
