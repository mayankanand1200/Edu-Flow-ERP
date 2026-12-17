import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Cpu,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { UserRole } from '../core/types';
import { safeParseJsonResponse } from '../lib/safeFetch';
import { ThemeToggleButton } from './ThemeToggleButton';

export interface AuthenticatedSession {
  token: string;
  role: UserRole;
  actorId: string;
  actorName: string;
  email: string;
}

interface LoginPageProps {
  initialRole?: UserRole;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onBackToLanding: () => void;
  onLoginSuccess: (session: AuthenticatedSession) => void;
}

const PORTAL_META: Record<
  UserRole,
  {
    label: string;
    subtitle: string;
    placeholderId: string;
    icon: typeof GraduationCap;
  }
> = {
  student: {
    label: 'Student Portal',
    subtitle:
      'Access university exam forms, fee payments, study plans, RAG notes, attendance & SGPA/CGPA',
    placeholderId: 'Roll number or campus email',
    icon: GraduationCap,
  },
  faculty: {
    label: 'Faculty Portal',
    subtitle:
      'Manage QR attendance, internal marks, timetable constraints & rubric grading',
    placeholderId: 'Faculty ID or campus email',
    icon: UserCheck,
  },
  admin: {
    label: 'Admin Dashboard',
    subtitle:
      'Full IAM clearance for student registry, credential control, fee ledger & audit trails',
    placeholderId: 'Admin username or campus email',
    icon: ShieldCheck,
  },
  college: {
    label: 'College Portal',
    subtitle:
      'Manage campus departments, notices, admissions queue, timetable & Library & Placement Terminal',
    placeholderId: 'College staff ID or email',
    icon: Building2,
  },
};

type AuthViewMode = 'signin' | 'forgot_request' | 'forgot_verify';

export function LoginPage({
  initialRole = 'student',
  theme,
  onToggleTheme,
  onBackToLanding,
  onLoginSuccess,
}: LoginPageProps) {
  const [selectedRole, setSelectedRole] = useState<UserRole>(initialRole);
  const [actorId, setActorId] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const [authMode, setAuthMode] = useState<AuthViewMode>('signin');
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('');
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [issuedCodeHint, setIssuedCodeHint] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const portalMeta = PORTAL_META[selectedRole];

  function handleSelectPortal(role: UserRole) {
    setSelectedRole(role);
    setError(null);
    setSuccessNotice(null);
  }

  function openForgotPassword() {
    setAuthMode('forgot_request');
    setRecoveryIdentifier(actorId.trim());
    setMaskedEmail(null);
    setIssuedCodeHint(null);
    setVerificationCode('');
    setNewPassword('');
    setConfirmPassword('');
    setError(null);
    setSuccessNotice(null);
  }

  function returnToSignIn() {
    setAuthMode('signin');
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!actorId.trim() || !password.trim()) {
      setError('Please enter both your institutional ID/email and password.');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccessNotice(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: selectedRole,
          actorId: actorId.trim(),
          password,
        }),
      });
      const parsed = await safeParseJsonResponse<{
        session?: AuthenticatedSession;
        error?: string;
      }>(res);
      if (!parsed.ok || !parsed.data?.session) {
        setError(parsed.error ?? parsed.data?.error ?? 'Authentication failed.');
        return;
      }
      onLoginSuccess(parsed.data.session);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reach authentication server.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestRecoveryCode(e: React.FormEvent) {
    e.preventDefault();
    if (!recoveryIdentifier.trim()) {
      setError('Enter your institutional ID or campus email.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: selectedRole,
          identifier: recoveryIdentifier.trim(),
        }),
      });
      const parsed = await safeParseJsonResponse<{
        ok?: boolean;
        maskedEmail?: string;
        demoVerificationCode?: string;
        error?: string;
      }>(res);
      if (!parsed.ok || !parsed.data?.ok) {
        setError(
          parsed.error ??
            parsed.data?.error ??
            'Failed to issue password recovery code.'
        );
        return;
      }
      setMaskedEmail(parsed.data.maskedEmail ?? null);
      setIssuedCodeHint(parsed.data.demoVerificationCode ?? null);
      setAuthMode('forgot_verify');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to reach recovery service.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!verificationCode.trim() || !newPassword || !confirmPassword) {
      setError('Enter the verification code and both password fields.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: selectedRole,
          identifier: recoveryIdentifier.trim(),
          code: verificationCode.trim(),
          newPassword,
          confirmPassword,
        }),
      });
      const parsed = await safeParseJsonResponse<{
        ok?: boolean;
        message?: string;
        error?: string;
      }>(res);
      if (!parsed.ok || !parsed.data?.ok) {
        setError(parsed.error ?? parsed.data?.error ?? 'Password reset failed.');
        return;
      }
      setActorId(recoveryIdentifier.trim());
      setPassword('');
      setAuthMode('signin');
      setSuccessNotice(
        parsed.data.message ??
          'Password updated. Sign in with your new password.'
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to complete password reset.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={onBackToLanding}
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap dark:text-slate-100"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-sky-600">
              <Cpu className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>Edu Flow ERP</span>
          </button>

          <div className="flex items-center gap-2">
            <ThemeToggleButton
              theme={theme}
              onToggleTheme={onToggleTheme}
              compactOnMobile
            />
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 sm:py-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Home</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 pb-5 dark:border-slate-800">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              {authMode === 'signin'
                ? 'Sign in to Edu Flow ERP'
                : 'Reset Portal Password'}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {authMode === 'signin'
                ? 'Choose your campus entry portal to authenticate and establish IAM scope.'
                : 'Verify your institutional account to receive a one-time recovery code.'}
            </p>
          </div>

          <div className="mt-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Select Portal
            </p>
            <div
              className="mt-2 grid grid-cols-2 gap-2"
              role="radiogroup"
              aria-label="Login Portal Selection"
            >
              {(Object.keys(PORTAL_META) as UserRole[]).map((role) => {
                const item = PORTAL_META[role];
                const Icon = item.icon;
                const active = selectedRole === role;
                return (
                  <button
                    key={role}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleSelectPortal(role)}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'border-sky-600 bg-sky-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-400">
              {portalMeta.subtitle}
            </p>
          </div>

          {successNotice && (
            <div
              role="status"
              className="mt-5 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{successNotice}</span>
            </div>
          )}

          {authMode === 'signin' && (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="login-actor-id"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Institutional ID or Campus Email
                </label>
                <input
                  id="login-actor-id"
                  type="text"
                  autoComplete="username"
                  value={actorId}
                  onChange={(e) => setActorId(e.target.value)}
                  placeholder="mayank"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-950"
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Portal Password
                  </label>
                  <button
                    type="button"
                    onClick={openForgotPassword}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Forgot Password?
                  </button>
                </div>
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="mayank"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-950"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Verifying Credentials...</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    <span>Sign In to {portalMeta.label}</span>
                  </>
                )}
              </button>
            </form>
          )}

          {authMode === 'forgot_request' && (
            <form onSubmit={handleRequestRecoveryCode} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="recovery-identifier"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Institutional ID or Campus Email ({portalMeta.label})
                </label>
                <input
                  id="recovery-identifier"
                  type="text"
                  value={recoveryIdentifier}
                  onChange={(e) => setRecoveryIdentifier(e.target.value)}
                  placeholder="mayank"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-950"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={returnToSignIn}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Back to Sign In
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-sky-700 disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Issuing Recovery Code...</span>
                    </>
                  ) : (
                    <>
                      <KeyRound className="h-4 w-4" aria-hidden="true" />
                      <span>Send Recovery Code</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {authMode === 'forgot_verify' && (
            <form onSubmit={handleResetPassword} className="mt-6 space-y-4">
              <div className="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
                <div>
                  Recovery code dispatched to{' '}
                  <span className="font-mono font-semibold">
                    {maskedEmail ?? 'campus email'}
                  </span>
                  .
                </div>
                {issuedCodeHint && (
                  <div className="mt-1">
                    Verification Code:{' '}
                    <span className="font-mono font-bold">{issuedCodeHint}</span>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="recovery-code"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  6-Digit Verification Code
                </label>
                <input
                  id="recovery-code"
                  type="text"
                  inputMode="numeric"
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value)}
                  placeholder="mayank"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-950"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reset-new-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    New Password (min 8 chars)
                  </label>
                  <input
                    id="reset-new-password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="mayank"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-950"
                  />
                </div>
                <div>
                  <label
                    htmlFor="reset-confirm-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="reset-confirm-password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="mayank"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-950"
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={returnToSignIn}
                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Updating Password...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>Update Password</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
