import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookCheck,
  Building2,
  CalendarX2,
  CheckCircle2,
  KeyRound,
  Loader2,
  Pencil,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  analyzeSkillGapAndEligibility,
  calculateOverdueFine,
  calculateSGPA,
  calculateSubjectAttendance,
  evaluateRubricAssignment,
  queryRagKnowledgeBase,
} from '../core/engines';
import type { InstitutionalSnapshot, StudentRecord, UserRole } from '../core/types';
import { safeParseJsonResponse } from '../lib/safeFetch';
import type { AuthenticatedSession } from './LoginPage';

interface PortalAccountRecord {
  id: number;
  role: 'faculty' | 'college';
  actorId: string;
  displayName: string;
  email: string;
  department: string;
  accountStatus: 'Active' | 'Suspended';
  updatedAt: string | null;
}

interface OperationsPortalViewProps {
  activeRole: UserRole;
  actorId?: string;
  sessionToken?: string;
  data: InstitutionalSnapshot;
  onRefreshState: (next: InstitutionalSnapshot) => void;
  onUpdateSession?: (nextSession: AuthenticatedSession) => void;
  onSendToSwarm: (prompt: string) => void;
}

const GEMINI_ROLE_CONFIG: Record<
  UserRole,
  { title: string; subtitle: string; defaultTopic: string; buttonLabel: string }
> = {
  student: {
    title: 'Gemini AI Study Notes & Quiz Generator',
    subtitle: 'Agent 1 · Grounded in Edu Flow ERP RAG Knowledge Base',
    defaultTopic: 'CS601 Raft Consensus & Leader Election',
    buttonLabel: 'Generate Notes & Quiz',
  },
  faculty: {
    title: 'Gemini AI Lesson Plan & Rubric Copilot',
    subtitle: 'Agent 5 · Aligned with Curriculum DB & Rubric Standards',
    defaultTopic: 'CS601 Raft Consensus & Fault Tolerance',
    buttonLabel: 'Draft 60-Min Lesson Plan',
  },
  college: {
    title: 'Gemini AI College Operations & Curriculum Brief',
    subtitle: 'College Portal · Coordinates Departments, Timetable, Resources & Placements',
    defaultTopic: 'Spring Semester Department Readiness & Campus Career Drives',
    buttonLabel: 'Generate College Brief',
  },
  admin: {
    title: 'Gemini AI Executive Institutional Brief',
    subtitle: 'Agent 8 · Synthesizes live student, fee, and compliance metrics',
    defaultTopic: 'Semester 6 Academic Health & Financial Reconciliation',
    buttonLabel: 'Generate Executive Brief',
  },
};

export function OperationsPortalView({
  activeRole,
  actorId,
  sessionToken,
  data,
  onRefreshState,
  onUpdateSession,
  onSendToSwarm,
}: OperationsPortalViewProps) {
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const geminiConfig = GEMINI_ROLE_CONFIG[activeRole];
  const [geminiTopic, setGeminiTopic] = useState('');
  const [geminiOutput, setGeminiOutput] = useState<string | null>(null);
  const [geminiModel, setGeminiModel] = useState<string | null>(null);
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiError, setGeminiError] = useState<string | null>(null);

  // Student RAG search
  const [ragQuery, setRagQuery] = useState('Raft consensus');
  const ragMatches = queryRagKnowledgeBase(ragQuery, data.ragDocuments, activeRole);

  // Faculty marks upload form
  const [markStudentId, setMarkStudentId] = useState('STU-2026-001');
  const [markCourseCode, setMarkCourseCode] = useState('CS602');
  const [internalInput, setInternalInput] = useState('34');
  const [externalInput, setExternalInput] = useState('50');

  // Faculty timetable solver form
  const [slotDay, setSlotDay] = useState<'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri'>('Thu');
  const [slotTime, setSlotTime] = useState('14:00-15:00');
  const [slotCourse, setSlotCourse] = useState('CS602');
  const [slotFaculty, setSlotFaculty] = useState('FAC-101');
  const [slotRoom, setSlotRoom] = useState('LH-201');
  const [slotCapacity, setSlotCapacity] = useState('80');
  const [slotStudents, setSlotStudents] = useState('62');

  // Faculty rubric grader state
  const [rubricScores, setRubricScores] = useState([36, 34, 18]);

  // Resource & Placement student selector
  const [issueStudentId, setIssueStudentId] = useState('STU-2026-001');
  const [placementStudentId, setPlacementStudentId] = useState('STU-2026-001');

  // College Portal sub-page & notice form state
  const [collegeSubPage, setCollegeSubPage] = useState<
    'campus' | 'admissions' | 'timetable' | 'resources'
  >('campus');
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeCategory, setNoticeCategory] = useState<
    'Academic' | 'Examination' | 'Events' | 'Admissions'
  >('Academic');
  const [noticeAudience, setNoticeAudience] = useState('All Campus Cohorts');
  const [noticeSummary, setNoticeSummary] = useState('');

  // Admin self-service credential change state
  const [adminNewUsername, setAdminNewUsername] = useState(
    activeRole === 'admin' && actorId ? actorId : 'admin'
  );
  const [adminCurrentPassword, setAdminCurrentPassword] = useState('');
  const [adminNewPassword, setAdminNewPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');

  // Admin full student registry control state
  const [showAddStudentForm, setShowAddStudentForm] = useState(false);
  const [newStName, setNewStName] = useState('');
  const [newStRoll, setNewStRoll] = useState('');
  const [newStEmail, setNewStEmail] = useState('');
  const [newStDept, setNewStDept] = useState('Computer Science');
  const [newStSemester, setNewStSemester] = useState('5');
  const [newStCgpa, setNewStCgpa] = useState('8.50');
  const [newStFeeBalance, setNewStFeeBalance] = useState('0');
  const [newStPassword, setNewStPassword] = useState('');

  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [editStName, setEditStName] = useState('');
  const [editStRoll, setEditStRoll] = useState('');
  const [editStEmail, setEditStEmail] = useState('');
  const [editStDept, setEditStDept] = useState('');
  const [editStSemester, setEditStSemester] = useState('5');
  const [editStCgpa, setEditStCgpa] = useState('8.50');
  const [editStBacklogs, setEditStBacklogs] = useState('0');
  const [editStFeeBalance, setEditStFeeBalance] = useState('0');
  const [editStPassword, setEditStPassword] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Admin Faculty & College portal accounts management state
  const [portalAccounts, setPortalAccounts] = useState<PortalAccountRecord[]>([]);
  const [portalAccountsLoading, setPortalAccountsLoading] = useState(false);
  const [portalFilter, setPortalFilter] = useState<'all' | 'faculty' | 'college'>('all');
  const [showAddPortalForm, setShowAddPortalForm] = useState(false);
  const [newPortalRole, setNewPortalRole] = useState<'faculty' | 'college'>('faculty');
  const [newPortalActorId, setNewPortalActorId] = useState('');
  const [newPortalName, setNewPortalName] = useState('');
  const [newPortalEmail, setNewPortalEmail] = useState('');
  const [newPortalDept, setNewPortalDept] = useState('Computer Science');
  const [newPortalPassword, setNewPortalPassword] = useState('');

  const [editingPortal, setEditingPortal] = useState<PortalAccountRecord | null>(null);
  const [editPortalName, setEditPortalName] = useState('');
  const [editPortalEmail, setEditPortalEmail] = useState('');
  const [editPortalDept, setEditPortalDept] = useState('');
  const [editPortalPassword, setEditPortalPassword] = useState('');
  const [confirmDeletePortalId, setConfirmDeletePortalId] = useState<string | null>(null);

  const loadPortalAccounts = useCallback(async () => {
    if (activeRole !== 'admin' || !sessionToken) return;
    setPortalAccountsLoading(true);
    try {
      const res = await fetch('/api/admin/portals', {
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      const parsed = await safeParseJsonResponse<{
        accounts?: PortalAccountRecord[];
        error?: string;
      }>(res);
      if (parsed.ok && Array.isArray(parsed.data?.accounts)) {
        setPortalAccounts(parsed.data.accounts);
      }
    } catch {
      // Ignore silent background load error
    } finally {
      setPortalAccountsLoading(false);
    }
  }, [activeRole, sessionToken]);

  useEffect(() => {
    if (activeRole === 'admin' && sessionToken) {
      void loadPortalAccounts();
    }
  }, [activeRole, sessionToken, loadPortalAccounts]);

  async function handleUpdateAdminCredentials(e: React.FormEvent) {
    e.preventDefault();
    setBusyKey('admin-creds');
    setStatusMessage(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (sessionToken) {
        headers.Authorization = `Bearer ${sessionToken}`;
      }
      const res = await fetch('/api/admin/credentials', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          currentPassword: adminCurrentPassword,
          newUsername: adminNewUsername,
          newPassword: adminNewPassword,
          confirmPassword: adminConfirmPassword,
        }),
      });
      const parsed = await safeParseJsonResponse<{
        ok?: boolean;
        account?: { username: string };
        session?: AuthenticatedSession;
        state?: InstitutionalSnapshot;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.ok) {
        setStatusMessage({
          type: 'error',
          text: parsed.error ?? json?.error ?? 'Failed to update admin credentials.',
        });
        return;
      }
      if (json.session && onUpdateSession) {
        onUpdateSession(json.session);
      }
      if (json.state) {
        onRefreshState(json.state);
      }
      setAdminCurrentPassword('');
      setAdminNewPassword('');
      setAdminConfirmPassword('');
      setStatusMessage({
        type: 'success',
        text: `Admin credentials saved (username: ${json.account?.username ?? adminNewUsername}).`,
      });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Network error updating credentials.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCreateStudent(e: React.FormEvent) {
    e.preventDefault();
    setBusyKey('admin-add-student');
    setStatusMessage(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (sessionToken) {
        headers.Authorization = `Bearer ${sessionToken}`;
      }
      const res = await fetch('/api/admin/students', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: newStName,
          rollNumber: newStRoll,
          email: newStEmail,
          department: newStDept,
          semester: Number(newStSemester),
          cgpa: Number(newStCgpa),
          feeBalance: Number(newStFeeBalance),
          password: newStPassword,
          actorId: actorId ?? 'admin',
        }),
      });
      const parsed = await safeParseJsonResponse<{
        student?: StudentRecord;
        state?: InstitutionalSnapshot;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.student) {
        setStatusMessage({
          type: 'error',
          text: parsed.error ?? json?.error ?? 'Failed to create student.',
        });
        return;
      }
      if (json.state) {
        onRefreshState(json.state);
      }
      setStatusMessage({
        type: 'success',
        text: `Enrolled ${json.student.name} (${json.student.rollNumber ?? json.student.id}).`,
      });
      setNewStName('');
      setNewStRoll('');
      setNewStEmail('');
      setNewStSemester('5');
      setNewStCgpa('8.50');
      setNewStFeeBalance('0');
      setNewStPassword('');
      setShowAddStudentForm(false);
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Network error adding student.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  function startEditingStudent(st: StudentRecord) {
    setEditingStudent(st);
    setEditStName(st.name);
    setEditStRoll(st.rollNumber ?? st.id);
    setEditStEmail(st.email);
    setEditStDept(st.department);
    setEditStSemester(String(st.semester));
    setEditStCgpa(st.cgpa.toFixed(2));
    setEditStBacklogs(String(st.backlogs));
    setEditStFeeBalance(String(st.feeBalance));
    setEditStPassword('');
    setConfirmDeleteId(null);
  }

  async function handleSaveStudentEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingStudent) return;
    setBusyKey(`edit-${editingStudent.id}`);
    setStatusMessage(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (sessionToken) {
        headers.Authorization = `Bearer ${sessionToken}`;
      }
      const res = await fetch(
        `/api/admin/students/${encodeURIComponent(editingStudent.id)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify({
            name: editStName,
            rollNumber: editStRoll,
            email: editStEmail,
            department: editStDept,
            semester: Number(editStSemester),
            cgpa: Number(editStCgpa),
            backlogs: Number(editStBacklogs),
            feeBalance: Number(editStFeeBalance),
            newPassword: editStPassword.trim() || undefined,
            actorId: actorId ?? 'admin',
          }),
        }
      );
      const parsed = await safeParseJsonResponse<{
        student?: StudentRecord;
        state?: InstitutionalSnapshot;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.student) {
        setStatusMessage({
          type: 'error',
          text: parsed.error ?? json?.error ?? 'Failed to update student.',
        });
        return;
      }
      if (json.state) {
        onRefreshState(json.state);
      }
      setStatusMessage({
        type: 'success',
        text: `Updated ${json.student.name}.`,
      });
      setEditingStudent(null);
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Network error updating student.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleStudentStatus(st: StudentRecord) {
    const nextStatus = st.accountStatus === 'Suspended' ? 'Active' : 'Suspended';
    setBusyKey(`status-${st.id}`);
    setStatusMessage(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (sessionToken) {
        headers.Authorization = `Bearer ${sessionToken}`;
      }
      const res = await fetch(
        `/api/admin/students/${encodeURIComponent(st.id)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify({
            accountStatus: nextStatus,
            actorId: actorId ?? 'admin',
          }),
        }
      );
      const parsed = await safeParseJsonResponse<{
        student?: StudentRecord;
        state?: InstitutionalSnapshot;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.student) {
        setStatusMessage({
          type: 'error',
          text: parsed.error ?? json?.error ?? 'Failed to update student status.',
        });
        return;
      }
      if (json.state) {
        onRefreshState(json.state);
      }
      setStatusMessage({
        type: 'success',
        text: `${json.student.name} portal access set to ${nextStatus}.`,
      });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Network error updating status.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteStudent(st: StudentRecord) {
    setBusyKey(`del-${st.id}`);
    setStatusMessage(null);
    try {
      const headers: Record<string, string> = {};
      if (sessionToken) {
        headers.Authorization = `Bearer ${sessionToken}`;
      }
      const res = await fetch(
        `/api/admin/students/${encodeURIComponent(st.id)}?actorId=${encodeURIComponent(actorId ?? 'admin')}`,
        {
          method: 'DELETE',
          headers,
        }
      );
      const parsed = await safeParseJsonResponse<{
        deleted?: StudentRecord;
        state?: InstitutionalSnapshot;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.deleted) {
        setStatusMessage({
          type: 'error',
          text: parsed.error ?? json?.error ?? 'Failed to remove student.',
        });
        return;
      }
      if (json.state) {
        onRefreshState(json.state);
      }
      setConfirmDeleteId(null);
      if (editingStudent?.id === st.id) {
        setEditingStudent(null);
      }
      setStatusMessage({
        type: 'success',
        text: `Removed ${json.deleted.name} (${json.deleted.rollNumber ?? json.deleted.id}).`,
      });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Network error deleting student.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCreatePortalAccount(e: React.FormEvent) {
    e.preventDefault();
    setBusyKey('admin-add-portal');
    setStatusMessage(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (sessionToken) {
        headers.Authorization = `Bearer ${sessionToken}`;
      }
      const res = await fetch('/api/admin/portals', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          role: newPortalRole,
          actorId: newPortalActorId,
          displayName: newPortalName,
          email: newPortalEmail,
          department: newPortalDept,
          password: newPortalPassword,
          adminActorId: actorId ?? 'admin',
        }),
      });
      const parsed = await safeParseJsonResponse<{
        account?: PortalAccountRecord;
        accounts?: PortalAccountRecord[];
        state?: InstitutionalSnapshot;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.account) {
        setStatusMessage({
          type: 'error',
          text: parsed.error ?? json?.error ?? 'Failed to create portal account.',
        });
        return;
      }
      if (Array.isArray(json.accounts)) {
        setPortalAccounts(json.accounts);
      } else {
        void loadPortalAccounts();
      }
      if (json.state) {
        onRefreshState(json.state);
      }
      setStatusMessage({
        type: 'success',
        text: `Added ${json.account.role === 'faculty' ? 'Faculty' : 'College'} Portal account: ${json.account.displayName} (${json.account.actorId}).`,
      });
      setNewPortalActorId('');
      setNewPortalName('');
      setNewPortalEmail('');
      setNewPortalPassword('');
      setShowAddPortalForm(false);
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Network error adding portal account.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  function startEditingPortalAccount(acc: PortalAccountRecord) {
    setEditingPortal(acc);
    setEditPortalName(acc.displayName);
    setEditPortalEmail(acc.email);
    setEditPortalDept(acc.department);
    setEditPortalPassword('');
    setConfirmDeletePortalId(null);
  }

  async function handleSavePortalEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPortal) return;
    setBusyKey(`edit-portal-${editingPortal.actorId}`);
    setStatusMessage(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (sessionToken) {
        headers.Authorization = `Bearer ${sessionToken}`;
      }
      const res = await fetch(
        `/api/admin/portals/${encodeURIComponent(editingPortal.actorId)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify({
            displayName: editPortalName,
            email: editPortalEmail,
            department: editPortalDept,
            newPassword: editPortalPassword.trim() || undefined,
            adminActorId: actorId ?? 'admin',
          }),
        }
      );
      const parsed = await safeParseJsonResponse<{
        account?: PortalAccountRecord;
        accounts?: PortalAccountRecord[];
        state?: InstitutionalSnapshot;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.account) {
        setStatusMessage({
          type: 'error',
          text: parsed.error ?? json?.error ?? 'Failed to update portal account.',
        });
        return;
      }
      if (Array.isArray(json.accounts)) {
        setPortalAccounts(json.accounts);
      } else {
        void loadPortalAccounts();
      }
      if (json.state) {
        onRefreshState(json.state);
      }
      setStatusMessage({
        type: 'success',
        text: `Updated ${json.account.displayName} (${json.account.actorId}).`,
      });
      setEditingPortal(null);
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Network error updating portal account.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTogglePortalStatus(acc: PortalAccountRecord) {
    const nextStatus = acc.accountStatus === 'Suspended' ? 'Active' : 'Suspended';
    setBusyKey(`status-portal-${acc.actorId}`);
    setStatusMessage(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (sessionToken) {
        headers.Authorization = `Bearer ${sessionToken}`;
      }
      const res = await fetch(
        `/api/admin/portals/${encodeURIComponent(acc.actorId)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify({
            accountStatus: nextStatus,
            adminActorId: actorId ?? 'admin',
          }),
        }
      );
      const parsed = await safeParseJsonResponse<{
        account?: PortalAccountRecord;
        accounts?: PortalAccountRecord[];
        state?: InstitutionalSnapshot;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.account) {
        setStatusMessage({
          type: 'error',
          text: parsed.error ?? json?.error ?? 'Failed to update portal status.',
        });
        return;
      }
      if (Array.isArray(json.accounts)) {
        setPortalAccounts(json.accounts);
      } else {
        void loadPortalAccounts();
      }
      if (json.state) {
        onRefreshState(json.state);
      }
      setStatusMessage({
        type: 'success',
        text: `${json.account.displayName} (${json.account.actorId}) set to ${nextStatus}.`,
      });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Network error updating portal status.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeletePortalAccount(acc: PortalAccountRecord) {
    setBusyKey(`del-portal-${acc.actorId}`);
    setStatusMessage(null);
    try {
      const headers: Record<string, string> = {};
      if (sessionToken) {
        headers.Authorization = `Bearer ${sessionToken}`;
      }
      const res = await fetch(
        `/api/admin/portals/${encodeURIComponent(acc.actorId)}?actorId=${encodeURIComponent(actorId ?? 'admin')}`,
        {
          method: 'DELETE',
          headers,
        }
      );
      const parsed = await safeParseJsonResponse<{
        deleted?: PortalAccountRecord;
        accounts?: PortalAccountRecord[];
        state?: InstitutionalSnapshot;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.deleted) {
        setStatusMessage({
          type: 'error',
          text: parsed.error ?? json?.error ?? 'Failed to remove portal account.',
        });
        return;
      }
      if (Array.isArray(json.accounts)) {
        setPortalAccounts(json.accounts);
      } else {
        void loadPortalAccounts();
      }
      if (json.state) {
        onRefreshState(json.state);
      }
      setConfirmDeletePortalId(null);
      if (editingPortal?.actorId === acc.actorId) {
        setEditingPortal(null);
      }
      setStatusMessage({
        type: 'success',
        text: `Removed ${json.deleted.role} portal account ${json.deleted.displayName} (${json.deleted.actorId}).`,
      });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Network error deleting portal account.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function runGeminiAssist(e: React.FormEvent) {
    e.preventDefault();
    setGeminiLoading(true);
    setGeminiError(null);
    try {
      const res = await fetch('/api/gemini/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: activeRole,
          topic: geminiTopic.trim() || geminiConfig.defaultTopic,
        }),
      });
      const parsed = await safeParseJsonResponse<{
        output?: string;
        modelUsed?: string;
        state?: InstitutionalSnapshot;
        error?: string;
      }>(res);
      const json = parsed.data;
      if (!parsed.ok || !json?.output) {
        setGeminiError(parsed.error ?? json?.error ?? 'Gemini AI request failed.');
        return;
      }
      setGeminiOutput(json.output);
      setGeminiModel(json.modelUsed ?? 'gemini-4-hydrogen');
      if (json.state) {
        onRefreshState(json.state);
      }
    } catch (err: unknown) {
      setGeminiError(
        err instanceof Error ? err.message : 'Network error calling Gemini API.'
      );
    } finally {
      setGeminiLoading(false);
    }
  }

  async function postAction(
    key: string,
    url: string,
    body: Record<string, unknown>,
    successText: (json: Record<string, unknown>) => string
  ) {
    setBusyKey(key);
    setStatusMessage(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (sessionToken) {
        headers.Authorization = `Bearer ${sessionToken}`;
      }
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      const parsed = await safeParseJsonResponse<Record<string, unknown>>(res);
      const json = parsed.data ?? {};
      if (!parsed.ok) {
        const conflictList = Array.isArray(json.conflicts)
          ? ` (${(json.conflicts as string[]).join(' ')})`
          : '';
        setStatusMessage({
          type: 'error',
          text: `${String(parsed.error ?? json.error ?? 'Operation failed')}${conflictList}`,
        });
        return;
      }
      if (json.state) {
        onRefreshState(json.state as InstitutionalSnapshot);
      }
      setStatusMessage({ type: 'success', text: successText(json) });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Network error',
      });
    } finally {
      setBusyKey(null);
    }
  }

  const nowIso = new Date().toISOString();

  // Common student data for Student Portal
  const activeStudent =
    data.students.find((s) => s.rollNumber === actorId || s.id === actorId) ??
    data.students.find((s) => s.id === 'STU-2026-001') ??
    data.students[0];
  const studentAttendance = data.attendance
    .filter((a) => a.studentId === activeStudent.id)
    .map((a) => calculateSubjectAttendance(a));
  const studentMarks = data.examMarks.filter((m) => m.studentId === activeStudent.id);
  const sgpaSummary = calculateSGPA(studentMarks);
  const studentLoans = data.loans.filter((l) => l.studentId === activeStudent.id);
  const activeFineTotal = studentLoans
    .filter((l) => l.status !== 'Returned')
    .reduce((sum, l) => sum + calculateOverdueFine(l, nowIso).fineAmount, 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {statusMessage && (
        <div
          role="status"
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
            statusMessage.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {activeRole === 'student' && (
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Semester 6 SGPA</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {sgpaSummary.sgpa.toFixed(2)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {sgpaSummary.totalCredits} Credits · Grading Engine
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Cumulative CGPA</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {activeStudent.cgpa.toFixed(2)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {activeStudent.backlogs} Active Backlogs
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Attendance Alerts</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                {studentAttendance.filter((a) => a.belowThreshold).length}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Threshold: 75.0% minimum
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Accrued Library Fine</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                ₹{activeFineTotal.toFixed(2)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {studentLoans.filter((l) => l.status !== 'Returned').length} Active Loans
              </div>
            </div>
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Subject Attendance &amp; 75% Threshold
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Agent 2 · Deterministic Attendance DB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSendToSwarm(
                      'Check my subject-wise attendance and compute how many classes I need to reach 75%.'
                    )
                  }
                  className="text-xs font-medium text-sky-700 hover:text-sky-800 dark:text-sky-400 dark:hover:text-sky-300 whitespace-nowrap"
                >
                  Ask Agent 2
                </button>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:text-slate-400 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-2 pr-3">Course</th>
                      <th className="py-2 px-3 text-right">Attended</th>
                      <th className="py-2 px-3 text-right">Percentage</th>
                      <th className="py-2 pl-3 text-right">Policy State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {studentAttendance.map((row) => (
                      <tr key={row.courseCode} className="h-11">
                        <td className="py-2 pr-3 font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                          {row.courseCode}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                          {row.attendedClasses}/{row.totalClasses}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {row.percentage.toFixed(2)}%
                        </td>
                        <td className="py-2 pl-3 text-right text-xs font-medium">
                          {row.belowThreshold ? (
                            <span className="text-amber-700 dark:text-amber-400">
                              Below 75% (+{row.classesNeededFor75} needed)
                            </span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400">Nominal</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Examination &amp; SGPA Breakdown
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Agent 3 · Deterministic Grading Engine
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSendToSwarm(
                      'Generate a result analysis and SGPA summary for my Semester 6 courses.'
                    )
                  }
                  className="text-xs font-medium text-sky-700 hover:text-sky-800 dark:text-sky-400 dark:hover:text-sky-300 whitespace-nowrap"
                >
                  Ask Agent 3
                </button>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:text-slate-400 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-2 pr-3">Course</th>
                      <th className="py-2 px-3 text-right">Credits</th>
                      <th className="py-2 px-3 text-right">Marks</th>
                      <th className="py-2 pl-3 text-right">Grade</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sgpaSummary.courseBreakdown.map((item) => (
                      <tr key={item.courseCode} className="h-11">
                        <td className="py-2 pr-3 font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                          {item.courseCode}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                          {item.credits}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                          {item.totalMarks}/100
                        </td>
                        <td className="py-2 pl-3 text-right font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {item.letterGrade} ({item.gradePoint})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    RAG Study Knowledge Base
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Agent 1 · Indexed Syllabi &amp; Lecture Notes (Role-Scoped)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSendToSwarm(
                      `Build a personalized study plan and 3-question quiz on "${ragQuery}" grounded in the RAG Knowledge Base.`
                    )
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-800 dark:text-sky-400 dark:hover:text-sky-300 whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Generate Quiz &amp; Plan
                </button>
              </div>
              <div className="mt-4">
                <label htmlFor="student-rag-search" className="sr-only">
                  Search indexed syllabi and notes
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400 dark:text-slate-500 dark:text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="student-rag-search"
                    type="text"
                    value={ragQuery}
                    onChange={(e) => setRagQuery(e.target.value)}
                    placeholder="mayank"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 py-2 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-sky-600 focus:bg-white focus:outline-none dark:focus:bg-slate-950"
                  />
                </div>
              </div>
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {ragMatches.length === 0 ? (
                  <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                    No matching syllabi or notes for your role scope.
                  </p>
                ) : (
                  ragMatches.map((doc) => (
                    <div key={doc.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{doc.title}</span>
                        <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          Score {doc.relevanceScore}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {doc.content}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6">
              <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Placement Eligibility &amp; Skill Gap
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Agent 7 · Deterministic Eligibility &amp; Skill Matcher
                </p>
              </div>
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {data.placementDrives.map((drive) => {
                  const evalResult = analyzeSkillGapAndEligibility(activeStudent, drive);
                  return (
                    <div key={drive.id} className="py-3.5 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {drive.company} · {drive.roleTitle}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            Min CGPA {drive.minCgpa.toFixed(1)} · Package {drive.packageLpa} LPA ·{' '}
                            {drive.type}
                          </div>
                        </div>
                        <span
                          className={`text-xs font-medium whitespace-nowrap ${
                            evalResult.eligible ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {evalResult.eligible ? 'Eligible' : 'Not Eligible'}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                        <span>
                          Skill Match:{' '}
                          <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {evalResult.matchPercentage}%
                          </strong>
                        </span>
                        <span>
                          {evalResult.missingSkills.length > 0
                            ? `Missing: ${evalResult.missingSkills.join(', ')}`
                            : 'All required skills matched'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </>
      )}

      {activeRole === 'faculty' && (
        <>
          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6">
            <div className="flex flex-col justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Live QR Attendance Roster &amp; 75% Alert Trigger
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Agent 2 · Marking a student absent below 75% automatically invokes Alert Trigger (SMS / Email / Push)
                </p>
              </div>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:text-slate-400 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 px-3">Course</th>
                    <th className="py-2 px-3 text-right">Classes</th>
                    <th className="py-2 px-3 text-right">Percentage</th>
                    <th className="py-2 px-3">Threshold Status</th>
                    <th className="py-2 pl-3 text-right">QR Scan Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.attendance.map((rec) => {
                    const st = data.students.find((s) => s.id === rec.studentId);
                    const stats = calculateSubjectAttendance(rec);
                    return (
                      <tr key={rec.id} className="h-12">
                        <td className="py-2 pr-3">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {st?.name ?? rec.studentId}
                          </div>
                          <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                            {rec.studentId}
                          </div>
                        </td>
                        <td className="py-2 px-3 font-mono text-xs text-slate-800 dark:text-slate-200">
                          {rec.courseCode}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                          {stats.attendedClasses}/{stats.totalClasses}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {stats.percentage.toFixed(2)}%
                        </td>
                        <td className="py-2 px-3 text-xs font-medium">
                          {stats.belowThreshold ? (
                            <span className="text-amber-700 dark:text-amber-400">
                              Below 75% Alert (+{stats.classesNeededFor75} needed)
                            </span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400">Above 75%</span>
                          )}
                        </td>
                        <td className="py-2 pl-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyKey === `${rec.id}-p`}
                              onClick={() =>
                                postAction(
                                  `${rec.id}-p`,
                                  '/api/attendance/mark',
                                    {
                                      studentId: rec.studentId,
                                      courseCode: rec.courseCode,
                                      present: true,
                                      actorRole: activeRole,
                                      actorId: actorId ?? 'FAC-101',
                                    },
                                    () =>
                                      `Marked ${st?.name ?? rec.studentId} present in ${rec.courseCode}.`
                                  )
                                }
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                              >
                                Mark Present
                              </button>
                              <button
                                type="button"
                                disabled={busyKey === `${rec.id}-a`}
                                onClick={() =>
                                  postAction(
                                    `${rec.id}-a`,
                                    '/api/attendance/mark',
                                    {
                                      studentId: rec.studentId,
                                      courseCode: rec.courseCode,
                                      present: false,
                                      actorRole: activeRole,
                                      actorId: actorId ?? 'FAC-101',
                                    },
                                  (json) =>
                                    json.triggeredAlert
                                      ? `Marked absent in ${rec.courseCode}. Attendance fell below 75% — Alert Trigger dispatched.`
                                      : `Marked absent in ${rec.courseCode}.`
                                )
                              }
                              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 whitespace-nowrap dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/50"
                            >
                              Mark Absent
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6">
              <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Intelligent Timetable &amp; Constraint Solver
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Agent 4 · Enforces room capacity, faculty availability &amp; zero collisions
                </p>
              </div>
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {data.timetable.map((slot) => (
                  <div
                    key={slot.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0"
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        <span className="font-mono">{slot.courseCode}</span> · {slot.day}{' '}
                        <span className="font-mono tabular-nums">{slot.timeSlot}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Room {slot.roomId} ({slot.studentCount}/{slot.roomCapacity} seats) ·{' '}
                        <span
                          className={
                            slot.status === 'Cancelled'
                              ? 'font-medium text-red-700 dark:text-red-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {slot.status}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey === `tt-${slot.id}`}
                      onClick={() =>
                        postAction(
                          `tt-${slot.id}`,
                          '/api/timetable/cancel',
                          { slotId: slot.id, actorRole: activeRole, actorId: actorId ?? 'FAC-101' },
                          () =>
                            `Updated ${slot.courseCode} status and dispatched Calendar Sync + Notice Board Broadcast.`
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <CalendarX2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {slot.status === 'Cancelled' ? 'Restore Class' : 'Cancel & Broadcast'}
                    </button>
                  </div>
                ))}
              </div>

              <form
                className="mt-5 space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  postAction(
                    'tt-add',
                    '/api/timetable/schedule',
                    {
                      day: slotDay,
                      timeSlot: slotTime,
                      courseCode: slotCourse,
                      facultyId: slotFaculty,
                      roomId: slotRoom,
                      roomCapacity: Number(slotCapacity),
                      studentCount: Number(slotStudents),
                      actorRole: activeRole,
                      actorId: actorId ?? 'FAC-101',
                    },
                    () => `Constraint Solver verified and allocated ${slotCourse} in ${slotRoom}.`
                  );
                }}
              >
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Allocate New Slot via Constraint Solver API
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <select
                    aria-label="Day"
                    value={slotDay}
                    onChange={(e) =>
                      setSlotDay(e.target.value as 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri')
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="Mon">Mon</option>
                    <option value="Tue">Tue</option>
                    <option value="Wed">Wed</option>
                    <option value="Thu">Thu</option>
                    <option value="Fri">Fri</option>
                  </select>
                  <input
                    aria-label="Time slot"
                    value={slotTime}
                    onChange={(e) => setSlotTime(e.target.value)}
                    placeholder="mayank"
                    className="rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                  <input
                    aria-label="Course code"
                    value={slotCourse}
                    onChange={(e) => setSlotCourse(e.target.value)}
                    placeholder="mayank"
                    className="rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                  <input
                    aria-label="Room ID"
                    value={slotRoom}
                    onChange={(e) => setSlotRoom(e.target.value)}
                    placeholder="mayank"
                    className="rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Faculty"
                    value={slotFaculty}
                    onChange={(e) => setSlotFaculty(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {data.faculty.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.id})
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label="Room capacity"
                    type="number"
                    value={slotCapacity}
                    onChange={(e) => setSlotCapacity(e.target.value)}
                    className="w-24 rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                    placeholder="mayank"
                  />
                  <input
                    aria-label="Student count"
                    type="number"
                    value={slotStudents}
                    onChange={(e) => setSlotStudents(e.target.value)}
                    className="w-24 rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                    placeholder="mayank"
                  />
                  <button
                    type="submit"
                    disabled={busyKey === 'tt-add'}
                    className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 whitespace-nowrap"
                  >
                    Run Constraint Solver
                  </button>
                </div>
              </form>
            </div>

            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6">
                <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Internal Marks Upload (Grading Engine)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Agent 3 · Updates marks &amp; recalculates student CGPA deterministically
                  </p>
                </div>
                <form
                  className="mt-4 grid gap-3 sm:grid-cols-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    postAction(
                      'marks-upload',
                      '/api/marks/upload',
                      {
                        studentId: markStudentId,
                        courseCode: markCourseCode,
                        internalMarks: Number(internalInput),
                        externalMarks: Number(externalInput),
                        actorRole: activeRole,
                        actorId: actorId ?? 'FAC-101',
                      },
                      () =>
                        `Uploaded marks for ${markStudentId} (${markCourseCode}) and recalculated CGPA.`
                    );
                  }}
                >
                  <div>
                    <label htmlFor="mark-student" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Student ID
                    </label>
                    <select
                      id="mark-student"
                      value={markStudentId}
                      onChange={(e) => setMarkStudentId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {data.students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.id})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="mark-course" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Course Code
                    </label>
                    <input
                      id="mark-course"
                      value={markCourseCode}
                      onChange={(e) => setMarkCourseCode(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="mark-internal" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Internal (0-40)
                    </label>
                    <input
                      id="mark-internal"
                      type="number"
                      min={0}
                      max={40}
                      value={internalInput}
                      onChange={(e) => setInternalInput(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="mark-external" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      External (0-60)
                    </label>
                    <input
                      id="mark-external"
                      type="number"
                      min={0}
                      max={60}
                      value={externalInput}
                      onChange={(e) => setExternalInput(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={busyKey === 'marks-upload'}
                      className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700"
                    >
                      Commit Marks to Grading Engine
                    </button>
                  </div>
                </form>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6">
                <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Faculty Copilot Rubric Grader
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Agent 5 · Evaluates CS601 Raft assignment strictly against faculty rubric
                  </p>
                </div>
                {(() => {
                  const criteria = [
                    {
                      criterion: 'Consensus Safety Proof',
                      maxScore: 40,
                      awardedScore: rubricScores[0],
                      feedback: 'Leader election & log matching verified.',
                    },
                    {
                      criterion: 'RPC Fault Tolerance',
                      maxScore: 40,
                      awardedScore: rubricScores[1],
                      feedback: 'Handles split-brain timeouts.',
                    },
                    {
                      criterion: 'Deterministic Tests',
                      maxScore: 20,
                      awardedScore: rubricScores[2],
                      feedback: 'Covers edge partitions.',
                    },
                  ];
                  const evalPreview = evaluateRubricAssignment(criteria);
                  return (
                    <div className="mt-4 space-y-3">
                      {criteria.map((c, idx) => (
                        <div key={c.criterion} className="flex items-center justify-between gap-3">
                          <label className="text-xs text-slate-700 dark:text-slate-300" htmlFor={`rubric-${idx}`}>
                            {c.criterion} (max {c.maxScore})
                          </label>
                          <input
                            id={`rubric-${idx}`}
                            type="number"
                            min={0}
                            max={c.maxScore}
                            value={rubricScores[idx]}
                            placeholder="mayank"
                            onChange={(e) => {
                              const next = [...rubricScores];
                              next[idx] = Number(e.target.value);
                              setRubricScores(next);
                            }}
                            className="w-20 rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 px-2.5 py-1.5 text-right font-mono text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      ))}
                      <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-3">
                        <div className="font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums">
                          Total: {evalPreview.totalAwarded}/{evalPreview.totalMax} (
                          {evalPreview.percentage}% · {evalPreview.letterGrade})
                        </div>
                        <button
                          type="button"
                          disabled={busyKey === 'rubric'}
                          onClick={() =>
                            postAction(
                              'rubric',
                              '/api/rubric/grade',
                              {
                                criteria,
                                studentId: 'STU-2026-001',
                                courseCode: 'CS601',
                                actorRole: activeRole,
                                actorId: actorId ?? 'FAC-101',
                              },
                              () =>
                                `Rubric evaluation (${evalPreview.letterGrade}) saved and student notified.`
                            )
                          }
                          className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 whitespace-nowrap"
                        >
                          Publish Rubric Grade
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </section>
        </>
      )}

      {activeRole === 'admin' && (
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total Enrolled Students
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {data.students.length}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {data.students.filter((s) => s.accountStatus !== 'Suspended').length} Active ·{' '}
                {data.students.filter((s) => s.accountStatus === 'Suspended').length} Suspended
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Faculty Roster
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {data.faculty.length}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {data.courses.length} Active Courses
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Pending Fee Ledger
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                ₹{data.students.reduce((s, st) => s + st.feeBalance, 0).toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                PostgreSQL Live Ledger
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                IAM Audit Events
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {data.auditLogs.length}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {data.auditLogs.filter((l) => l.outcome === 'Denied').length} Denied Attempts
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Admin Account &amp; Self-Service Credential Control
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Active username:{' '}
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    @{actorId ?? 'admin'}
                  </span>{' '}
                  · Update Admin username or password anytime (stored hashed in PostgreSQL)
                </p>
              </div>
              <KeyRound
                className="h-5 w-5 text-sky-600 dark:text-sky-400"
                aria-hidden="true"
              />
            </div>

            <form
              onSubmit={handleUpdateAdminCredentials}
              className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div>
                <label
                  htmlFor="admin-new-username"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Admin Username
                </label>
                <input
                  id="admin-new-username"
                  type="text"
                  required
                  value={adminNewUsername}
                  onChange={(e) => setAdminNewUsername(e.target.value)}
                  placeholder="mayank"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-current-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Current Password (Required)
                </label>
                <input
                  id="admin-current-password"
                  type="password"
                  required
                  value={adminCurrentPassword}
                  onChange={(e) => setAdminCurrentPassword(e.target.value)}
                  placeholder="mayank"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-new-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  New Password (Optional, min 8 chars)
                </label>
                <input
                  id="admin-new-password"
                  type="password"
                  value={adminNewPassword}
                  onChange={(e) => setAdminNewPassword(e.target.value)}
                  placeholder="mayank"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-confirm-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Confirm New Password
                </label>
                <input
                  id="admin-confirm-password"
                  type="password"
                  value={adminConfirmPassword}
                  onChange={(e) => setAdminConfirmPassword(e.target.value)}
                  placeholder="mayank"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4 flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={busyKey === 'admin-creds'}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
                >
                  {busyKey === 'admin-creds' ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving Admin Credentials...</span>
                    </>
                  ) : (
                    <span>Update Admin Username &amp; Password</span>
                  )}
                </button>
              </div>
            </form>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Student Registry &amp; Full Admin Control Console
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Add, edit, suspend/activate, reconcile fees, or remove students permanently in PostgreSQL
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddStudentForm((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-700 whitespace-nowrap"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{showAddStudentForm ? 'Close Add Form' : 'Add Student'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSendToSwarm(
                      'Compile department-wise statistics, reconcile pending fees, and review recent audit trails.'
                    )
                  }
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-sky-700 hover:bg-slate-50 dark:border-slate-700 dark:text-sky-400 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Executive AI Report
                </button>
              </div>
            </div>

            {showAddStudentForm && (
              <form
                onSubmit={handleCreateStudent}
                className="mt-4 rounded-xl border border-sky-200 bg-sky-50/50 p-4 dark:border-sky-900/50 dark:bg-sky-950/20"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Enroll New Student in PostgreSQL
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label
                      htmlFor="add-st-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Full Name
                    </label>
                    <input
                      id="add-st-name"
                      type="text"
                      required
                      value={newStName}
                      onChange={(e) => setNewStName(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="add-st-roll"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Roll Number
                    </label>
                    <input
                      id="add-st-roll"
                      type="text"
                      required
                      value={newStRoll}
                      onChange={(e) => setNewStRoll(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="add-st-email"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Campus Email
                    </label>
                    <input
                      id="add-st-email"
                      type="email"
                      required
                      value={newStEmail}
                      onChange={(e) => setNewStEmail(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="add-st-dept"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Department
                    </label>
                    <select
                      id="add-st-dept"
                      value={newStDept}
                      onChange={(e) => setNewStDept(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="Computer Science">Computer Science</option>
                      <option value="Electronics & Comm">Electronics &amp; Comm</option>
                      <option value="Mechanical Engineering">Mechanical Engineering</option>
                      <option value="Applied Mathematics">Applied Mathematics</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="add-st-sem"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Semester (1-8)
                    </label>
                    <input
                      id="add-st-sem"
                      type="number"
                      min={1}
                      max={8}
                      required
                      value={newStSemester}
                      onChange={(e) => setNewStSemester(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="add-st-cgpa"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      CGPA (0-10)
                    </label>
                    <input
                      id="add-st-cgpa"
                      type="number"
                      step="0.01"
                      min={0}
                      max={10}
                      required
                      value={newStCgpa}
                      onChange={(e) => setNewStCgpa(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="add-st-fee"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Pending Fee (₹)
                    </label>
                    <input
                      id="add-st-fee"
                      type="number"
                      min={0}
                      required
                      value={newStFeeBalance}
                      onChange={(e) => setNewStFeeBalance(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="add-st-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Portal Password (min 6 chars)
                    </label>
                    <input
                      id="add-st-password"
                      type="password"
                      required
                      minLength={6}
                      value={newStPassword}
                      onChange={(e) => setNewStPassword(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddStudentForm(false)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyKey === 'admin-add-student'}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    {busyKey === 'admin-add-student' ? 'Saving...' : 'Save Student'}
                  </button>
                </div>
              </form>
            )}

            {editingStudent && (
              <form
                onSubmit={handleSaveStudentEdit}
                className="mt-4 rounded-xl border border-amber-200 bg-amber-50/40 p-4 dark:border-amber-900/50 dark:bg-amber-950/20"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Edit Student Record: {editingStudent.name} ({editingStudent.id})
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingStudent(null)}
                    className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Close
                  </button>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label
                      htmlFor="edit-st-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Name
                    </label>
                    <input
                      id="edit-st-name"
                      type="text"
                      required
                      value={editStName}
                      onChange={(e) => setEditStName(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-st-roll"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Roll Number
                    </label>
                    <input
                      id="edit-st-roll"
                      type="text"
                      required
                      value={editStRoll}
                      onChange={(e) => setEditStRoll(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-st-email"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Email
                    </label>
                    <input
                      id="edit-st-email"
                      type="email"
                      required
                      value={editStEmail}
                      onChange={(e) => setEditStEmail(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-st-dept"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Department
                    </label>
                    <input
                      id="edit-st-dept"
                      type="text"
                      required
                      value={editStDept}
                      onChange={(e) => setEditStDept(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-st-sem"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Semester
                    </label>
                    <input
                      id="edit-st-sem"
                      type="number"
                      min={1}
                      max={8}
                      required
                      value={editStSemester}
                      onChange={(e) => setEditStSemester(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-st-cgpa"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      CGPA
                    </label>
                    <input
                      id="edit-st-cgpa"
                      type="number"
                      step="0.01"
                      min={0}
                      max={10}
                      required
                      value={editStCgpa}
                      onChange={(e) => setEditStCgpa(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-st-backlogs"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Backlogs &amp; Fee (₹)
                    </label>
                    <div className="mt-1 grid grid-cols-2 gap-2">
                      <input
                        id="edit-st-backlogs"
                        aria-label="Backlogs"
                        type="number"
                        min={0}
                        value={editStBacklogs}
                        onChange={(e) => setEditStBacklogs(e.target.value)}
                        placeholder="mayank"
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      <input
                        aria-label="Fee Balance"
                        type="number"
                        min={0}
                        value={editStFeeBalance}
                        onChange={(e) => setEditStFeeBalance(e.target.value)}
                        placeholder="mayank"
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="edit-st-pass"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Reset Portal Password (Optional)
                    </label>
                    <input
                      id="edit-st-pass"
                      type="password"
                      value={editStPassword}
                      onChange={(e) => setEditStPassword(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingStudent(null)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyKey === `edit-${editingStudent.id}`}
                    className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            )}

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 px-3">Department</th>
                    <th className="py-2 px-3 text-right">CGPA</th>
                    <th className="py-2 px-3 text-right">Fee Balance</th>
                    <th className="py-2 px-3">Access</th>
                    <th className="py-2 pl-3 text-right">Admin Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.students.map((st) => {
                    const isSuspended = st.accountStatus === 'Suspended';
                    return (
                      <tr key={st.id} className="h-14">
                        <td className="py-2 pr-3">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {st.name}
                          </div>
                          <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                            {st.rollNumber ? `${st.rollNumber} · ` : ''}
                            {st.id}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-xs text-slate-700 dark:text-slate-300">
                          <div>{st.department}</div>
                          <div className="text-slate-500 dark:text-slate-400">
                            Sem {st.semester} · {st.backlogs} backlogs
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums">
                          {st.cgpa.toFixed(2)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-xs tabular-nums">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            ₹{st.feeBalance.toLocaleString()}
                          </div>
                          <div
                            className={
                              st.feeStatus === 'Paid'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : st.feeStatus === 'Pending'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-red-700 dark:text-red-400'
                            }
                          >
                            {st.feeStatus}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-xs font-medium">
                          {isSuspended ? (
                            <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
                              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                              Suspended
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              Active
                            </span>
                          )}
                        </td>
                        <td className="py-2 pl-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEditingStudent(st)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `status-${st.id}`}
                              onClick={() => handleToggleStudentStatus(st)}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                              {isSuspended ? 'Activate' : 'Suspend'}
                            </button>
                            {st.feeBalance > 0 && (
                              <button
                                type="button"
                                disabled={busyKey === `fee-${st.id}`}
                                onClick={() =>
                                  postAction(
                                    `fee-${st.id}`,
                                    '/api/fees/pay',
                                    {
                                      studentId: st.id,
                                      actorRole: activeRole,
                                      actorId: actorId ?? 'admin',
                                    },
                                    () => `Reconciled tuition ledger for ${st.name}.`
                                  )
                                }
                                className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 whitespace-nowrap"
                              >
                                Reconcile Fee
                              </button>
                            )}
                            {confirmDeleteId === st.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busyKey === `del-${st.id}`}
                                  onClick={() => handleDeleteStudent(st)}
                                  className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
                                >
                                  Confirm Remove
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(st.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                                Remove
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Faculty &amp; College Portal Accounts (Admin Control)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Add, edit, reset passwords, suspend/activate, or remove Faculty &amp; College Portal accounts in PostgreSQL
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="tablist"
                  aria-label="Filter portal accounts"
                  className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
                >
                  {(
                    [
                      { id: 'all', label: 'All Portals' },
                      { id: 'faculty', label: 'Faculty Portal' },
                      { id: 'college', label: 'College Portal' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={portalFilter === tab.id}
                      onClick={() => setPortalFilter(tab.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        portalFilter === tab.id
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddPortalForm((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-700 whitespace-nowrap"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {showAddPortalForm ? 'Close Portal Form' : 'Add Faculty / College Portal'}
                  </span>
                </button>
              </div>
            </div>

            {showAddPortalForm && (
              <form
                onSubmit={handleCreatePortalAccount}
                className="mt-4 rounded-xl border border-sky-200 bg-sky-50/50 p-4 dark:border-sky-900/50 dark:bg-sky-950/20"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Create Faculty or College Portal Account
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label
                      htmlFor="add-portal-role"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Portal Type
                    </label>
                    <select
                      id="add-portal-role"
                      value={newPortalRole}
                      onChange={(e) =>
                        setNewPortalRole(e.target.value as 'faculty' | 'college')
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="faculty">Faculty Portal</option>
                      <option value="college">College Portal</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="add-portal-actor-id"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Portal Login ID
                    </label>
                    <input
                      id="add-portal-actor-id"
                      type="text"
                      required
                      value={newPortalActorId}
                      onChange={(e) => setNewPortalActorId(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="add-portal-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Display Name
                    </label>
                    <input
                      id="add-portal-name"
                      type="text"
                      required
                      value={newPortalName}
                      onChange={(e) => setNewPortalName(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="add-portal-email"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Campus Email
                    </label>
                    <input
                      id="add-portal-email"
                      type="email"
                      required
                      value={newPortalEmail}
                      onChange={(e) => setNewPortalEmail(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="add-portal-dept"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Department / Office
                    </label>
                    <input
                      id="add-portal-dept"
                      type="text"
                      required
                      value={newPortalDept}
                      onChange={(e) => setNewPortalDept(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="add-portal-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Portal Password (min 6 chars)
                    </label>
                    <input
                      id="add-portal-password"
                      type="password"
                      required
                      minLength={6}
                      value={newPortalPassword}
                      onChange={(e) => setNewPortalPassword(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddPortalForm(false)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyKey === 'admin-add-portal'}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    {busyKey === 'admin-add-portal' ? 'Saving...' : 'Save Portal Account'}
                  </button>
                </div>
              </form>
            )}

            {editingPortal && (
              <form
                onSubmit={handleSavePortalEdit}
                className="mt-4 rounded-xl border border-amber-200 bg-amber-50/40 p-4 dark:border-amber-900/50 dark:bg-amber-950/20"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Edit {editingPortal.role === 'faculty' ? 'Faculty' : 'College'} Portal:{' '}
                    {editingPortal.displayName} ({editingPortal.actorId})
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingPortal(null)}
                    className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Close
                  </button>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label
                      htmlFor="edit-portal-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Display Name
                    </label>
                    <input
                      id="edit-portal-name"
                      type="text"
                      required
                      value={editPortalName}
                      onChange={(e) => setEditPortalName(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-portal-email"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Campus Email
                    </label>
                    <input
                      id="edit-portal-email"
                      type="email"
                      required
                      value={editPortalEmail}
                      onChange={(e) => setEditPortalEmail(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-portal-dept"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Department / Office
                    </label>
                    <input
                      id="edit-portal-dept"
                      type="text"
                      required
                      value={editPortalDept}
                      onChange={(e) => setEditPortalDept(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-portal-pass"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Reset Password (Optional)
                    </label>
                    <input
                      id="edit-portal-pass"
                      type="password"
                      value={editPortalPassword}
                      onChange={(e) => setEditPortalPassword(e.target.value)}
                      placeholder="mayank"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingPortal(null)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyKey === `edit-portal-${editingPortal.actorId}`}
                    className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            )}

            <div className="mt-4 overflow-x-auto">
              {portalAccountsLoading && portalAccounts.length === 0 ? (
                <div className="flex items-center gap-2 py-6 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Loading Faculty &amp; College portal accounts...</span>
                </div>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-2 pr-3">Account</th>
                      <th className="py-2 px-3">Portal Role</th>
                      <th className="py-2 px-3">Department</th>
                      <th className="py-2 px-3">Access</th>
                      <th className="py-2 pl-3 text-right">Admin Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {portalAccounts
                      .filter(
                        (acc) => portalFilter === 'all' || acc.role === portalFilter
                      )
                      .map((acc) => {
                        const isSuspended = acc.accountStatus === 'Suspended';
                        return (
                          <tr key={acc.actorId} className="h-14">
                            <td className="py-2 pr-3">
                              <div className="font-medium text-slate-900 dark:text-slate-100">
                                {acc.displayName}
                              </div>
                              <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                                {acc.actorId} · {acc.email}
                              </div>
                            </td>
                            <td className="py-2 px-3 text-xs font-medium">
                              {acc.role === 'faculty' ? (
                                <span className="inline-flex items-center gap-1.5 text-sky-700 dark:text-sky-400">
                                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                  Faculty Portal
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400">
                                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  College Portal
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-xs text-slate-700 dark:text-slate-300">
                              {acc.department}
                            </td>
                            <td className="py-2 px-3 text-xs font-medium">
                              {isSuspended ? (
                                <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
                                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                                  Suspended
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                  Active
                                </span>
                              )}
                            </td>
                            <td className="py-2 pl-3 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => startEditingPortalAccount(acc)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                                >
                                  <Pencil className="h-3 w-3" aria-hidden="true" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={busyKey === `status-portal-${acc.actorId}`}
                                  onClick={() => handleTogglePortalStatus(acc)}
                                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                                >
                                  {isSuspended ? 'Activate' : 'Suspend'}
                                </button>
                                {confirmDeletePortalId === acc.actorId ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={busyKey === `del-portal-${acc.actorId}`}
                                      onClick={() => handleDeletePortalAccount(acc)}
                                      className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
                                    >
                                      Confirm Remove
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeletePortalId(null)}
                                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeletePortalId(acc.actorId)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                                  >
                                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                                    Remove
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </>
      )}

      {activeRole === 'college' && (
        <>
          <section className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:flex-row lg:items-center">
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                College Portal Pages
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Campus Notices, Admissions, Timetable, and Library &amp; Placement Terminal.
              </p>
            </div>
            <div
              role="tablist"
              aria-label="College Portal sub-pages"
              className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 shrink-0 dark:bg-slate-800 lg:flex-nowrap"
            >
              {(
                [
                  { id: 'campus', label: 'Campus & Notices' },
                  { id: 'admissions', label: 'Admissions Queue' },
                  { id: 'timetable', label: 'Timetable & Rooms' },
                  { id: 'resources', label: 'Library & Placement Terminal' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={collegeSubPage === tab.id}
                  onClick={() => setCollegeSubPage(tab.id)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    collegeSubPage === tab.id
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </section>

          {collegeSubPage === 'campus' && (
            <>
              <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Departments
                  </div>
                  <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {data.departments.length}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {data.courses.length} Active Credit Courses
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Enrolled Students
                  </div>
                  <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {data.students.length}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {data.faculty.length} Faculty Advisors
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Published Notices
                  </div>
                  <div className="mt-2 font-mono text-2xl font-semibold text-sky-700 tabular-nums dark:text-sky-400">
                    {data.collegeNotices.length}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Live Notice Board &amp; Notification Bus
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Pending Admissions
                  </div>
                  <div className="mt-2 font-mono text-2xl font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                    {
                      data.admissions.filter((a) => a.status === 'Pending Review')
                        .length
                    }
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {data.admissions.length} Total Inquiries
                  </div>
                </div>
              </section>

              <section className="grid gap-6 lg:grid-cols-12">
                <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
                  <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Publish Campus Notice
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Broadcasts circular to College Portal &amp; Notification Gateway
                    </p>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      postAction(
                        'publish-notice',
                        '/api/college/notices',
                        {
                          title: noticeTitle,
                          category: noticeCategory,
                          audience: noticeAudience,
                          summary: noticeSummary,
                          actorRole: activeRole,
                          actorId: actorId ?? 'COL-201',
                        },
                        () => {
                          setNoticeTitle('');
                          setNoticeSummary('');
                          return `Published campus notice '${noticeTitle.trim()}'.`;
                        }
                      );
                    }}
                    className="mt-4 space-y-3"
                  >
                    <div>
                      <label
                        htmlFor="college-notice-title"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Notice Title
                      </label>
                      <input
                        id="college-notice-title"
                        type="text"
                        value={noticeTitle}
                        onChange={(e) => setNoticeTitle(e.target.value)}
                        placeholder="mayank"
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="college-notice-cat"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Category
                        </label>
                        <select
                          id="college-notice-cat"
                          value={noticeCategory}
                          onChange={(e) =>
                            setNoticeCategory(
                              e.target.value as
                                | 'Academic'
                                | 'Examination'
                                | 'Events'
                                | 'Admissions'
                            )
                          }
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          <option value="Academic">Academic</option>
                          <option value="Examination">Examination</option>
                          <option value="Events">Events</option>
                          <option value="Admissions">Admissions</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="college-notice-aud"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Target Audience
                        </label>
                        <input
                          id="college-notice-aud"
                          type="text"
                          value={noticeAudience}
                          onChange={(e) => setNoticeAudience(e.target.value)}
                          placeholder="mayank"
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="college-notice-summary"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Circular Details
                      </label>
                      <textarea
                        id="college-notice-summary"
                        rows={3}
                        value={noticeSummary}
                        onChange={(e) => setNoticeSummary(e.target.value)}
                        placeholder="mayank"
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busyKey === 'publish-notice'}
                      className="w-full rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                    >
                      {busyKey === 'publish-notice'
                        ? 'Publishing Notice...'
                        : 'Broadcast Campus Notice'}
                    </button>
                  </form>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Active Campus Circulars &amp; Department Leads
                    </h3>
                    <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {data.collegeNotices.length} Notices
                    </span>
                  </div>
                  <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                    {data.collegeNotices.map((ntc) => (
                      <div key={ntc.id} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>
                            {ntc.category} · {ntc.audience}
                          </span>
                          <span className="font-mono tabular-nums">{ntc.publishedAt}</span>
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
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
            </>
          )}

          {collegeSubPage === 'admissions' && (
            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Admissions Review &amp; Student Enrollment Queue
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Approving an applicant automatically provisions their SIS student record.
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {data.admissions.length} Applications · {data.students.length} Enrolled Students
                </span>
              </div>

              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {data.admissions.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {item.id}
                        </span>
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {item.applicantName}
                        </span>
                        <span
                          className={`text-xs font-semibold ${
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
                      <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {item.email} · {item.department} · Score:{' '}
                        <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                          {item.priorScorePercent.toFixed(1)}%
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={
                          item.status === 'Approved' ||
                          busyKey === `adm-app-${item.id}`
                        }
                        onClick={() =>
                          postAction(
                            `adm-app-${item.id}`,
                            '/api/college/admissions/review',
                            {
                              applicationId: item.id,
                              decision: 'Approved',
                              actorRole: activeRole,
                              actorId: actorId ?? 'COL-201',
                            },
                            () =>
                              `Approved & enrolled ${item.applicantName} into ${item.department}.`
                          )
                        }
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap dark:bg-sky-600 dark:hover:bg-sky-500"
                      >
                        Approve &amp; Enroll
                      </button>
                      <button
                        type="button"
                        disabled={
                          item.status === 'Waitlisted' ||
                          busyKey === `adm-wait-${item.id}`
                        }
                        onClick={() =>
                          postAction(
                            `adm-wait-${item.id}`,
                            '/api/college/admissions/review',
                            {
                              applicationId: item.id,
                              decision: 'Waitlisted',
                              actorRole: activeRole,
                              actorId: actorId ?? 'COL-201',
                            },
                            () => `Placed ${item.applicantName} on waitlist.`
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        Waitlist
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {collegeSubPage === 'timetable' && (
            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  College-Wide Timetable &amp; Room Broadcasts
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Agent 4 · Conflict-free classroom schedule &amp; Notice Board Sync
                </p>
              </div>
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {data.timetable.map((slot) => (
                  <div
                    key={slot.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <span className="font-mono">{slot.courseCode}</span> · {slot.day}{' '}
                        {slot.timeSlot}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Room {slot.roomId} ({slot.studentCount}/{slot.roomCapacity} seats) · Faculty{' '}
                        <span className="font-mono">{slot.facultyId}</span> ·{' '}
                        <span
                          className={
                            slot.status === 'Cancelled'
                              ? 'font-medium text-red-700 dark:text-red-400'
                              : 'font-medium text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {slot.status}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey === `col-tt-${slot.id}`}
                      onClick={() =>
                        postAction(
                          `col-tt-${slot.id}`,
                          '/api/timetable/cancel',
                          {
                            slotId: slot.id,
                            actorRole: activeRole,
                            actorId: actorId ?? 'COL-201',
                          },
                          () =>
                            slot.status === 'Cancelled'
                              ? `Restored ${slot.courseCode} slot.`
                              : `Broadcast cancellation notice for ${slot.courseCode}.`
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <CalendarX2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {slot.status === 'Cancelled' ? 'Restore Class' : 'Cancel & Broadcast'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {collegeSubPage === 'resources' && (
            <>
              <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Library &amp; Placement Terminal
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Integrated Agent 6 RFID Book Circulation &amp; Agent 7 Career Placement Eligibility Terminal
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {data.books.length} Books · {data.placementDrives.length} Placement Drives
                </span>
              </section>
              <section className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        Campus Digital Resource &amp; Book Circulation
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Agent 6 · RFID Catalog &amp; Digital Asset Manager
                      </p>
                    </div>
                    <select
                      aria-label="Select student for book issue"
                      value={issueStudentId}
                      onChange={(e) => setIssueStudentId(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {data.students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.id})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                    {data.books.map((book) => (
                      <div key={book.isbn} className="py-3.5 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {book.title}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {book.author} · <span className="font-mono">{book.rfidTag}</span> ·{' '}
                              <span className="font-mono tabular-nums">
                                {book.availableCopies}/{book.totalCopies} available
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={book.availableCopies <= 0 || busyKey === `iss-${book.isbn}`}
                            onClick={() =>
                              postAction(
                                `iss-${book.isbn}`,
                                '/api/library/issue',
                                {
                                  isbn: book.isbn,
                                  studentId: issueStudentId,
                                  actorRole: activeRole,
                                  actorId: actorId ?? 'COL-201',
                                },
                                () => `Issued '${book.title}' to ${issueStudentId}.`
                              )
                            }
                            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap dark:bg-sky-600 dark:hover:bg-sky-500"
                          >
                            Issue Resource
                          </button>
                        </div>
                        {book.digitalSummary && (
                          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                            Digital Summary: {book.digitalSummary}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Active Loans &amp; Overdue Fine Calculator
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Agent 6 · Exact timestamp diff × ₹15/day fine engine
                    </p>
                  </div>
                  <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                    {data.loans.map((loan) => {
                      const fine = calculateOverdueFine(loan, nowIso);
                      return (
                        <div
                          key={loan.id}
                          className="flex items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                        >
                          <div>
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                              {loan.bookTitle}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              <span className="font-mono">{loan.studentId}</span> · Due{' '}
                              <span className="font-mono">{loan.dueDate.slice(0, 10)}</span> · Fine:{' '}
                              <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                                ₹{(loan.status === 'Returned' ? loan.calculatedFine : fine.fineAmount).toFixed(2)}
                              </span>{' '}
                              ·{' '}
                              <span
                                className={
                                  loan.status === 'Overdue'
                                    ? 'font-medium text-red-700 dark:text-red-400'
                                    : loan.status === 'Returned'
                                      ? 'text-slate-500 dark:text-slate-400'
                                      : 'text-emerald-700 dark:text-emerald-400'
                                }
                              >
                                {loan.status}
                              </span>
                            </div>
                          </div>
                          {loan.status !== 'Returned' ? (
                            <button
                              type="button"
                              disabled={busyKey === `ret-${loan.id}`}
                              onClick={() =>
                                postAction(
                                  `ret-${loan.id}`,
                                  '/api/library/return',
                                  {
                                    loanId: loan.id,
                                    actorRole: activeRole,
                                    actorId: actorId ?? 'COL-201',
                                  },
                                  () =>
                                    `Returned '${loan.bookTitle}'. Calculated fine: ₹${fine.fineAmount.toFixed(2)}.`
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                              <BookCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              Process Return
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">Closed</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Campus Career Eligibility &amp; Skill Gap Analyzer
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Agent 7 · Evaluates CGPA, backlogs, and required competencies
                    </p>
                  </div>
                  <select
                    aria-label="Select student for career eligibility check"
                    value={placementStudentId}
                    onChange={(e) => setPlacementStudentId(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {data.students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.id}) · CGPA {s.cgpa.toFixed(2)}
                      </option>
                    ))}
                  </select>
                </div>
                {(() => {
                  const target =
                    data.students.find((s) => s.id === placementStudentId) ?? data.students[0];
                  return (
                    <div className="mt-4 grid gap-4 md:grid-cols-3">
                      {data.placementDrives.map((drive) => {
                        const res = analyzeSkillGapAndEligibility(target, drive);
                        return (
                          <div
                            key={drive.id}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-950"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {drive.company}
                                </div>
                                <div className="text-xs text-slate-600 dark:text-slate-400">
                                  {drive.roleTitle}
                                </div>
                              </div>
                              <span
                                className={`text-xs font-semibold ${
                                  res.eligible
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-red-700 dark:text-red-400'
                                }`}
                              >
                                {res.eligible ? 'Eligible' : 'Ineligible'}
                              </span>
                            </div>
                            <div className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                              <div>
                                Skill Match:{' '}
                                <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                                  {res.matchPercentage}%
                                </span>
                              </div>
                              <div>Matched: {res.matchedSkills.join(', ') || 'None'}</div>
                              <div>Missing: {res.missingSkills.join(', ') || 'None'}</div>
                              <div className="pt-1 text-slate-500 dark:text-slate-400">
                                {res.reasons[0]}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </section>
            </>
          )}
        </>
      )}

      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6">
        <div className="flex flex-col justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {geminiConfig.title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{geminiConfig.subtitle}</p>
          </div>
          {geminiModel && (
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Model: {geminiModel}
            </span>
          )}
        </div>

        <form onSubmit={runGeminiAssist} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <label htmlFor="gemini-assist-topic" className="sr-only">
            Topic or context for Gemini AI Assistant
          </label>
          <input
            id="gemini-assist-topic"
            type="text"
            value={geminiTopic}
            onChange={(e) => setGeminiTopic(e.target.value)}
            placeholder="mayank"
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-950"
          />
          <button
            type="submit"
            disabled={geminiLoading}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {geminiLoading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{geminiConfig.buttonLabel}</span>
              </>
            )}
          </button>
        </form>

        {geminiError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
          >
            {geminiError}
          </div>
        )}

        {geminiOutput && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 p-4 whitespace-pre-wrap text-xs leading-relaxed text-slate-800 dark:text-slate-200">
            {geminiOutput}
          </div>
        )}
      </section>
    </div>
  );
}
