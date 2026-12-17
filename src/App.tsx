import { useEffect, useState } from 'react';
import { BlueprintArchitectureView } from './components/BlueprintArchitectureView';
import { CognitiveDataLayerView } from './components/CognitiveDataLayerView';
import { CollegePortalPages } from './components/CollegePortalPages';
import { LandingPage } from './components/LandingPage';
import { LoginPage, type AuthenticatedSession } from './components/LoginPage';
import { OperationsPortalView } from './components/OperationsPortalView';
import { SwarmCommandView } from './components/SwarmCommandView';
import { TopBar, type WorkspaceTab } from './components/TopBar';
import { UniversityExamPortal } from './components/UniversityExamPortal';
import { AGENT_SPECS, ROLE_PROFILES } from './core/blueprintData';
import { resolveEffectiveTheme, type ThemePreference } from './core/engines';
import { safeParseJsonResponse } from './lib/safeFetch';
import type {
  AgentId,
  InstitutionalSnapshot,
  SwarmExecutionResponse,
  UserRole,
} from './core/types';

type AppPage = 'landing' | 'college_portal' | 'login' | 'workspace';

const THEME_STORAGE_KEY = 'eduflow_erp_theme';

function readInitialThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'system';
}

function readSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function getInitialAppState(): {
  page: AppPage;
  session: AuthenticatedSession | null;
} {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const paramRole = params.get('role') as UserRole | null;
      const validRoles: UserRole[] = [
        'student',
        'faculty',
        'admin',
        'college',
      ];
      const role =
        paramRole && validRoles.includes(paramRole) ? paramRole : 'student';
      const profile = ROLE_PROFILES[role];
      return {
        page: 'workspace',
        session: {
          token: 'AUTO-SESSION',
          role,
          actorId: profile.actorId,
          actorName: profile.actorName,
          email: '',
        },
      };
    }
  }
  return { page: 'landing', session: null };
}

export default function App() {
  const initial = getInitialAppState();
  const [page, setPage] = useState<AppPage>(initial.page);
  const [loginPreselectRole, setLoginPreselectRole] = useState<UserRole>(
    initial.session?.role ?? 'student'
  );
  const [session, setSession] = useState<AuthenticatedSession | null>(
    initial.session
  );

  const activeRole: UserRole = session?.role ?? 'student';
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(
    initial.session?.role === 'student' ? 'university' : 'operations'
  );

  const [data, setData] = useState<InstitutionalSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const [promptDraft, setPromptDraft] = useState(
    ROLE_PROFILES[activeRole].samplePrompts[0]
  );
  const [swarmHistory, setSwarmHistory] = useState<SwarmExecutionResponse[]>([]);
  const [swarmLoading, setSwarmLoading] = useState(false);
  const [swarmError, setSwarmError] = useState<string | null>(null);

  const [themePreference, setThemePreference] = useState<ThemePreference>(
    readInitialThemePreference
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(
    readSystemPrefersDark
  );

  const effectiveTheme = resolveEffectiveTheme(themePreference, systemPrefersDark);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => {
      setSystemPrefersDark(event.matches);
    };
    setSystemPrefersDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isDark = effectiveTheme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = effectiveTheme;
  }, [effectiveTheme]);

  function handleToggleTheme() {
    const nextTheme: ThemePreference =
      effectiveTheme === 'dark' ? 'light' : 'dark';
    setThemePreference(nextTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Ignore storage errors
    }
  }

  useEffect(() => {
    let active = true;
    fetch('/api/state')
      .then(async (res) => {
        const parsed = await safeParseJsonResponse<InstitutionalSnapshot>(res);
        if (!parsed.ok || !parsed.data) {
          throw new Error(parsed.error ?? `HTTP ${res.status}`);
        }
        return parsed.data;
      })
      .then((snapshot) => {
        if (active) {
          setData(snapshot);
          setLoadError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setLoadError(
            err instanceof Error ? err.message : 'Failed to load institutional state'
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  function handleNavigateLogin(preselectRole?: UserRole) {
    if (preselectRole) {
      setLoginPreselectRole(preselectRole);
    }
    setPage('login');
  }

  function handleLoginSuccess(nextSession: AuthenticatedSession) {
    setSession(nextSession);
    setPromptDraft(ROLE_PROFILES[nextSession.role].samplePrompts[0]);
    setSwarmHistory([]);
    setSwarmError(null);
    setActiveTab(nextSession.role === 'student' ? 'university' : 'operations');
    setPage('workspace');
  }

  async function handleSignOut() {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: activeRole,
          actorId: session?.actorId ?? ROLE_PROFILES[activeRole].actorId,
        }),
      });
    } catch {
      // Non-blocking logout audit
    }
    const prevRole = activeRole;
    setSession(null);
    setLoginPreselectRole(prevRole);
    setPage('login');
  }

  async function handleResetDemo() {
    setResetting(true);
    try {
      const res = await fetch('/api/reset', { method: 'POST' });
      const parsed = await safeParseJsonResponse<InstitutionalSnapshot>(res);
      if (parsed.ok && parsed.data) {
        setData(parsed.data);
        setSwarmHistory([]);
        setSwarmError(null);
      }
    } finally {
      setResetting(false);
    }
  }

  async function handleExecuteSwarm(prompt: string) {
    setSwarmLoading(true);
    setSwarmError(null);
    try {
      const res = await fetch('/api/swarm/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, role: activeRole }),
      });
      const parsed = await safeParseJsonResponse<{
        execution?: SwarmExecutionResponse;
        state?: InstitutionalSnapshot;
        error?: string;
      }>(res);
      if (!parsed.ok || !parsed.data?.execution) {
        setSwarmError(
          parsed.error ?? parsed.data?.error ?? 'Failed to execute multi-agent swarm.'
        );
        return;
      }
      setSwarmHistory((prev) => [parsed.data!.execution!, ...prev]);
      if (parsed.data.state) {
        setData(parsed.data.state);
      }
    } catch (err: unknown) {
      setSwarmError(
        err instanceof Error ? err.message : 'Network error calling Swarm API'
      );
    } finally {
      setSwarmLoading(false);
    }
  }

  function handleSendPromptToSwarm(prompt: string) {
    setPromptDraft(prompt);
    setActiveTab('swarm');
  }

  function handleTestAgentFromBlueprint(agentId: AgentId) {
    const spec = AGENT_SPECS.find((a) => a.id === agentId);
    if (!spec) return;
    const defaultPrompts: Record<AgentId, string> = {
      supervisor: ROLE_PROFILES[activeRole].samplePrompts[0],
      agent_1:
        'Retrieve my enrolled CS601 syllabus notes from the RAG Knowledge Base and summarize Raft consensus.',
      agent_2:
        'Check attendance across CS601 and CS602 and trigger alerts if any student is below 75%.',
      agent_3:
        'Use the Grading Engine to calculate Semester 6 SGPA and CGPA for STU-2026-001.',
      agent_4:
        'List the current conflict-free timetable slots and room allocations.',
      agent_5:
        'Inspect faculty course allocations for FAC-101 and run rubric evaluation on CS601.',
      agent_6:
        'Check RFID circulation status and calculate exact overdue library fines for STU-2026-001.',
      agent_7:
        'Evaluate placement eligibility and skill gaps for STU-2026-001 across active drives.',
      agent_8:
        'Compile department-wise student metrics, pending fee balances, and recent audit trails.',
    };
    setPromptDraft(defaultPrompts[agentId]);
    setActiveTab('swarm');
  }

  if (page === 'landing') {
    return (
      <LandingPage
        theme={effectiveTheme}
        onToggleTheme={handleToggleTheme}
        onNavigateLogin={handleNavigateLogin}
        onOpenCollegePortal={() => setPage('college_portal')}
        onEnterDemoWorkspace={() => {
          if (session) {
            setPage('workspace');
          } else {
            handleNavigateLogin('student');
          }
        }}
      />
    );
  }

  if (page === 'college_portal') {
    return (
      <CollegePortalPages
        data={data}
        theme={effectiveTheme}
        onToggleTheme={handleToggleTheme}
        onRefreshState={setData}
        onBackToLanding={() => setPage('landing')}
        onNavigateLogin={handleNavigateLogin}
      />
    );
  }

  if (page === 'login' || !session) {
    return (
      <LoginPage
        initialRole={loginPreselectRole}
        theme={effectiveTheme}
        onToggleTheme={handleToggleTheme}
        onBackToLanding={() => setPage('landing')}
        onLoginSuccess={handleLoginSuccess}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <TopBar
        activeRole={activeRole}
        actorId={session.actorId}
        actorName={session.actorName}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        notificationCount={data?.notifications.length ?? 0}
        onResetDemo={handleResetDemo}
        resetting={resetting}
        onGoHome={() => setPage('landing')}
        onSignOut={handleSignOut}
        theme={effectiveTheme}
        onToggleTheme={handleToggleTheme}
      />

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {loadError ? (
          <div
            role="alert"
            className="mx-auto max-w-2xl rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
          >
            Failed to connect to Edu Flow ERP backend: {loadError}
          </div>
        ) : !data ? (
          <div className="mx-auto max-w-6xl space-y-4">
            <div className="h-32 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          </div>
        ) : activeTab === 'university' ? (
          <UniversityExamPortal
            faculty={data.faculty}
            actorId={session.actorId}
            actorName={session.actorName}
            actorEmail={session.email}
            onLogout={handleSignOut}
            onChangePasswordRequested={() => {
              void handleSignOut();
            }}
          />
        ) : activeTab === 'swarm' ? (
          <SwarmCommandView
            activeRole={activeRole}
            promptDraft={promptDraft}
            onChangePromptDraft={setPromptDraft}
            history={swarmHistory}
            onExecuteSwarm={handleExecuteSwarm}
            loading={swarmLoading}
            error={swarmError}
          />
        ) : activeTab === 'operations' ? (
          <OperationsPortalView
            activeRole={activeRole}
            actorId={session.actorId}
            sessionToken={session.token}
            data={data}
            onRefreshState={setData}
            onUpdateSession={setSession}
            onSendToSwarm={handleSendPromptToSwarm}
          />
        ) : activeTab === 'architecture' ? (
          <BlueprintArchitectureView
            onTestAgentInSwarm={handleTestAgentFromBlueprint}
          />
        ) : (
          <CognitiveDataLayerView activeRole={activeRole} data={data} />
        )}
      </main>
    </div>
  );
}
