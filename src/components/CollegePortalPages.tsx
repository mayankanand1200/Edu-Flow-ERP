import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Cpu,
  GraduationCap,
  Loader2,
  Mail,
  Send,
  Users,
} from 'lucide-react';
import { calculateOverdueFine } from '../core/engines';
import type { CollegeNotice, InstitutionalSnapshot, UserRole } from '../core/types';
import { safeParseJsonResponse } from '../lib/safeFetch';
import { ThemeToggleButton } from './ThemeToggleButton';

export type CollegePublicPageId =
  | 'overview'
  | 'departments'
  | 'notices'
  | 'admissions'
  | 'library_placement';

interface CollegePortalPagesProps {
  data: InstitutionalSnapshot | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onRefreshState: (next: InstitutionalSnapshot) => void;
  onBackToLanding: () => void;
  onNavigateLogin: (preselectRole?: UserRole) => void;
}

const COLLEGE_PAGE_TABS: Array<{
  id: CollegePublicPageId;
  label: string;
  icon: typeof Building2;
}> = [
  { id: 'overview', label: 'Overview', icon: Building2 },
  { id: 'departments', label: 'Departments', icon: BookOpen },
  { id: 'notices', label: 'Notices & Calendar', icon: Calendar },
  { id: 'admissions', label: 'Admissions', icon: GraduationCap },
  { id: 'library_placement', label: 'Library & Placement Terminal', icon: Briefcase },
];

export function CollegePortalPages({
  data,
  theme,
  onToggleTheme,
  onRefreshState,
  onBackToLanding,
  onNavigateLogin,
}: CollegePortalPagesProps) {
  const [activeSubPage, setActiveSubPage] =
    useState<CollegePublicPageId>('overview');
  const [noticeFilter, setNoticeFilter] = useState<
    'All' | CollegeNotice['category']
  >('All');
  const [departmentFilter, setDepartmentFilter] = useState<string>('All');

  // Admission inquiry form state
  const [applicantName, setApplicantName] = useState('');
  const [applicantEmail, setApplicantEmail] = useState('');
  const [applicantDepartment, setApplicantDepartment] = useState(
    'Computer Science'
  );
  const [priorScore, setPriorScore] = useState('90.5');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  const departments = data?.departments ?? [];
  const notices = data?.collegeNotices ?? [];
  const courses = data?.courses ?? [];
  const faculty = data?.faculty ?? [];
  const timetable = data?.timetable ?? [];
  const admissions = data?.admissions ?? [];
  const placementDrives = data?.placementDrives ?? [];
  const books = data?.books ?? [];
  const loans = data?.loans ?? [];
  const students = data?.students ?? [];
  const nowIso = new Date().toISOString();

  const totalSeats = departments.reduce((sum, d) => sum + d.intakeSeats, 0);
  const filteredNotices = notices.filter(
    (n) => noticeFilter === 'All' || n.category === noticeFilter
  );
  const filteredCourses = courses.filter(
    (c) => departmentFilter === 'All' || c.department === departmentFilter
  );

  async function handleAdmissionSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(null);
    try {
      const res = await fetch('/api/college/admissions/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicantName: applicantName.trim(),
          email: applicantEmail.trim(),
          department: applicantDepartment,
          priorScorePercent: Number(priorScore),
        }),
      });
      const parsed = await safeParseJsonResponse<{
        application?: { id: string; applicantName: string; department: string };
        state?: InstitutionalSnapshot;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.application) {
        setSubmitError(parsed.error ?? json?.error ?? 'Failed to submit admission inquiry.');
        return;
      }
      if (json.state) {
        onRefreshState(json.state);
      }
      setSubmitSuccess(
        `Inquiry ${json.application.id} submitted for ${json.application.applicantName} (${json.application.department}). Review inside College Portal.`
      );
      setApplicantName('');
      setApplicantEmail('');
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to submit admission inquiry.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={onBackToLanding}
            className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-100 sm:gap-2.5 sm:text-lg"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-sky-600">
              <Cpu className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>Edu Flow ERP</span>
          </button>

          <nav
            aria-label="College Portal sub-pages"
            className="hidden items-center gap-1 lg:flex"
          >
            {COLLEGE_PAGE_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeSubPage === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSubPage(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-sky-600'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggleButton
              theme={theme}
              onToggleTheme={onToggleTheme}
              compactOnMobile
            />
            <button
              type="button"
              onClick={onBackToLanding}
              className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 sm:inline-flex"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Home</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateLogin('college')}
              className="rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0 sm:px-3.5"
            >
              <span className="sm:hidden">Sign In</span>
              <span className="hidden sm:inline">Sign In to College Portal</span>
            </button>
          </div>
        </div>

        {/* Mobile / Tablet sub-page bar */}
        <div className="border-t border-slate-100 px-4 py-2.5 dark:border-slate-800 lg:hidden">
          <div className="mx-auto flex max-w-7xl flex-wrap gap-1.5">
            {COLLEGE_PAGE_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeSubPage === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSubPage(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-sky-600'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Page Header Hero Strip */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
                Edu Flow ERP · Official College Portal
              </p>
              <h1
                className="mt-1.5 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl"
                style={{ textWrap: 'balance' }}
              >
                {activeSubPage === 'overview' && 'Campus Overview & Academic Life'}
                {activeSubPage === 'departments' && 'Academic Departments & Course Catalog'}
                {activeSubPage === 'notices' && 'Campus Notice Board & Live Timetable'}
                {activeSubPage === 'admissions' && 'Admissions Inquiry & Faculty Directory'}
                {activeSubPage === 'library_placement' && 'Library & Placement Terminal'}
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Unified campus information portal connecting academic departments, live notice broadcasts, admissions intake, institutional scheduling, and the Library &amp; Placement Terminal.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onBackToLanding}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 sm:hidden"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Home</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateLogin('college')}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2.5 text-xs font-medium text-white hover:bg-slate-800 sm:whitespace-nowrap dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                <span>Open College Workspace</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        {activeSubPage === 'overview' && (
          <div className="mt-6 space-y-6">
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Academic Departments
                </div>
                <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {departments.length}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {totalSeats} Total Annual Intake Seats
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Faculty &amp; Advisors
                </div>
                <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {faculty.length}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {courses.length} Active Credit Courses
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Official Notices
                </div>
                <div className="mt-2 font-mono text-2xl font-semibold text-sky-700 tabular-nums dark:text-sky-400">
                  {notices.length}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Synced with Calendar &amp; Notification Bus
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Recruiting Partners
                </div>
                <div className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {placementDrives.length}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Active Campus Internship &amp; FT Drives
                </div>
              </div>
            </section>

            <section className="grid gap-6 lg:grid-cols-12">
              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Featured Academic Departments
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveSubPage('departments')}
                    className="text-xs font-medium text-sky-700 hover:text-sky-800 dark:text-sky-400 dark:hover:text-sky-300"
                  >
                    View All Programs
                  </button>
                </div>
                <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                  {departments.map((dept) => (
                    <div key={dept.code} className="py-3.5 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                          {dept.name}
                        </div>
                        <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          {dept.code} · {dept.intakeSeats} Seats
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {dept.highlights}
                      </p>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Head: {dept.headName} · {dept.accreditedLabs} Accredited Labs
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Latest Campus Announcements
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveSubPage('notices')}
                    className="text-xs font-medium text-sky-700 hover:text-sky-800 dark:text-sky-400 dark:hover:text-sky-300"
                  >
                    Notice Board
                  </button>
                </div>
                <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                  {notices.slice(0, 4).map((ntc) => (
                    <div key={ntc.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {ntc.category} · {ntc.publishedAt}
                      </div>
                      <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                        {ntc.title}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {ntc.summary}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        )}

        {activeSubPage === 'departments' && (
          <div className="mt-6 space-y-6">
            <section className="grid gap-4 md:grid-cols-2">
              {departments.map((dept) => (
                <div
                  key={dept.code}
                  className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-mono text-xs text-sky-700 dark:text-sky-400">
                        Department {dept.code}
                      </div>
                      <h2 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        {dept.name}
                      </h2>
                    </div>
                    <div className="text-right font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                      <div>{dept.intakeSeats} Seats</div>
                      <div>{dept.accreditedLabs} Labs</div>
                    </div>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {dept.highlights}
                  </p>
                  <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    Department Chair: <span className="font-medium text-slate-800 dark:text-slate-200">{dept.headName}</span>
                  </div>
                </div>
              ))}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Active Credit Course Catalog
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Filter approved curriculum subjects by department
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  {['All', 'Computer Science', 'Electronics & Comm', 'Mathematics'].map(
                    (deptOpt) => (
                      <button
                        key={deptOpt}
                        type="button"
                        onClick={() => setDepartmentFilter(deptOpt)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          departmentFilter === deptOpt
                            ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        {deptOpt}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-2 pr-3">Code</th>
                      <th className="py-2 px-3">Course Title</th>
                      <th className="py-2 px-3">Department</th>
                      <th className="py-2 px-3 text-right">Credits</th>
                      <th className="py-2 px-3 text-right">Weekly Hours</th>
                      <th className="py-2 pl-3 text-right">Enrolled</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredCourses.map((course) => (
                      <tr key={course.code} className="h-10">
                        <td className="py-2 pr-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {course.code}
                        </td>
                        <td className="py-2 px-3 text-slate-800 dark:text-slate-200">
                          {course.title}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                          {course.department}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {course.credits}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {course.weeklyHours}h
                        </td>
                        <td className="py-2 pl-3 text-right font-mono tabular-nums">
                          {course.enrolledCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {activeSubPage === 'notices' && (
          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Official College Notices
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Campus circulars, exam ordinances, events &amp; admissions
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  {(['All', 'Academic', 'Examination', 'Events', 'Admissions'] as const).map(
                    (cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setNoticeFilter(cat)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          noticeFilter === cat
                            ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        {cat}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {filteredNotices.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No notices in this category yet.
                  </p>
                ) : (
                  filteredNotices.map((ntc) => (
                    <article key={ntc.id} className="py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          {ntc.category} · {ntc.audience}
                        </span>
                        <span className="font-mono tabular-nums">{ntc.publishedAt}</span>
                      </div>
                      <h3 className="mt-1 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ntc.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {ntc.summary}
                      </p>
                    </article>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
              <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Live Campus Room Schedule
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Conflict-free allocations synced by Timetable Agent 4
                </p>
              </div>
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {timetable.map((slot) => (
                  <div
                    key={slot.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        <span className="font-mono">{slot.courseCode}</span> · {slot.day}{' '}
                        {slot.timeSlot}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Room {slot.roomId} · {slot.studentCount}/{slot.roomCapacity} seats
                      </div>
                    </div>
                    <span
                      className={`text-xs font-medium whitespace-nowrap ${
                        slot.status === 'Cancelled'
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {slot.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {activeSubPage === 'admissions' && (
          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
              <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Submit Admission Inquiry
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Inquiries route directly to the authenticated College Portal Admissions Queue.
                </p>
              </div>

              <form onSubmit={handleAdmissionSubmit} className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="adm-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Applicant Full Name
                  </label>
                  <input
                    id="adm-name"
                    type="text"
                    value={applicantName}
                    onChange={(e) => setApplicantName(e.target.value)}
                    placeholder="mayank"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-950"
                  />
                </div>

                <div>
                  <label
                    htmlFor="adm-email"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Applicant Email
                  </label>
                  <input
                    id="adm-email"
                    type="email"
                    value={applicantEmail}
                    onChange={(e) => setApplicantEmail(e.target.value)}
                    placeholder="mayank"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-950"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="adm-dept"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Target Department
                    </label>
                    <select
                      id="adm-dept"
                      value={applicantDepartment}
                      onChange={(e) => setApplicantDepartment(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="Computer Science">Computer Science</option>
                      <option value="Electronics & Comm">Electronics &amp; Comm</option>
                      <option value="Mechanical Engineering">Mechanical Engineering</option>
                      <option value="Applied Mathematics">Applied Mathematics</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="adm-score"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Prior Academic Score (%)
                    </label>
                    <input
                      id="adm-score"
                      type="number"
                      step="0.1"
                      min={40}
                      max={100}
                      value={priorScore}
                      onChange={(e) => setPriorScore(e.target.value)}
                      placeholder="mayank"
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </div>

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                  >
                    {submitError}
                  </div>
                )}

                {submitSuccess && (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>{submitSuccess}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-sky-700 disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Submitting Inquiry...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" aria-hidden="true" />
                      <span>Submit Admission Inquiry</span>
                    </>
                  )}
                </button>
              </form>
            </section>

            <section className="space-y-6 lg:col-span-6">
              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Recent Admissions Queue
                  </h2>
                  <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {admissions.length} Applications
                  </span>
                </div>
                <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                  {admissions.slice(0, 5).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div>
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {item.applicantName}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {item.department} · Score:{' '}
                          <span className="font-mono tabular-nums">
                            {item.priorScorePercent.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-semibold whitespace-nowrap ${
                          item.status === 'Approved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : item.status === 'Waitlisted'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-sky-700 dark:text-sky-400'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                  <Users
                    className="h-4 w-4 text-slate-600 dark:text-slate-400"
                    aria-hidden="true"
                  />
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Faculty &amp; College Affairs Directory
                  </h2>
                </div>
                <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                  {faculty.map((fac) => (
                    <div
                      key={fac.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {fac.name}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {fac.department} · Courses: {fac.assignedCourses.join(', ')}
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 font-mono text-slate-600 dark:text-slate-400">
                        <Mail className="h-3 w-3" aria-hidden="true" />
                        {fac.email}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        )}

        {activeSubPage === 'library_placement' && (
          <div className="mt-6 space-y-6">
            <section className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  RFID Library Holdings
                </div>
                <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {books.reduce((sum, b) => sum + b.availableCopies, 0)}/
                  {books.reduce((sum, b) => sum + b.totalCopies, 0)}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Copies available across {books.length} core titles
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Active Circulation &amp; Overdue Alerts
                </div>
                <div className="mt-2 font-mono text-2xl font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                  {loans.filter((l) => l.status !== 'Returned').length}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Live ₹15/day timestamp overdue fine engine
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Active Placement &amp; Internship Drives
                </div>
                <div className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {placementDrives.length}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  CGPA, backlog &amp; skill-gap verified
                </div>
              </div>
            </section>

            <section className="grid gap-6 lg:grid-cols-12">
              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      RFID Library Catalog &amp; Digital Notes
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Agent 6 · Real-time copy availability and OCR summaries
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateLogin('college')}
                    className="text-xs font-medium text-sky-700 hover:text-sky-800 dark:text-sky-400 dark:hover:text-sky-300"
                  >
                    Sign In to Issue / Return Books
                  </button>
                </div>
                <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                  {books.map((book) => (
                    <div key={book.isbn} className="py-3.5 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {book.title}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {book.author} · {book.department} ·{' '}
                            <span className="font-mono">{book.rfidTag}</span>
                          </div>
                        </div>
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            book.availableCopies > 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {book.availableCopies}/{book.totalCopies} available
                        </span>
                      </div>
                      {book.digitalSummary && (
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {book.digitalSummary}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
                <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Active Circulation &amp; Fine Ledger
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Current student book loans &amp; calculated dues
                  </p>
                </div>
                <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                  {loans.map((loan) => {
                    const studentName =
                      students.find((s) => s.id === loan.studentId)?.name ??
                      loan.studentId;
                    const fine = calculateOverdueFine(loan, nowIso);
                    const fineAmount =
                      loan.status === 'Returned'
                        ? loan.calculatedFine
                        : fine.fineAmount;
                    return (
                      <div key={loan.id} className="py-3.5 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                              {loan.bookTitle}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {studentName} (<span className="font-mono">{loan.studentId}</span>) · Due{' '}
                              <span className="font-mono">{loan.dueDate.slice(0, 10)}</span>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                              ₹{fineAmount.toFixed(2)}
                            </div>
                            <div
                              className={`text-xs font-medium ${
                                loan.status === 'Overdue'
                                  ? 'text-red-700 dark:text-red-400'
                                  : loan.status === 'Returned'
                                    ? 'text-slate-500 dark:text-slate-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {loan.status}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Campus Placement &amp; Internship Drives
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Agent 7 · Recruiting partner cutoffs, compensation, and required competencies
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateLogin('college')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap dark:bg-sky-600 dark:hover:bg-sky-500"
                >
                  <span>Launch Placement Eligibility Checker</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                {placementDrives.map((drive) => (
                  <div
                    key={drive.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-950"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {drive.company}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {drive.roleTitle}
                        </div>
                      </div>
                      <span className="font-mono text-xs font-semibold text-sky-700 tabular-nums dark:text-sky-400">
                        {drive.packageLpa} LPA
                      </span>
                    </div>
                    <div className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <div>
                        Track: <span className="font-medium text-slate-800 dark:text-slate-200">{drive.type}</span> · Min CGPA:{' '}
                        <span className="font-mono tabular-nums">{drive.minCgpa.toFixed(1)}</span> · Max Backlogs:{' '}
                        <span className="font-mono tabular-nums">{drive.maxBacklogs}</span>
                      </div>
                      <div>
                        Required Skills: <span className="text-slate-800 dark:text-slate-200">{drive.requiredSkills.join(', ')}</span>
                      </div>
                      <div>
                        Deadline: <span className="font-mono">{drive.deadline}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
