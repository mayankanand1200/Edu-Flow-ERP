import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  FileText,
  GraduationCap,
  HelpCircle,
  History,
  LayoutDashboard,
  Loader2,
  LogOut,
  Phone,
  Shield,
  User,
  Users,
  X,
} from 'lucide-react';
import type { FacultyRecord } from '../core/types';
import { safeParseJsonResponse } from '../lib/safeFetch';

export interface ExamApplicationRow {
  id: number;
  appRef: string;
  rollNumber: string;
  formCategory: string;
  formTitle: string;
  semester: string;
  collegeLabel: string;
  programName: string;
  status: string;
  paymentStatus: string;
  feeAmount: number;
  actionLabel: string;
  notes: string;
  submittedAt: string;
}

export interface TransactionRow {
  id: number;
  txRef: string;
  rollNumber: string;
  applicationId: number | null;
  formTitle: string;
  amount: number;
  paymentMethod: string;
  status: string;
  paidAt: string;
}

export interface ChangeRequestRow {
  id: number;
  reqRef: string;
  rollNumber: string;
  category: string;
  details: string;
  status: string;
  createdAt: string;
}

type PortalSection =
  | 'dashboard'
  | 'forms'
  | 'preview'
  | 'results'
  | 'payment'
  | 'transactions'
  | 'change_requests'
  | 'nep_exit'
  | 'profile'
  | 'security';

interface FormCatalogItem {
  title: string;
  category: string;
  description: string;
  defaultSemester: string;
  feeAmount: number;
}

const AVAILABLE_FORMS: FormCatalogItem[] = [
  {
    title: 'Backlog Enrollment Form',
    category: 'Backlog Enrollment Form',
    description: 'Register backlog papers for odd/even semester verification and fee settlement.',
    defaultSemester: 'Third Semester (3rd Sem)',
    feeAmount: 1200,
  },
  {
    title: 'CA Marks',
    category: 'CA Marks',
    description: 'View and confirm Continuous Assessment (CA1–CA4) theory sessional scores.',
    defaultSemester: 'Fifth Semester (5th Sem)',
    feeAmount: 0,
  },
  {
    title: 'PCA Marks',
    category: 'PCA Marks',
    description: 'Review Practical Continuous Assessment (PCA1–PCA2) laboratory marks.',
    defaultSemester: 'Fifth Semester (5th Sem)',
    feeAmount: 0,
  },
  {
    title: 'Backlog Form',
    category: 'Backlog Form',
    description: 'Select eligible supplementary examination papers and generate exam challan.',
    defaultSemester: 'Third Semester (3rd Sem)',
    feeAmount: 1000,
  },
  {
    title: 'MAR',
    category: 'MAR',
    description: 'Submit Mandatory Additional Requirements co-curricular activity points.',
    defaultSemester: 'Fifth Semester (5th Sem)',
    feeAmount: 0,
  },
  {
    title: 'MOOCs For Honors',
    category: 'MOOCs For Honors',
    description: 'Upload NPTEL / Coursera MOOC certificates for B.Tech Honors credit mapping.',
    defaultSemester: 'Fifth Semester (5th Sem)',
    feeAmount: 500,
  },
  {
    title: 'Mentor',
    category: 'Mentor',
    description: 'Select or review assigned departmental faculty mentor for academic advising.',
    defaultSemester: 'Fifth Semester (5th Sem)',
    feeAmount: 0,
  },
  {
    title: 'Admit Card',
    category: 'Admit Card',
    description: 'Verify photograph details and generate end-semester examination Admit Card.',
    defaultSemester: 'Fifth Semester (5th Sem)',
    feeAmount: 0,
  },
];

interface UniversityExamPortalProps {
  faculty: FacultyRecord[];
  actorId?: string;
  actorName: string;
  actorEmail: string;
  onLogout: () => void;
  onChangePasswordRequested: () => void;
}

export function UniversityExamPortal({
  faculty,
  actorId,
  actorName,
  actorEmail,
  onLogout,
  onChangePasswordRequested,
}: UniversityExamPortalProps) {
  const [section, setSection] = useState<PortalSection>('dashboard');
  const [applications, setApplications] = useState<ExamApplicationRow[]>([]);
  const [transactions, setTransactions] = useState<TransactionRow[]>([]);
  const [changeRequests, setChangeRequests] = useState<ChangeRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [showPhotoDetails, setShowPhotoDetails] = useState(false);

  // Active Form Wizard Modal
  const [activeForm, setActiveForm] = useState<FormCatalogItem | null>(null);
  const [wizardSemester, setWizardSemester] = useState('Fifth Semester (5th Sem)');
  const [wizardNotes, setWizardNotes] = useState('');
  const [selectedMentor, setSelectedMentor] = useState(
    faculty[0]?.name ?? 'Bidisha Roy'
  );
  const [submittingForm, setSubmittingForm] = useState(false);

  // Payment State
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'NetBanking' | 'Debit Card'>('UPI');
  const [payingId, setPayingId] = useState<number | null>(null);

  // Change Request State
  const [changeCategory, setChangeCategory] = useState('Photo / Name Spelling Correction');
  const [changeDetails, setChangeDetails] = useState('');
  const [submittingChange, setSubmittingChange] = useState(false);

  // NEP Exit State
  const [abcId, setAbcId] = useState('ABC-1250-0124-042');
  const [exitLevel, setExitLevel] = useState('Continue Regular B.Tech CSE (No Exit)');
  const [exitReason, setExitReason] = useState('');

  // Form Preview selection
  const [previewApp, setPreviewApp] = useState<ExamApplicationRow | null>(null);

  const rollNumber = (actorId ?? '').trim() || '12500124042';
  const displayStudentName = (actorName ?? '').trim() || 'MAYANK ANAND';
  const displayEmail = (actorEmail ?? '').trim() || 'mayankanand1200@gmail.com';
  const programLabel =
    '001 — Bachelor of Technology in Computer Science & Engineering · BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY';
  const collegeShort = '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY';

  async function loadPortalData() {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/university/portal?rollNumber=${encodeURIComponent(rollNumber)}`
      );
      const parsed = await safeParseJsonResponse<{
        applications?: ExamApplicationRow[];
        transactions?: TransactionRow[];
        changeRequests?: ChangeRequestRow[];
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json) {
        setBanner({
          type: 'error',
          text: parsed.error ?? json?.error ?? 'Could not load university records.',
        });
        return;
      }
      setApplications(json.applications ?? []);
      setTransactions(json.transactions ?? []);
      setChangeRequests(json.changeRequests ?? []);
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to reach university database.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPortalData();
  }, []);

  function openFormWizard(item: FormCatalogItem) {
    setActiveForm(item);
    setWizardSemester(item.defaultSemester);
    setWizardNotes(
      item.category === 'Mentor'
        ? `Assigned Faculty Mentor: ${selectedMentor}`
        : ''
    );
  }

  async function handleSubmitForm(e: React.FormEvent) {
    e.preventDefault();
    if (!activeForm) return;
    setSubmittingForm(true);
    setBanner(null);
    try {
      const finalNotes =
        activeForm.category === 'Mentor'
          ? `Mentor: ${selectedMentor}${wizardNotes ? ` — ${wizardNotes}` : ''}`
          : wizardNotes.trim() || `${activeForm.title} submitted for Session 2026-27`;

      const res = await fetch('/api/university/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rollNumber,
          formCategory: activeForm.category,
          formTitle: activeForm.title,
          semester: wizardSemester,
          collegeLabel: collegeShort,
          programName: '(001) Bachelor of Technology in Computer Science & Engineering',
          feeAmount: activeForm.feeAmount,
          notes: finalNotes,
        }),
      });
      const parsed = await safeParseJsonResponse<{
        application?: ExamApplicationRow;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.application) {
        setBanner({
          type: 'error',
          text: parsed.error ?? json?.error ?? 'Failed to submit form.',
        });
        return;
      }
      setApplications((prev) => [json.application!, ...prev]);
      setActiveForm(null);
      setBanner({
        type: 'success',
        text: `${json.application.formTitle} (${json.application.appRef}) saved to database.`,
      });
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Network error submitting form.',
      });
    } finally {
      setSubmittingForm(false);
    }
  }

  async function handlePayFee(app: ExamApplicationRow) {
    setPayingId(app.id);
    setBanner(null);
    try {
      const res = await fetch('/api/university/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationId: app.id,
          rollNumber,
          paymentMethod,
        }),
      });
      const parsed = await safeParseJsonResponse<{
        application?: ExamApplicationRow;
        transaction?: TransactionRow;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.application || !json.transaction) {
        setBanner({
          type: 'error',
          text: parsed.error ?? json?.error ?? 'Payment processing failed.',
        });
        return;
      }
      setApplications((prev) =>
        prev.map((row) => (row.id === app.id ? json.application! : row))
      );
      setTransactions((prev) => [json.transaction!, ...prev]);
      setBanner({
        type: 'success',
        text: `Payment ₹${json.transaction.amount.toLocaleString()} confirmed (${json.transaction.txRef}) for ${app.formTitle}.`,
      });
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to process payment.',
      });
    } finally {
      setPayingId(null);
    }
  }

  async function handleSubmitChangeRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!changeDetails.trim()) {
      setBanner({
        type: 'error',
        text: 'Please describe the requested correction or change.',
      });
      return;
    }
    setSubmittingChange(true);
    setBanner(null);
    try {
      const res = await fetch('/api/university/change-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rollNumber,
          category: changeCategory,
          details: changeDetails.trim(),
        }),
      });
      const parsed = await safeParseJsonResponse<{
        changeRequest?: ChangeRequestRow;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.changeRequest) {
        setBanner({
          type: 'error',
          text: parsed.error ?? json?.error ?? 'Failed to submit change request.',
        });
        return;
      }
      setChangeRequests((prev) => [json.changeRequest!, ...prev]);
      setChangeDetails('');
      setBanner({
        type: 'success',
        text: `Change Request ${json.changeRequest.reqRef} recorded in database.`,
      });
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to submit change request.',
      });
    } finally {
      setSubmittingChange(false);
    }
  }

  async function handleSubmitNepExit(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingForm(true);
    setBanner(null);
    try {
      const res = await fetch('/api/university/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rollNumber,
          formCategory: 'NEP Exit',
          formTitle: 'NEP Exit Application',
          semester: 'Session 2026-27',
          collegeLabel: collegeShort,
          programName: '(001) Bachelor of Technology in Computer Science & Engineering',
          feeAmount: 0,
          notes: `ABC ID: ${abcId} · Track: ${exitLevel}${exitReason ? ` · ${exitReason}` : ''}`,
        }),
      });
      const parsed = await safeParseJsonResponse<{
        application?: ExamApplicationRow;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.application) {
        setBanner({
          type: 'error',
          text: parsed.error ?? json?.error ?? 'Failed to submit NEP Exit request.',
        });
        return;
      }
      setApplications((prev) => [json.application!, ...prev]);
      setExitReason('');
      setBanner({
        type: 'success',
        text: `NEP Exit request ${json.application.appRef} submitted and linked to ABC ID ${abcId}.`,
      });
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Network error submitting NEP Exit.',
      });
    } finally {
      setSubmittingForm(false);
    }
  }

  const unpaidApplications = applications.filter(
    (a) => a.paymentStatus.toLowerCase() === 'unpaid' || a.paymentStatus.toLowerCase() === 'pending'
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* University Header Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800 md:flex-row md:items-center">
          <div className="min-w-0">
            <div className="text-xs font-medium text-sky-700 dark:text-sky-400">
              Maulana Abul Kalam Azad University of Technology · Session 2026-27
            </div>
            <h2 className="mt-1 font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Welcome, {displayStudentName}
            </h2>
            <p className="mt-1 break-words text-xs text-slate-600 dark:text-slate-400">
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                Roll {rollNumber}
              </span>{' '}
              · {displayEmail} · {programLabel}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPreviewApp(applications[0] ?? null);
                setSection('preview');
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Preview
            </button>
            <button
              type="button"
              onClick={() => setSection('payment')}
              className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
            >
              Pay ({unpaidApplications.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('forms')}
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              Apply
            </button>
          </div>
        </div>

        {/* Mobile / Compact Nav Bar */}
        <div className="mt-4 flex flex-wrap gap-1.5 lg:hidden">
          {(
            [
              { id: 'dashboard', label: 'Dashboard' },
              { id: 'forms', label: 'Forms (8)' },
              { id: 'preview', label: 'Form Preview' },
              { id: 'results', label: 'Results' },
              { id: 'payment', label: 'Make Payment' },
              { id: 'transactions', label: `Transactions (${transactions.length})` },
              { id: 'change_requests', label: 'Change Requests' },
              { id: 'nep_exit', label: 'NEP Exit' },
              { id: 'profile', label: 'Account' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                section === item.id
                  ? 'bg-slate-900 text-white dark:bg-sky-600'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {banner && (
        <div
          role="status"
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Desktop Sidebar Menu matching MAKAUT structure */}
        <aside className="hidden space-y-5 rounded-xl border border-slate-200 bg-white p-4 self-start dark:border-slate-800 dark:bg-slate-900 lg:col-span-3 lg:block">
          <div>
            <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Menu
            </div>
            <button
              type="button"
              onClick={() => setSection('dashboard')}
              className={`mt-1.5 flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium ${
                section === 'dashboard'
                  ? 'bg-slate-900 text-white dark:bg-sky-600'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
                Dashboard
              </span>
              <span className="font-mono text-[11px] tabular-nums">8</span>
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <span>Available forms</span>
              <span className="font-mono tabular-nums">8</span>
            </div>
            <div className="mt-1.5 space-y-0.5">
              {AVAILABLE_FORMS.map((f) => (
                <button
                  key={f.title}
                  type="button"
                  onClick={() => openFormWizard(f)}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <span className="truncate">{f.title}</span>
                  <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSection('forms')}
                className="mt-1 w-full px-3 py-1 text-left text-xs font-medium text-sky-700 hover:text-sky-800 dark:text-sky-400"
              >
                Browse all on dashboard
              </button>
            </div>
          </div>

          <div>
            <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Services
            </div>
            <button
              type="button"
              onClick={() => setSection('change_requests')}
              className={`mt-1.5 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium ${
                section === 'change_requests'
                  ? 'bg-slate-900 text-white dark:bg-sky-600'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Change Requests</span>
            </button>
          </div>

          <div>
            <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Tools
            </div>
            <div className="mt-1.5 space-y-0.5">
              {(
                [
                  { id: 'preview', label: 'Form Preview', icon: FileText },
                  { id: 'results', label: 'Results', icon: Award },
                  { id: 'payment', label: 'Make Payment', icon: CreditCard },
                  {
                    id: 'transactions',
                    label: 'Transaction History',
                    icon: History,
                    count: transactions.length,
                  },
                ] as const
              ).map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => setSection(tool.id)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium ${
                      section === tool.id
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {tool.label}
                    </span>
                    {'count' in tool && (
                      <span className="font-mono text-[11px] tabular-nums">
                        {tool.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              NEP Exit
            </div>
            <button
              type="button"
              onClick={() => setSection('nep_exit')}
              className={`mt-1.5 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium ${
                section === 'nep_exit'
                  ? 'bg-slate-900 text-white dark:bg-sky-600'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Apply for Exit</span>
            </button>
          </div>

          <div>
            <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Account
            </div>
            <div className="mt-1.5 space-y-0.5">
              <button
                type="button"
                onClick={() => setSection('profile')}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium ${
                  section === 'profile'
                    ? 'bg-slate-900 text-white dark:bg-sky-600'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Profile</span>
              </button>
              <button
                type="button"
                onClick={() => setSection('security')}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium ${
                  section === 'security'
                    ? 'bg-slate-900 text-white dark:bg-sky-600'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Security</span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="min-w-0 space-y-6 lg:col-span-9">
          {loading ? (
            <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-12 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              Loading University Portal records...
            </div>
          ) : (
            <>
              {section === 'dashboard' && (
                <>
                  {/* Important Instructions */}
                  <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
                      <div>
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                          IMPORTANT INSTRUCTIONS
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          Follow these steps before you apply or pay.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-4 text-xs">
                        <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                          <Phone className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                          <span>
                            Payment Issues:{' '}
                            <strong className="font-mono tabular-nums">+91 8282071882</strong>
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                          <Phone className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                          <span>
                            CA4 Exam Issues:{' '}
                            <strong className="font-mono tabular-nums">03340585123</strong>
                          </span>
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                      <div className="font-semibold">ONLINE EXAM &amp; PHOTO VERIFICATION</div>
                      <p className="mt-1">
                        Upload accurate details as this Photo may be used for generating your Admit Card, Grade Cards, Certificate etc.{' '}
                        <button
                          type="button"
                          onClick={() => setShowPhotoDetails((v) => !v)}
                          className="font-semibold underline hover:no-underline"
                        >
                          {showPhotoDetails ? 'Hide Details' : 'Click here to See Details'}
                        </button>
                      </p>
                      {showPhotoDetails && (
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs">
                          <li>Photograph must have a plain light background (min 200x230 px, JPEG/PNG).</li>
                          <li>Ensure full signature &amp; enrollment number match your college ID before locking Examform.</li>
                          <li>Fee receipts reconcile automatically inside Transaction History after settlement.</li>
                        </ul>
                      )}
                    </div>
                  </section>

                  {/* Your Applications */}
                  <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                      <div>
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                          Your applications
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          Courses and forms for the current session · (001) B.Tech CSE
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSection('forms')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
                      >
                        <span>Start new</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                      {applications.map((app) => (
                        <div
                          key={app.id}
                          className="flex flex-col justify-between gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                        >
                          <div>
                            <div className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {app.formTitle}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {app.semester} · {app.collegeLabel}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <span
                              className={`text-xs font-medium ${
                                app.paymentStatus.toLowerCase() === 'unpaid'
                                  ? 'text-red-700 dark:text-red-400'
                                  : app.status === 'In progress'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {app.status}
                              {app.paymentStatus.toLowerCase() === 'unpaid'
                                ? ' · unpaid'
                                : app.paymentStatus.toLowerCase() === 'paid'
                                  ? ' · Paid'
                                  : ''}
                            </span>
                            {app.paymentStatus.toLowerCase() === 'unpaid' && (
                              <button
                                type="button"
                                disabled={payingId === app.id}
                                onClick={() => handlePayFee(app)}
                                className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                              >
                                {payingId === app.id
                                  ? 'Paying...'
                                  : `Pay ₹${app.feeAmount.toLocaleString()}`}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setPreviewApp(app);
                                setSection('preview');
                              }}
                              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                              {app.actionLabel}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Shortcuts */}
                  <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Shortcuts
                    </h3>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(
                        [
                          { id: 'profile', label: 'Profile & account' },
                          { id: 'preview', label: 'Form preview' },
                          { id: 'payment', label: 'Payments' },
                          { id: 'results', label: 'Results' },
                          { id: 'forms', label: 'New application' },
                        ] as const
                      ).map((sc) => (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={() => setSection(sc.id)}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          {sc.label}
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* Browse 8 Application Forms */}
                  <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                      <div>
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                          Browse application forms
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          Choose a category to open the interactive form wizard.
                        </p>
                      </div>
                      <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        8 forms
                      </span>
                    </div>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                      {AVAILABLE_FORMS.map((form) => (
                        <div
                          key={form.title}
                          className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-950"
                        >
                          <div>
                            <div className="text-[11px] font-medium text-sky-700 dark:text-sky-400">
                              Form ·{' '}
                              <span className="font-mono">
                                {form.feeAmount > 0 ? `₹${form.feeAmount}` : 'No Fee'}
                              </span>
                            </div>
                            <h4 className="mt-1 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {form.title}
                            </h4>
                            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                              {form.description}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => openFormWizard(form)}
                            className="mt-4 inline-flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <span>Open form</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                </>
              )}

              {section === 'forms' && (
                <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      All University Application &amp; Examination Forms (8)
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Select any form to open the guided submission wizard and persist to Cloud SQL.
                    </p>
                  </div>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    {AVAILABLE_FORMS.map((form) => (
                      <div
                        key={form.title}
                        className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-950"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {form.title}
                            </h4>
                            <span className="font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                              {form.feeAmount > 0 ? `₹${form.feeAmount}` : 'Free'}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                            {form.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openFormWizard(form)}
                          className="mt-4 inline-flex items-center gap-1.5 self-start rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
                        >
                          <span>Open Form Wizard</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {section === 'preview' && (
                <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        Form Preview &amp; Verification Sheet
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Official university summary for {displayStudentName} (Roll {rollNumber})
                      </p>
                    </div>
                    <select
                      aria-label="Select application for preview"
                      value={previewApp?.id ?? applications[0]?.id ?? ''}
                      onChange={(e) => {
                        const found = applications.find(
                          (a) => a.id === Number(e.target.value)
                        );
                        setPreviewApp(found ?? null);
                      }}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {applications.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.formTitle} — {a.semester}
                        </option>
                      ))}
                    </select>
                  </div>
                  {(() => {
                    const current = previewApp ?? applications[0];
                    if (!current) {
                      return (
                        <p className="mt-4 text-xs text-slate-500">
                          No applications found.
                        </p>
                      );
                    }
                    return (
                      <div className="mt-4 space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-5 text-xs dark:border-slate-700 dark:bg-slate-950">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <div className="text-slate-500 dark:text-slate-400">Application Ref</div>
                            <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {current.appRef}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500 dark:text-slate-400">Form &amp; Semester</div>
                            <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                              {current.formTitle} · {current.semester}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500 dark:text-slate-400">Student &amp; Roll</div>
                            <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                              {displayStudentName} (<span className="font-mono">{rollNumber}</span>)
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500 dark:text-slate-400">Fee &amp; Verification Status</div>
                            <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                              {current.status} · {current.paymentStatus} (₹
                              {current.feeAmount.toLocaleString()})
                            </div>
                          </div>
                        </div>
                        <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                          <div className="text-slate-500 dark:text-slate-400">Notes / Subjects</div>
                          <div className="mt-1 text-slate-800 dark:text-slate-200">
                            {current.notes || 'Standard Semester Subject Suite verified.'}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </section>
              )}

              {section === 'results' && (
                <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      University Results &amp; Provisional Grade Card
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Odd &amp; Even Semester Assessment Summary · B.Tech CSE ({rollNumber})
                    </p>
                  </div>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                          <th className="py-2 pr-3">Code</th>
                          <th className="py-2 px-3">Subject Title</th>
                          <th className="py-2 px-3">Faculty</th>
                          <th className="py-2 px-3 text-right">CA / Internal</th>
                          <th className="py-2 px-3 text-right">ESE</th>
                          <th className="py-2 pl-3 text-right">Grade</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {[
                          { code: 'CS501', title: 'Software Engineering', fac: 'Bidisha Roy', ca: 24, ese: 58, grade: 'E' },
                          { code: 'CS502', title: 'Compiler Design', fac: 'Kamini Kanchan', ca: 22, ese: 52, grade: 'A' },
                          { code: 'CS503', title: 'Operating System', fac: 'R.K Majumdar', ca: 23, ese: 56, grade: 'E' },
                          { code: 'CS504', title: 'Object-Oriented Programming (OOPs)', fac: 'Olivia Jana', ca: 24, ese: 60, grade: 'O' },
                          { code: 'CS505', title: 'Artificial Intelligence (A.I)', fac: 'Ramiz Raja', ca: 23, ese: 55, grade: 'E' },
                        ].map((row) => (
                          <tr key={row.code} className="h-10">
                            <td className="py-2 pr-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {row.code}
                            </td>
                            <td className="py-2 px-3 text-slate-800 dark:text-slate-200">{row.title}</td>
                            <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{row.fac}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{row.ca}/25</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{row.ese}/70</td>
                            <td className="py-2 pl-3 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                              {row.grade}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {section === 'payment' && (
                <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        Make Payment &amp; Examination Fee Gateway
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Payment Issues Helpline: <span className="font-mono">+91 8282071882</span>
                      </p>
                    </div>
                    <select
                      aria-label="Payment method"
                      value={paymentMethod}
                      onChange={(e) =>
                        setPaymentMethod(
                          e.target.value as 'UPI' | 'NetBanking' | 'Debit Card'
                        )
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="UPI">UPI Instant Pay</option>
                      <option value="NetBanking">NetBanking</option>
                      <option value="Debit Card">Debit / Credit Card</option>
                    </select>
                  </div>

                  <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                    {unpaidApplications.length === 0 ? (
                      <div className="py-6 text-center text-xs text-emerald-700 dark:text-emerald-400">
                        All examination and enrollment fees are paid. No dues remaining.
                      </div>
                    ) : (
                      unpaidApplications.map((app) => (
                        <div
                          key={app.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                        >
                          <div>
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {app.formTitle}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {app.semester} · Status: {app.paymentStatus}
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                              ₹{app.feeAmount.toLocaleString()}
                            </span>
                            <button
                              type="button"
                              disabled={payingId === app.id}
                              onClick={() => handlePayFee(app)}
                              className="rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                            >
                              {payingId === app.id ? 'Processing...' : 'Pay Now'}
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              )}

              {section === 'transactions' && (
                <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        Transaction History
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Verified fee payments stored in PostgreSQL
                      </p>
                    </div>
                    <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {transactions.length} Receipts
                    </span>
                  </div>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                          <th className="py-2 pr-3">Reference</th>
                          <th className="py-2 px-3">Fee Form</th>
                          <th className="py-2 px-3">Mode</th>
                          <th className="py-2 px-3 text-right">Amount</th>
                          <th className="py-2 pl-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {transactions.map((tx) => (
                          <tr key={tx.id} className="h-10">
                            <td className="py-2 pr-3 font-mono font-medium text-slate-900 dark:text-slate-100">
                              {tx.txRef}
                            </td>
                            <td className="py-2 px-3 text-slate-800 dark:text-slate-200">
                              {tx.formTitle}
                            </td>
                            <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                              {tx.paymentMethod}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                              ₹{tx.amount.toLocaleString()}
                            </td>
                            <td className="py-2 pl-3 text-right font-medium text-emerald-700 dark:text-emerald-400">
                              {tx.status}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {section === 'change_requests' && (
                <section className="grid gap-6 md:grid-cols-2">
                  <form
                    onSubmit={handleSubmitChangeRequest}
                    className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        Submit Service / Change Request
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Update photograph, spelling, elective paper, or CA4 mark inquiry.
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Request Category
                      </label>
                      <select
                        value={changeCategory}
                        onChange={(e) => setChangeCategory(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <option value="Photo / Name Spelling Correction">
                          Photo / Name Spelling Correction
                        </option>
                        <option value="Elective Subject Correction">
                          Elective Subject Correction
                        </option>
                        <option value="CA4 Examination Mark Query">
                          CA4 Examination Mark Query
                        </option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Description &amp; Supporting Details
                      </label>
                      <textarea
                        rows={3}
                        value={changeDetails}
                        onChange={(e) => setChangeDetails(e.target.value)}
                        placeholder="Describe the requested correction..."
                        className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submittingChange}
                      className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
                    >
                      {submittingChange ? 'Submitting...' : 'Submit Change Request'}
                    </button>
                  </form>

                  <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Recent Change Requests
                    </h3>
                    <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                      {changeRequests.length === 0 ? (
                        <p className="py-4 text-xs text-slate-500">
                          No change requests filed yet.
                        </p>
                      ) : (
                        changeRequests.map((req) => (
                          <div key={req.id} className="py-3 first:pt-0 last:pb-0 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {req.reqRef} · {req.category}
                              </span>
                              <span className="text-sky-700 dark:text-sky-400">
                                {req.status}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-600 dark:text-slate-400">
                              {req.details}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </section>
              )}

              {section === 'nep_exit' && (
                <form
                  onSubmit={handleSubmitNepExit}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      NEP 2020 Multiple Entry / Exit Declaration
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Link Academic Bank of Credits (ABC ID) for UG Certificate / Diploma Exit.
                    </p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Academic Bank of Credits (ABC ID)
                      </label>
                      <input
                        type="text"
                        value={abcId}
                        onChange={(e) => setAbcId(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        NEP Track Option
                      </label>
                      <select
                        value={exitLevel}
                        onChange={(e) => setExitLevel(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <option value="Continue Regular B.Tech CSE (No Exit)">
                          Continue Regular B.Tech CSE (No Exit)
                        </option>
                        <option value="UG Diploma Exit (After 2nd Year / 80 Credits)">
                          UG Diploma Exit (After 2nd Year / 80 Credits)
                        </option>
                        <option value="B.Sc Degree Exit (After 3rd Year / 120 Credits)">
                          B.Sc Degree Exit (After 3rd Year / 120 Credits)
                        </option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Remarks
                    </label>
                    <input
                      type="text"
                      value={exitReason}
                      onChange={(e) => setExitReason(e.target.value)}
                      placeholder="Optional mentor or HOD endorsement note"
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingForm}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    {submittingForm ? 'Recording...' : 'Submit NEP Exit Declaration'}
                  </button>
                </form>
              )}

              {(section === 'profile' || section === 'security') && (
                <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        {section === 'profile' ? 'Student Account & Profile' : 'Account Security'}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        University enrollment details &amp; session security controls
                      </p>
                    </div>
                    <Users className="h-5 w-5 text-slate-400" aria-hidden="true" />
                  </div>
                  <div className="grid gap-4 text-xs sm:grid-cols-2">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Full Name</div>
                      <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                        {displayStudentName}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">University Roll Number</div>
                      <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {rollNumber}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Registered Email</div>
                      <div className="mt-0.5 font-mono text-slate-900 dark:text-slate-100">
                        {displayEmail}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Affiliated College &amp; Program</div>
                      <div className="mt-0.5 text-slate-900 dark:text-slate-100">
                        {programLabel}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={onChangePasswordRequested}
                      className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Reset Portal Password
                    </button>
                    <button
                      type="button"
                      onClick={onLogout}
                      className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-700"
                    >
                      Logout
                    </button>
                  </div>
                </section>
              )}
            </>
          )}

          {/* Footer matching university notice */}
          <footer className="rounded-xl border border-slate-200 bg-white px-5 py-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <span>
                © 2026 Maulana Abul Kalam Azad University of Technology. All rights reserved.
              </span>
              <span>
                For the best view use Mozilla Firefox or Google Chrome browser.
              </span>
            </div>
          </footer>
        </div>
      </div>

      {/* Form Wizard Modal */}
      {activeForm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${activeForm.title} Wizard`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <div className="text-xs font-medium text-sky-700 dark:text-sky-400">
                  University Form Wizard · Session 2026-27
                </div>
                <h3 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  {activeForm.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveForm(null)}
                aria-label="Close form wizard"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="mt-4 space-y-4">
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {activeForm.description}
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Semester
                </label>
                <select
                  value={wizardSemester}
                  onChange={(e) => setWizardSemester(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="Fifth Semester (5th Sem)">Fifth Semester (5th Sem)</option>
                  <option value="Third Semester (3rd Sem)">Third Semester (3rd Sem)</option>
                  <option value="Sixth Semester (6th Sem)">Sixth Semester (6th Sem)</option>
                </select>
              </div>

              {activeForm.category === 'Mentor' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Select Faculty Mentor
                  </label>
                  <select
                    value={selectedMentor}
                    onChange={(e) => setSelectedMentor(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {faculty.map((f) => (
                      <option key={f.id} value={`${f.name} (${f.department})`}>
                        {f.name} — {f.department}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Paper / Remarks
                </label>
                <textarea
                  rows={2}
                  value={wizardNotes}
                  onChange={(e) => setWizardNotes(e.target.value)}
                  placeholder="Enter paper codes, certificate ID, or confirmation notes"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  Applicable Fee: ₹{activeForm.feeAmount.toLocaleString()}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveForm(null)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingForm}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{submittingForm ? 'Submitting...' : 'Submit Application'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
