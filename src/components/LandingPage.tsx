import { ArrowRight, Building2, Cpu, GraduationCap, ShieldCheck, UserCheck } from 'lucide-react';
import { AGENT_SPECS } from '../core/blueprintData';
import type { UserRole } from '../core/types';
import { ThemeToggleButton } from './ThemeToggleButton';

interface LandingPageProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigateLogin: (preselectRole?: UserRole) => void;
  onOpenCollegePortal: () => void;
  onEnterDemoWorkspace: () => void;
}

const CAPABILITIES = [
  {
    index: '01.',
    title: 'Centralized Supervisor Orchestration',
    body: 'Parses natural-language academic requests, verifies IAM clearance by portal role, and delegates parallel or sequential subtasks across eight specialized agents.',
  },
  {
    index: '02.',
    title: 'Deterministic Tool Offloading',
    body: 'Delegates SGPA/CGPA grading, 75% attendance threshold enforcement, timetable constraint solving, overdue library fines, and fee ledgers to exact calculation engines.',
  },
  {
    index: '03.',
    title: 'Role-Scoped RAG Knowledge Layer',
    body: 'Indexes university syllabi, textbooks, and senate ordinances in a vector store with strict metadata filtering so students, faculty, and staff retrieve only authorized records.',
  },
  {
    index: '04.',
    title: 'Event-Driven Campus Notifications',
    body: 'Routes attendance warnings, class cancellations, rubric scores, and overdue book notices through a unified SMS, Email, and Push dispatch gateway.',
  },
];

const PORTAL_CARDS: Array<{
  role: UserRole;
  title: string;
  actor: string;
  scope: string;
  icon: typeof GraduationCap;
}> = [
  {
    role: 'student',
    title: 'Student Portal',
    actor: 'Gyan · B.Tech CSE',
    scope: 'Study planner, RAG notes & quiz generator, attendance tracker, SGPA/CGPA, and placement prep.',
    icon: GraduationCap,
  },
  {
    role: 'faculty',
    title: 'Faculty Portal',
    actor: 'Bidisha Roy · Faculty Software',
    scope: 'QR attendance sync, internal marks upload, conflict-free timetable solver, and rubric grading.',
    icon: UserCheck,
  },
  {
    role: 'admin',
    title: 'Admin Dashboard',
    actor: 'HOD SK Abdul Rahim · Admin',
    scope: 'Department analytics, financial fee ledger reconciliation, document OCR, and IAM audit trails.',
    icon: ShieldCheck,
  },
  {
    role: 'college',
    title: 'College Portal',
    actor: 'Dr. Arjun Deshmukh · Dean of College Affairs',
    scope: 'Academic departments, campus notices, admissions review, timetable solver & Library & Placement Terminal.',
    icon: Building2,
  },
];

export function LandingPage({
  theme,
  onToggleTheme,
  onNavigateLogin,
  onOpenCollegePortal,
  onEnterDemoWorkspace,
}: LandingPageProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6 lg:px-8">
          <a
            href="#top"
            className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-100 sm:gap-2.5 sm:text-lg"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-sky-600">
              <Cpu className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>Edu Flow ERP</span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300 md:flex"
          >
            <a
              href="#capabilities"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white"
            >
              Architecture
            </a>
            <a
              href="#swarm"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white"
            >
              Agent Swarm
            </a>
            <a
              href="#portals"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white"
            >
              Role Portals
            </a>
            <button
              type="button"
              onClick={onOpenCollegePortal}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white"
            >
              College Portal
            </button>
            <button
              type="button"
              onClick={onEnterDemoWorkspace}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white"
            >
              Live Console
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0 sm:gap-3">
            <ThemeToggleButton
              theme={theme}
              onToggleTheme={onToggleTheme}
              compactOnMobile
            />
            <button
              type="button"
              onClick={() => onNavigateLogin()}
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-sky-600 dark:hover:bg-sky-500 sm:px-4"
            >
              Sign In to Portal
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
            <div className="grid items-stretch gap-10 lg:grid-cols-12">
              <div className="flex flex-col justify-center lg:col-span-7">
                <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
                  Autonomous University &amp; Academic Operations Platform
                </p>
                <h1
                  className="mt-3 font-display font-bold tracking-tight text-slate-900 dark:text-slate-50"
                  style={{
                    fontSize: 'clamp(2.25rem, 4vw, 3.5rem)',
                    lineHeight: 1.08,
                    textWrap: 'balance',
                  }}
                >
                  Multi-agent academic automation with deterministic precision.
                </h1>
                <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                  Edu Flow ERP connects a Gemini-powered Supervisor Agent to eight domain specialists covering attendance, examinations, conflict-free timetabling, faculty rubric grading, library circulation, placement readiness, and institutional finance.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onNavigateLogin('student')}
                    className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-sky-700 whitespace-nowrap"
                  >
                    <span>Sign In to Edu Flow ERP</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <a
                    href="#portals"
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    View Role Portals
                  </a>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-900 p-6 text-slate-100 lg:col-span-5 dark:border-slate-800 dark:bg-slate-950">
                <div className="border-b border-slate-800 pb-4">
                  <div className="font-mono text-xs text-sky-400">4-Layer Execution Pipeline</div>
                  <div className="mt-1 font-display text-base font-semibold text-white">
                    Centralized Supervisor Architecture
                  </div>
                </div>

                <div className="my-5 space-y-3 text-xs">
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 dark:bg-slate-900">
                    <div className="font-semibold text-white">Layer 1 · Role Entry Portals</div>
                    <div className="mt-0.5 text-slate-400">
                      Student · Faculty · Admin · College Portal
                    </div>
                  </div>
                  <div className="rounded-lg border border-sky-800/70 bg-sky-950/40 p-3">
                    <div className="font-semibold text-sky-200">
                      Layer 2 · Supervisor + 8 Autonomous Agents
                    </div>
                    <div className="mt-0.5 text-slate-300">
                      Intent decomposition, IAM scope gate, tool routing via Gemini API
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 dark:bg-slate-900">
                    <div className="font-semibold text-white">
                      Layer 3 · Communication Bus, RAG &amp; Gateway
                    </div>
                    <div className="mt-0.5 text-slate-400">
                      Short-term memory · Vector DB · SMS / Email / Push alerts
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 dark:bg-slate-900">
                    <div className="font-semibold text-white">
                      Layer 4 · Institutional Data &amp; IAM Store
                    </div>
                    <div className="mt-0.5 text-slate-400">
                      SIS Relational DB · Syllabi Embeddings · Audit Trail
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-800 pt-3 font-mono text-xs text-slate-400">
                  <span>Model: gemini-4-hydrogen</span>
                  <span>8 Specialist Agents</span>
                </div>
              </div>
            </div>

            {/* 4-column quantitative KPI strip below hero split */}
            <div className="mt-12 grid gap-4 border-t border-slate-200 pt-8 dark:border-slate-800 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  8
                </div>
                <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                  Specialized Domain Agents coordinated by one Supervisor
                </div>
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  4
                </div>
                <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                  Authenticated Entry Portals with strict IAM isolation
                </div>
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  75.0%
                </div>
                <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                  Automated Attendance Gate triggering instant faculty alerts
                </div>
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  100%
                </div>
                <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                  Deterministic Engine Offloading for GPA, fines, and fees
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities */}
        <section id="capabilities" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
              Built for verifiable institutional automation
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Every administrative workflow pairs Gemini reasoning with strict role permissions and deterministic TypeScript engines so grades, attendance ratios, and financial balances are never approximated.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {CAPABILITIES.map((cap) => (
              <div
                key={cap.index}
                className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="font-mono text-xs font-semibold text-sky-700 dark:text-sky-400">
                  {cap.index}
                </div>
                <h3 className="mt-2 font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {cap.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {cap.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Swarm Overview */}
        <section
          id="swarm"
          className="border-y border-slate-200 bg-white py-16 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Eight Autonomous Domain Agents
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                  Each agent operates with dedicated capabilities, tool bindings, and IAM boundaries.
                </p>
              </div>
              <button
                type="button"
                onClick={onEnterDemoWorkspace}
                className="text-sm font-medium text-sky-700 hover:text-sky-800 whitespace-nowrap self-start dark:text-sky-400 dark:hover:text-sky-300 sm:self-auto"
              >
                Inspect System Prompts in Workspace
              </button>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {AGENT_SPECS.slice(1).map((agent) => (
                <div
                  key={agent.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    {agent.code}
                  </div>
                  <h3 className="mt-1 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {agent.shortName}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {agent.capabilities.slice(0, 3).join(' · ')}
                  </p>
                  <div className="mt-3 border-t border-slate-200 pt-2.5 font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    Tools: {agent.tools.join(', ')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Role Portal Entry Points */}
        <section id="portals" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Four Role-Authenticated Portals
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Select a campus portal below to sign in with role-specific access permissions.
            </p>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-2">
            {PORTAL_CARDS.map((portal) => {
              const Icon = portal.icon;
              return (
                <div
                  key={portal.role}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                          {portal.title}
                        </h3>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {portal.actor}
                        </div>
                      </div>
                    </div>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {portal.scope}
                    </p>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => onNavigateLogin(portal.role)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-800 dark:text-sky-400 dark:hover:text-sky-300"
                    >
                      <span>Sign In to {portal.title}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    {portal.role === 'college' && (
                      <button
                        type="button"
                        onClick={onOpenCollegePortal}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                      >
                        Browse College Pages
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-8 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-4 text-xs text-slate-500 dark:text-slate-400 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="font-display font-semibold text-slate-900 dark:text-slate-100">
            Edu Flow ERP
          </div>
          <div>
            Multi-Agent University &amp; Academic Management Platform · Role-Scoped IAM &amp; Deterministic Engines
          </div>
        </div>
      </footer>
    </div>
  );
}
