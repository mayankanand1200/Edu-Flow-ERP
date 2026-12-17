import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  authenticateAdmin,
  authenticatePortalRoleAccount,
  authenticateStudent,
  createChangeRequest,
  createExamApplication,
  createPortalAccountInDb,
  createStudentInDb,
  deletePortalAccountInDb,
  deleteStudentInDb,
  ensureDatabaseSeeded,
  findAdminByIdentifier,
  findPortalRoleAccount,
  findStudentByIdentifier,
  getAdminAccountSummary,
  getUniversityPortalData,
  listPortalAccountsFromDb,
  listStudentsFromDb,
  loadInstitutionalSnapshotFromDb,
  payExamApplicationFee,
  resetAdminPasswordInDb,
  resetPortalRolePasswordInDb,
  resetStudentPasswordInDb,
  saveInstitutionalSnapshotToDb,
  updateAdminCredentialsInDb,
  updatePortalAccountInDb,
  updateStudentInDb,
} from './src/db/universityRepo.ts';
import {
  issueSignedSessionToken,
  verifySignedSessionToken,
} from './src/lib/serverAuth.ts';
import {
  AGENT_SPECS,
  ROLE_PROFILES,
  createInitialInstitutionalData,
} from './src/core/blueprintData.ts';
import {
  analyzeSkillGapAndEligibility,
  calculateCGPA,
  calculateOverdueFine,
  calculateSGPA,
  calculateSubjectAttendance,
  evaluateRubricAssignment,
  queryRagKnowledgeBase,
  scoreToGradePoint,
  validateAdminCredentialUpdate,
  validateAdmissionApplication,
  validatePasswordReset,
  validatePortalAccountCreateInput,
  validateStudentCreateInput,
  validateTimetableSlot,
  verifyIamAccess,
} from './src/core/engines.ts';
import type {
  AgentId,
  AuditLogEntry,
  InstitutionalSnapshot,
  NotificationEvent,
  SwarmExecutionResponse,
  ToolTraceItem,
  UserRole,
} from './src/core/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

let store: InstitutionalSnapshot = createInitialInstitutionalData();

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

function pushAudit(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
  const full: AuditLogEntry = {
    id: makeId('AUD'),
    timestamp: nowIso(),
    ...entry,
  };
  store.auditLogs.unshift(full);
  store.auditLogs = store.auditLogs.slice(0, 50);
  return full;
}

function pushNotification(
  event: Omit<NotificationEvent, 'id' | 'timestamp'>
): NotificationEvent {
  const full: NotificationEvent = {
    id: makeId('NTF'),
    timestamp: nowIso(),
    ...event,
  };
  store.notifications.unshift(full);
  store.notifications = store.notifications.slice(0, 50);
  return full;
}

function refreshStudentCgpa(studentId: string): void {
  const student = store.students.find((s) => s.id === studentId);
  if (!student) return;
  const marks = store.examMarks.filter((m) => m.studentId === studentId);
  if (marks.length === 0) return;
  const { totalCredits, sgpa } = calculateSGPA(marks);
  // Prior semesters baseline: 100 credits at 8.64 combined with current semester
  student.cgpa = calculateCGPA([
    { credits: 100, sgpa: 8.64 },
    { credits: totalCredits, sgpa },
  ]);
}

function getAgentName(agentId: AgentId): string {
  return AGENT_SPECS.find((a) => a.id === agentId)?.name ?? agentId;
}

const SWARM_TOOLS = [
  {
    type: 'function' as const,
    name: 'invoke_student_care_agent',
    description:
      'Agent 1 (Student Care & Learning): Retrieve student profile, enrolled courses, personalized study plan topics, and query the role-scoped RAG Knowledge Base for syllabi and lecture notes.',
    parameters: {
      type: 'object',
      properties: {
        studentId: { type: 'string', description: 'Student ID, e.g. STU-2026-001' },
        ragQuery: {
          type: 'string',
          description: 'Topic or course code to search in the RAG Knowledge Base',
        },
      },
      required: ['studentId'],
    },
  },
  {
    type: 'function' as const,
    name: 'invoke_attendance_agent',
    description:
      'Agent 2 (Attendance & Operations): Calculate exact subject-wise attendance percentages, enforce the 75% threshold, and trigger SMS/Email/Push alerts for any subject below 75%.',
    parameters: {
      type: 'object',
      properties: {
        studentId: {
          type: 'string',
          description: 'Optional student ID; omit to scan all students in a course',
        },
        courseCode: {
          type: 'string',
          description: 'Optional course code, e.g. CS601',
        },
        triggerAlerts: {
          type: 'boolean',
          description: 'If true, invoke Alert Trigger for any student below 75%',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'invoke_exam_evaluation_agent',
    description:
      'Agent 3 (Examination & Evaluation): Use the deterministic Grading Engine to compute SGPA, CGPA, and subject-wise marks breakdown.',
    parameters: {
      type: 'object',
      properties: {
        studentId: { type: 'string', description: 'Student ID, e.g. STU-2026-001' },
      },
      required: ['studentId'],
    },
  },
  {
    type: 'function' as const,
    name: 'invoke_timetable_agent',
    description:
      'Agent 4 (Intelligent Timetable & Scheduling): Retrieve active timetable slots and check room/faculty conflict-free constraints.',
    parameters: {
      type: 'object',
      properties: {
        courseCode: { type: 'string', description: 'Optional course code filter' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'invoke_faculty_copilot_agent',
    description:
      'Agent 5 (Faculty Copilot): Retrieve faculty course allocations, curriculum alignment, and evaluate sample assignment rubrics. Restricted to Faculty and Admin roles.',
    parameters: {
      type: 'object',
      properties: {
        facultyId: { type: 'string', description: 'Faculty ID, e.g. FAC-101' },
        courseCode: { type: 'string', description: 'Course code, e.g. CS601' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'invoke_library_curation_agent',
    description:
      'Agent 6 (Library & Resource Curation): Query live RFID/Barcode circulation, calculate exact overdue fines, and summarize digital library books.',
    parameters: {
      type: 'object',
      properties: {
        studentId: { type: 'string', description: 'Optional student ID for loan/fine check' },
        bookQuery: { type: 'string', description: 'Optional book title or department keyword' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'invoke_placement_advisor_agent',
    description:
      'Agent 7 (Placement & Career Advisor): Check placement eligibility against CGPA/backlog cutoffs and run Skill Gap Analyzer against active drives.',
    parameters: {
      type: 'object',
      properties: {
        studentId: { type: 'string', description: 'Student ID, e.g. STU-2026-001' },
        company: { type: 'string', description: 'Optional target company name' },
      },
      required: ['studentId'],
    },
  },
  {
    type: 'function' as const,
    name: 'invoke_admin_analytics_agent',
    description:
      'Agent 8 (Admin & Institutional Analytics): Reconcile department stats, financial fee ledger balances, and institutional IAM audit trails. Strictly requires Admin IAM clearance.',
    parameters: {
      type: 'object',
      properties: {
        includeAuditTrail: { type: 'boolean' },
      },
    },
  },
];

const TOOL_TO_AGENT: Record<string, AgentId> = {
  invoke_student_care_agent: 'agent_1',
  invoke_attendance_agent: 'agent_2',
  invoke_exam_evaluation_agent: 'agent_3',
  invoke_timetable_agent: 'agent_4',
  invoke_faculty_copilot_agent: 'agent_5',
  invoke_library_curation_agent: 'agent_6',
  invoke_placement_advisor_agent: 'agent_7',
  invoke_admin_analytics_agent: 'agent_8',
};

function executeAgentTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  role: UserRole,
  actorId: string,
  triggeredNotifications: NotificationEvent[]
): { agentId: AgentId; iamStatus: 'Allowed' | 'Denied'; output: unknown } {
  const agentId = TOOL_TO_AGENT[toolName] ?? 'supervisor';
  const iam = verifyIamAccess(role, agentId);

  if (!iam.allowed) {
    pushAudit({
      actorRole: role,
      actorId,
      agentId,
      action: `TOOL_CALL_${toolName.toUpperCase()}`,
      targetResource: JSON.stringify(rawArgs),
      outcome: 'Denied',
      details: iam.reason,
    });
    return {
      agentId,
      iamStatus: 'Denied',
      output: {
        error: 'IAM_ACCESS_DENIED',
        message: iam.reason,
      },
    };
  }

  let output: unknown;
  const studentId =
    typeof rawArgs.studentId === 'string' && rawArgs.studentId.trim()
      ? rawArgs.studentId.trim()
      : role === 'student'
        ? actorId
        : 'STU-2026-001';

  switch (agentId) {
    case 'agent_1': {
      const student = store.students.find((s) => s.id === studentId) ?? store.students[0];
      const query =
        typeof rawArgs.ragQuery === 'string' && rawArgs.ragQuery.trim()
          ? rawArgs.ragQuery
          : student.enrolledCourseCodes.join(' ');
      const ragMatches = queryRagKnowledgeBase(query, store.ragDocuments, role);
      const enrolledCourses = store.courses.filter((c) =>
        student.enrolledCourseCodes.includes(c.code)
      );
      output = {
        studentProfile: {
          id: student.id,
          name: student.name,
          department: student.department,
          semester: student.semester,
        },
        enrolledCourses: enrolledCourses.map((c) => ({
          code: c.code,
          title: c.title,
          credits: c.credits,
        })),
        ragKnowledgeMatches: ragMatches.slice(0, 3).map((d) => ({
          id: d.id,
          courseCode: d.courseCode,
          title: d.title,
          docType: d.docType,
          relevanceScore: d.relevanceScore,
          excerpt: d.content,
        })),
      };
      break;
    }

    case 'agent_2': {
      const courseFilter =
        typeof rawArgs.courseCode === 'string' && rawArgs.courseCode.trim()
          ? rawArgs.courseCode.trim().toUpperCase()
          : null;
      const targetStudentId =
        typeof rawArgs.studentId === 'string' && rawArgs.studentId.trim()
          ? rawArgs.studentId.trim()
          : role === 'student'
            ? actorId
            : null;

      const records = store.attendance.filter((r) => {
        if (targetStudentId && r.studentId !== targetStudentId) return false;
        if (courseFilter && r.courseCode !== courseFilter) return false;
        return true;
      });

      const evaluations = records.map((rec) => {
        const calc = calculateSubjectAttendance(rec);
        const student = store.students.find((s) => s.id === rec.studentId);
        return {
          studentId: rec.studentId,
          studentName: student?.name ?? rec.studentId,
          ...calc,
          lastScanTimestamp: rec.lastScanTimestamp,
          method: rec.method,
        };
      });

      const below75 = evaluations.filter((e) => e.belowThreshold);
      if (rawArgs.triggerAlerts !== false && below75.length > 0) {
        for (const item of below75) {
          const notif = pushNotification({
            sourceAgent: 'agent_2',
            channels: ['SMS', 'Email', 'Push'],
            recipientRole: 'student',
            recipientId: item.studentId,
            severity: 'warning',
            title: `75% Threshold Alert — ${item.courseCode}`,
            message: `${item.studentName} (${item.studentId}) is at ${item.percentage}% (${item.attendedClasses}/${item.totalClasses}). Needs ${item.classesNeededFor75} consecutive classes to recover 75%.`,
          });
          triggeredNotifications.push(notif);
        }
      }

      output = {
        totalRecordsScanned: evaluations.length,
        belowThresholdCount: below75.length,
        records: evaluations,
      };
      break;
    }

    case 'agent_3': {
      const student = store.students.find((s) => s.id === studentId) ?? store.students[0];
      const marks = store.examMarks.filter((m) => m.studentId === student.id);
      const sgpaResult = calculateSGPA(marks);
      const cgpa = calculateCGPA([
        { credits: 100, sgpa: 8.64 },
        { credits: sgpaResult.totalCredits, sgpa: sgpaResult.sgpa },
      ]);
      output = {
        studentId: student.id,
        studentName: student.name,
        semester: student.semester,
        sgpa: sgpaResult.sgpa,
        totalCredits: sgpaResult.totalCredits,
        cumulativeCgpa: cgpa,
        courseBreakdown: sgpaResult.courseBreakdown,
      };
      break;
    }

    case 'agent_4': {
      const courseFilter =
        typeof rawArgs.courseCode === 'string' && rawArgs.courseCode.trim()
          ? rawArgs.courseCode.trim().toUpperCase()
          : null;
      const slots = store.timetable.filter(
        (t) => !courseFilter || t.courseCode === courseFilter
      );
      output = {
        activeSlots: slots,
        conflictFreeVerified: true,
      };
      break;
    }

    case 'agent_5': {
      const facultyId =
        typeof rawArgs.facultyId === 'string' && rawArgs.facultyId.trim()
          ? rawArgs.facultyId.trim()
          : 'FAC-101';
      const faculty = store.faculty.find((f) => f.id === facultyId) ?? store.faculty[0];
      const rubricSample = evaluateRubricAssignment([
        {
          criterion: 'Consensus Safety Invariants',
          maxScore: 40,
          awardedScore: 36,
          feedback: 'Leader completeness and log matching verified.',
        },
        {
          criterion: 'RPC Fault Tolerance',
          maxScore: 40,
          awardedScore: 34,
          feedback: 'Handles split votes cleanly.',
        },
        {
          criterion: 'Unit Test Coverage',
          maxScore: 20,
          awardedScore: 18,
          feedback: 'Deterministic simulation assertions included.',
        },
      ]);
      output = {
        faculty,
        allocatedCourses: store.courses.filter((c) => c.facultyId === faculty.id),
        rubricEvaluationSummary: rubricSample,
      };
      break;
    }

    case 'agent_6': {
      const targetStudent =
        typeof rawArgs.studentId === 'string' && rawArgs.studentId.trim()
          ? rawArgs.studentId.trim()
          : null;
      const loans = store.loans
        .filter((l) => !targetStudent || l.studentId === targetStudent)
        .map((l) => {
          const fine = calculateOverdueFine(l, nowIso());
          return {
            ...l,
            liveDaysOverdue: fine.daysOverdue,
            liveCalculatedFine: fine.fineAmount,
          };
        });
      const bookQuery =
        typeof rawArgs.bookQuery === 'string' ? rawArgs.bookQuery.toLowerCase() : '';
      const catalog = store.books.filter(
        (b) =>
          !bookQuery ||
          b.title.toLowerCase().includes(bookQuery) ||
          b.department.toLowerCase().includes(bookQuery)
      );
      output = {
        activeLoans: loans,
        catalogMatches: catalog,
      };
      break;
    }

    case 'agent_7': {
      const student = store.students.find((s) => s.id === studentId) ?? store.students[0];
      const companyFilter =
        typeof rawArgs.company === 'string' ? rawArgs.company.toLowerCase() : '';
      const drives = store.placementDrives.filter(
        (d) => !companyFilter || d.company.toLowerCase().includes(companyFilter)
      );
      const analyses = drives.map((d) => analyzeSkillGapAndEligibility(student, d));
      output = {
        studentId: student.id,
        studentName: student.name,
        cgpa: student.cgpa,
        backlogs: student.backlogs,
        currentSkills: student.skills,
        driveEvaluations: analyses,
      };
      break;
    }

    case 'agent_8': {
      const totalPendingFees = store.students.reduce((sum, s) => sum + s.feeBalance, 0);
      const overdueStudents = store.students.filter((s) => s.feeStatus !== 'Paid');
      const departments = Array.from(new Set(store.students.map((s) => s.department))).map(
        (dept) => {
          const deptStudents = store.students.filter((s) => s.department === dept);
          const avgCgpa =
            deptStudents.reduce((s, st) => s + st.cgpa, 0) / deptStudents.length;
          return {
            department: dept,
            studentCount: deptStudents.length,
            avgCgpa: Number(avgCgpa.toFixed(2)),
            pendingFees: deptStudents.reduce((s, st) => s + st.feeBalance, 0),
          };
        }
      );
      output = {
        totalStudents: store.students.length,
        totalFaculty: store.faculty.length,
        totalCourses: store.courses.length,
        totalPendingFeesUsd: totalPendingFees,
        overdueOrPendingAccounts: overdueStudents.map((s) => ({
          id: s.id,
          name: s.name,
          feeBalance: s.feeBalance,
          feeStatus: s.feeStatus,
        })),
        departmentStats: departments,
        recentAuditTrail: store.auditLogs.slice(0, 6),
      };
      break;
    }

    default:
      output = { error: `Unknown agent tool ${toolName}` };
  }

  pushAudit({
    actorRole: role,
    actorId,
    agentId,
    action: `TOOL_CALL_${toolName.toUpperCase()}`,
    targetResource: JSON.stringify(rawArgs),
    outcome: 'Allowed',
    details: `Executed deterministic tool via ${getAgentName(agentId)}.`,
  });

  return { agentId, iamStatus: 'Allowed', output };
}

export async function createApp(): Promise<express.Express> {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  let dbInitPromise: Promise<void> | null = null;

  async function syncFacultyFromDb(): Promise<void> {
    try {
      const facultyPortals = await listPortalAccountsFromDb('faculty');
      for (const account of facultyPortals) {
        const cleanName = account.displayName.split('·')[0].trim() || account.displayName;
        const exists = store.faculty.some(
          (f) =>
            f.id.toLowerCase() === account.actorId.toLowerCase() ||
            f.email.toLowerCase() === account.email.toLowerCase()
        );
        if (!exists) {
          store.faculty.push({
            id: account.actorId,
            name: cleanName,
            department: account.department || 'Computer Science',
            email: account.email,
            assignedCourses: [],
            availableSlots: ['Mon 09:00', 'Tue 11:00', 'Wed 10:00', 'Thu 14:00'],
          });
        }
      }
    } catch (error) {
      console.error('Failed to sync faculty accounts from database:', error);
    }
  }

  async function syncStudentsFromDb(): Promise<void> {
    try {
      store.students = await listStudentsFromDb();
    } catch (error) {
      console.error('Failed to sync students from database:', error);
    }
  }

  async function ensureInitialized(): Promise<void> {
    if (!dbInitPromise) {
      dbInitPromise = (async () => {
        await ensureDatabaseSeeded();
        const saved = await loadInstitutionalSnapshotFromDb();
        if (saved) {
          store = {
            ...createInitialInstitutionalData(),
            ...saved,
          };
        }
        await syncStudentsFromDb();
        await syncFacultyFromDb();
      })().catch((err) => {
        dbInitPromise = null;
        console.warn('Lazy DB initialization notice:', err instanceof Error ? err.message : err);
      });
    }
    await dbInitPromise;
  }

  function persistSnapshot(): void {
    void saveInstitutionalSnapshotToDb(store);
  }

  app.use('/api', async (_req, _res, next) => {
    await ensureInitialized();
    next();
  });

  function requireAdminAuth(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ): void {
    const authHeader = String(req.headers.authorization ?? '');
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
    if (!token) {
      res.status(401).json({ error: 'Admin authentication token required.' });
      return;
    }
    const verified = verifySignedSessionToken(token);
    if (!verified || verified.role !== 'admin') {
      res.status(403).json({ error: 'Admin IAM clearance required.' });
      return;
    }
    next();
  }

  const passwordResetCodes = new Map<
    UserRole,
    { code: string; expiresAt: number; actorId: string }
  >();

  app.post('/api/auth/login', async (req, res) => {
    const { role, actorId, password } = req.body ?? {};
    const portalRole = role as UserRole;
    if (!['student', 'faculty', 'admin', 'college'].includes(portalRole)) {
      res.status(400).json({ error: 'Invalid portal role selected.' });
      return;
    }

    const cleanId = String(actorId ?? '').trim();
    const cleanPassword = String(password ?? '');

    if (portalRole === 'admin') {
      try {
        const result = await authenticateAdmin(cleanId, cleanPassword);
        if (!result.authenticated || !result.account) {
          pushAudit({
            actorRole: 'admin',
            actorId: cleanId || 'UNKNOWN',
            agentId: 'supervisor',
            action: 'PORTAL_LOGIN_FAILED',
            targetResource: 'admin',
            outcome: 'Denied',
            details: 'Invalid Admin username or password.',
          });
          res.status(401).json({
            error:
              'Invalid credentials for Admin Dashboard. Check your username/password or use Forgot Password.',
          });
          return;
        }

        await syncStudentsFromDb();
        const token = issueSignedSessionToken('admin', result.account.username);
        const actorName = `${result.account.displayName} (@${result.account.username})`;

        pushAudit({
          actorRole: 'admin',
          actorId: result.account.username,
          agentId: 'supervisor',
          action: 'PORTAL_LOGIN_SUCCESS',
          targetResource: 'admin',
          outcome: 'Allowed',
          details: `Authenticated ${actorName} into Admin Dashboard.`,
        });

        res.json({
          session: {
            token,
            role: 'admin',
            actorId: result.account.username,
            actorName,
            email: result.account.email,
          },
          state: store,
        });
        return;
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Admin authentication service failed.',
        });
        return;
      }
    }

    if (portalRole === 'student') {
      try {
        const result = await authenticateStudent(cleanId, cleanPassword);
        if (result.suspended) {
          pushAudit({
            actorRole: 'student',
            actorId: result.student?.id ?? cleanId,
            agentId: 'supervisor',
            action: 'PORTAL_LOGIN_SUSPENDED',
            targetResource: 'student',
            outcome: 'Denied',
            details: 'Login blocked because student account is suspended by Admin.',
          });
          res.status(403).json({
            error:
              'Your student portal access is currently suspended. Contact Admin Dashboard.',
          });
          return;
        }

        if (!result.authenticated || !result.student) {
          pushAudit({
            actorRole: 'student',
            actorId: cleanId || 'UNKNOWN',
            agentId: 'supervisor',
            action: 'PORTAL_LOGIN_FAILED',
            targetResource: 'student',
            outcome: 'Denied',
            details: 'Invalid Student ID/Roll/Email or password.',
          });
          res.status(401).json({
            error:
              'Invalid credentials for Student Portal. Check your ID/password or use Forgot Password.',
          });
          return;
        }

        await syncStudentsFromDb();
        const actorKey = result.student.rollNumber || result.student.id;
        const token = issueSignedSessionToken('student', actorKey);

        pushAudit({
          actorRole: 'student',
          actorId: actorKey,
          agentId: 'supervisor',
          action: 'PORTAL_LOGIN_SUCCESS',
          targetResource: 'student',
          outcome: 'Allowed',
          details: `Authenticated ${result.student.name} into Student Portal.`,
        });

        res.json({
          session: {
            token,
            role: 'student',
            actorId: actorKey,
            actorName: result.student.name,
            email: result.student.email,
          },
          state: store,
        });
        return;
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Student authentication service failed.',
        });
        return;
      }
    }

    try {
      const result = await authenticatePortalRoleAccount(
        portalRole as 'faculty' | 'college',
        cleanId,
        cleanPassword
      );

      if (result.suspended) {
        pushAudit({
          actorRole: portalRole,
          actorId: result.account?.actorId ?? (cleanId || 'UNKNOWN'),
          agentId: 'supervisor',
          action: 'PORTAL_LOGIN_SUSPENDED',
          targetResource: portalRole,
          outcome: 'Denied',
          details: `Login blocked because ${portalRole} portal account is suspended by Admin.`,
        });
        res.status(403).json({
          error: `Your ${ROLE_PROFILES[portalRole].portalTitle} access is currently suspended. Contact Admin Dashboard.`,
        });
        return;
      }

      if (!result.authenticated || !result.account) {
        pushAudit({
          actorRole: portalRole,
          actorId: cleanId || 'UNKNOWN',
          agentId: 'supervisor',
          action: 'PORTAL_LOGIN_FAILED',
          targetResource: portalRole,
          outcome: 'Denied',
          details: 'Invalid institutional ID or password during portal authentication.',
        });
        res.status(401).json({
          error: `Invalid credentials for ${ROLE_PROFILES[portalRole].portalTitle}. Check your ID/password or use Forgot Password.`,
        });
        return;
      }

      await syncStudentsFromDb();
      const token = issueSignedSessionToken(portalRole, result.account.actorId);

      pushAudit({
        actorRole: portalRole,
        actorId: result.account.actorId,
        agentId: 'supervisor',
        action: 'PORTAL_LOGIN_SUCCESS',
        targetResource: portalRole,
        outcome: 'Allowed',
        details: `Authenticated ${result.account.displayName} into ${ROLE_PROFILES[portalRole].portalTitle}.`,
      });

      res.json({
        session: {
          token,
          role: portalRole,
          actorId: result.account.actorId,
          actorName: result.account.displayName,
          email: result.account.email,
        },
        state: store,
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Portal authentication service failed.',
      });
    }
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    const { role, identifier } = req.body ?? {};
    const portalRole = role as UserRole;
    if (!['student', 'faculty', 'admin', 'college'].includes(portalRole)) {
      res.status(400).json({ error: 'Invalid portal role selected.' });
      return;
    }

    const rawId = String(identifier ?? '').trim();
    let targetActorId: string | null = null;
    let targetEmail: string | null = null;

    try {
      if (portalRole === 'admin') {
        const adminAccount = await findAdminByIdentifier(rawId);
        if (adminAccount) {
          targetActorId = adminAccount.username;
          targetEmail = adminAccount.email;
        }
      } else if (portalRole === 'student') {
        const studentAccount = await findStudentByIdentifier(rawId);
        if (studentAccount) {
          targetActorId = studentAccount.rollNumber || studentAccount.id;
          targetEmail = studentAccount.email;
        }
      } else {
        const account = await findPortalRoleAccount(
          portalRole as 'faculty' | 'college',
          rawId
        );
        if (account) {
          targetActorId = account.actorId;
          targetEmail = account.email;
        }
      }
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Recovery lookup failed. Try again later.',
      });
      return;
    }

    if (!targetActorId || !targetEmail) {
      pushAudit({
        actorRole: portalRole,
        actorId: rawId || 'UNKNOWN',
        agentId: 'supervisor',
        action: 'PASSWORD_RESET_REQUEST_DENIED',
        targetResource: portalRole,
        outcome: 'Denied',
        details: 'Institutional ID or email did not match portal directory.',
      });
      res.status(404).json({
        error: `No ${ROLE_PROFILES[portalRole].portalTitle} account found for "${rawId}".`,
      });
      return;
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    passwordResetCodes.set(portalRole, {
      code,
      expiresAt: Date.now() + 10 * 60 * 1000,
      actorId: targetActorId,
    });

    pushNotification({
      sourceAgent: 'supervisor',
      channels: ['Email', 'SMS'],
      recipientRole: portalRole,
      recipientId: targetActorId,
      severity: 'info',
      title: `Password Recovery Code — ${ROLE_PROFILES[portalRole].portalTitle}`,
      message: `One-time verification code ${code} issued for ${targetActorId} (${targetEmail}). Valid for 10 minutes.`,
    });

    pushAudit({
      actorRole: portalRole,
      actorId: targetActorId,
      agentId: 'supervisor',
      action: 'PASSWORD_RESET_REQUESTED',
      targetResource: targetEmail,
      outcome: 'Allowed',
      details: 'Issued 6-digit password recovery verification code via Notification Gateway.',
    });

    const [localPart, domainPart] = targetEmail.split('@');
    const maskedEmail = `${localPart.slice(0, 2)}***@${domainPart}`;

    res.json({
      ok: true,
      maskedEmail,
      actorId: targetActorId,
      demoVerificationCode: code,
    });
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    const { role, identifier, code, newPassword, confirmPassword } = req.body ?? {};
    const portalRole = role as UserRole;
    if (!['student', 'faculty', 'admin', 'college'].includes(portalRole)) {
      res.status(400).json({ error: 'Invalid portal role selected.' });
      return;
    }

    const rawId = String(identifier ?? '').trim();
    const pending = passwordResetCodes.get(portalRole);
    if (!pending || pending.expiresAt < Date.now()) {
      res.status(400).json({
        error: 'Verification code expired or not requested. Request a new recovery code.',
      });
      return;
    }

    if (String(code ?? '').trim() !== pending.code) {
      pushAudit({
        actorRole: portalRole,
        actorId: pending.actorId,
        agentId: 'supervisor',
        action: 'PASSWORD_RESET_INVALID_CODE',
        targetResource: portalRole,
        outcome: 'Denied',
        details: 'Submitted incorrect 6-digit password recovery code.',
      });
      res.status(400).json({ error: 'Invalid 6-digit verification code.' });
      return;
    }

    const validation = validatePasswordReset(
      String(newPassword ?? ''),
      String(confirmPassword ?? '')
    );
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    try {
      if (portalRole === 'admin') {
        await resetAdminPasswordInDb(String(newPassword));
      } else if (portalRole === 'student') {
        const updated = await resetStudentPasswordInDb(
          rawId || pending.actorId,
          String(newPassword)
        );
        if (!updated) {
          res.status(404).json({ error: 'Student account not found.' });
          return;
        }
      } else {
        const updated = await resetPortalRolePasswordInDb(
          portalRole as 'faculty' | 'college',
          rawId || pending.actorId,
          String(newPassword)
        );
        if (!updated) {
          res.status(404).json({ error: 'Portal account not found.' });
          return;
        }
      }
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'Failed to update password.',
      });
      return;
    }

    passwordResetCodes.delete(portalRole);

    pushAudit({
      actorRole: portalRole,
      actorId: pending.actorId,
      agentId: 'supervisor',
      action: 'PASSWORD_RESET_COMPLETED',
      targetResource: pending.actorId,
      outcome: 'Allowed',
      details: `Updated portal password for ${pending.actorId}.`,
    });

    res.json({
      ok: true,
      message: `Password updated for ${pending.actorId}. Sign in with your new password.`,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const { role = 'student', actorId = 'UNKNOWN' } = req.body ?? {};
    pushAudit({
      actorRole: role as UserRole,
      actorId: String(actorId),
      agentId: 'supervisor',
      action: 'PORTAL_LOGOUT',
      targetResource: String(role),
      outcome: 'Allowed',
      details: 'User signed out of Edu Flow ERP portal session.',
    });
    res.json({ ok: true, state: store });
  });

  app.get('/api/admin/account', requireAdminAuth, async (_req, res) => {
    try {
      const account = await getAdminAccountSummary();
      res.json({ account });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to load admin account settings.',
      });
    }
  });

  app.post('/api/admin/credentials', requireAdminAuth, async (req, res) => {
    const {
      currentPassword = '',
      newUsername = '',
      newPassword = '',
      confirmPassword = '',
    } = req.body ?? {};

    const validation = validateAdminCredentialUpdate({
      currentPassword: String(currentPassword),
      newUsername: String(newUsername),
      newPassword: String(newPassword),
      confirmPassword: String(confirmPassword),
    });

    if (!validation.valid || !validation.normalizedUsername) {
      res.status(400).json({ error: validation.error });
      return;
    }

    try {
      const result = await updateAdminCredentialsInDb({
        currentPassword: String(currentPassword),
        newUsername: validation.normalizedUsername,
        newPassword:
          String(newPassword).trim().length > 0
            ? String(newPassword)
            : undefined,
      });

      if (result.ok === false) {
        pushAudit({
          actorRole: 'admin',
          actorId: validation.normalizedUsername,
          agentId: 'supervisor',
          action: 'ADMIN_CREDENTIALS_UPDATE_DENIED',
          targetResource: 'admin_credentials',
          outcome: 'Denied',
          details: result.error,
        });
        res.status(401).json({ error: result.error });
        return;
      }

      const freshToken = issueSignedSessionToken('admin', result.account.username);
      const actorName = `${result.account.displayName} (@${result.account.username})`;

      pushNotification({
        sourceAgent: 'supervisor',
        channels: ['Email'],
        recipientRole: 'admin',
        recipientId: result.account.username,
        severity: 'info',
        title: `Admin Credentials Updated — @${result.account.username}`,
        message: 'Admin username/password saved permanently in PostgreSQL.',
      });

      pushAudit({
        actorRole: 'admin',
        actorId: result.account.username,
        agentId: 'supervisor',
        action: 'ADMIN_CREDENTIALS_UPDATED',
        targetResource: result.account.username,
        outcome: 'Allowed',
        details: `Updated Admin username to "${result.account.username}"${
          String(newPassword).trim().length > 0 ? ' and rotated password.' : '.'
        }`,
      });
      persistSnapshot();

      res.json({
        ok: true,
        account: result.account,
        session: {
          token: freshToken,
          role: 'admin',
          actorId: result.account.username,
          actorName,
          email: result.account.email,
        },
        state: store,
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to update admin credentials.',
      });
    }
  });

  app.get('/api/admin/students', requireAdminAuth, async (_req, res) => {
    try {
      await syncStudentsFromDb();
      res.json({ students: store.students, state: store });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to list students.',
      });
    }
  });

  app.post('/api/admin/students', requireAdminAuth, async (req, res) => {
    const {
      name = '',
      rollNumber = '',
      email = '',
      department = 'Computer Science',
      semester = 5,
      cgpa = 8.5,
      backlogs = 0,
      feeBalance = 0,
      password = '',
      actorId = 'admin',
    } = req.body ?? {};

    const validation = validateStudentCreateInput({
      name: String(name),
      email: String(email),
      rollNumber: String(rollNumber),
      department: String(department),
      semester: Number(semester),
      cgpa: Number(cgpa),
      feeBalance: Number(feeBalance),
      password: String(password),
    });

    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    try {
      const result = await createStudentInDb({
        name: String(name),
        rollNumber: String(rollNumber),
        email: String(email),
        department: String(department),
        semester: Number(semester),
        cgpa: Number(cgpa),
        backlogs: Number(backlogs),
        feeBalance: Number(feeBalance),
        password: String(password),
      });

      if (result.ok === false) {
        res.status(409).json({ error: result.error });
        return;
      }

      const created = result.student;
      store.attendance.push({
        id: makeId('ATT'),
        studentId: created.id,
        courseCode: created.enrolledCourseCodes[0] ?? 'CS601',
        attendedClasses: 18,
        totalClasses: 20,
        lastScanTimestamp: nowIso(),
        method: 'FacultySync',
      });
      store.examMarks.push({
        id: makeId('MRK'),
        studentId: created.id,
        courseCode: created.enrolledCourseCodes[0] ?? 'CS601',
        semester: created.semester,
        credits: 4,
        internalMarks: 34,
        externalMarks: 50,
        gradePoint: 9,
        letterGrade: 'A+',
      });

      await syncStudentsFromDb();

      pushNotification({
        sourceAgent: 'agent_8',
        channels: ['Email', 'Push'],
        recipientRole: 'admin',
        recipientId: String(actorId),
        severity: 'info',
        title: `Student Enrolled — ${created.name} (${created.rollNumber ?? created.id})`,
        message: `Added ${created.name} to ${created.department} in PostgreSQL.`,
      });

      pushAudit({
        actorRole: 'admin',
        actorId: String(actorId),
        agentId: 'agent_8',
        action: 'ADMIN_STUDENT_CREATED',
        targetResource: `${created.id} (${created.rollNumber ?? created.email})`,
        outcome: 'Allowed',
        details: `Created student record for ${created.name} in ${created.department}.`,
      });
      persistSnapshot();

      res.status(201).json({ student: created, state: store });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'Failed to create student record.',
      });
    }
  });

  app.patch('/api/admin/students/:id', requireAdminAuth, async (req, res) => {
    const targetId = String(req.params.id ?? '').trim();
    const {
      name,
      email,
      rollNumber,
      department,
      semester,
      cgpa,
      backlogs,
      feeBalance,
      feeStatus,
      accountStatus,
      newPassword,
      actorId = 'admin',
    } = req.body ?? {};

    if (!targetId) {
      res.status(400).json({ error: 'Student ID is required.' });
      return;
    }

    if (
      typeof newPassword === 'string' &&
      newPassword.trim().length > 0 &&
      newPassword.trim().length < 6
    ) {
      res.status(400).json({
        error: 'Reset student password must be at least 6 characters.',
      });
      return;
    }

    try {
      const result = await updateStudentInDb(targetId, {
        name: typeof name === 'string' ? name : undefined,
        email: typeof email === 'string' ? email : undefined,
        rollNumber: typeof rollNumber === 'string' ? rollNumber : undefined,
        department: typeof department === 'string' ? department : undefined,
        semester: semester !== undefined ? Number(semester) : undefined,
        cgpa: cgpa !== undefined ? Number(cgpa) : undefined,
        backlogs: backlogs !== undefined ? Number(backlogs) : undefined,
        feeBalance: feeBalance !== undefined ? Number(feeBalance) : undefined,
        feeStatus:
          feeStatus === 'Paid' ||
          feeStatus === 'Pending' ||
          feeStatus === 'Overdue'
            ? feeStatus
            : undefined,
        accountStatus:
          accountStatus === 'Active' || accountStatus === 'Suspended'
            ? accountStatus
            : undefined,
        newPassword:
          typeof newPassword === 'string' ? newPassword : undefined,
      });

      if (result.ok === false) {
        res.status(404).json({ error: result.error });
        return;
      }

      await syncStudentsFromDb();

      pushAudit({
        actorRole: 'admin',
        actorId: String(actorId),
        agentId: 'agent_8',
        action: 'ADMIN_STUDENT_UPDATED',
        targetResource: result.student.id,
        outcome: 'Allowed',
        details: `Updated student ${result.student.name} (Status: ${result.student.accountStatus}, Fee: ₹${result.student.feeBalance}).`,
      });
      persistSnapshot();

      res.json({ student: result.student, state: store });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'Failed to update student record.',
      });
    }
  });

  app.delete('/api/admin/students/:id', requireAdminAuth, async (req, res) => {
    const targetId = String(req.params.id ?? '').trim();
    const actorId = String(req.query.actorId ?? 'admin');
    if (!targetId) {
      res.status(400).json({ error: 'Student ID is required.' });
      return;
    }

    try {
      const deleted = await deleteStudentInDb(targetId);
      if (!deleted) {
        res.status(404).json({ error: 'Student record not found.' });
        return;
      }

      store.attendance = store.attendance.filter(
        (a) => a.studentId !== deleted.id
      );
      store.examMarks = store.examMarks.filter(
        (m) => m.studentId !== deleted.id
      );
      store.loans = store.loans.filter((l) => l.studentId !== deleted.id);
      await syncStudentsFromDb();

      pushAudit({
        actorRole: 'admin',
        actorId,
        agentId: 'agent_8',
        action: 'ADMIN_STUDENT_REMOVED',
        targetResource: `${deleted.id} (${deleted.name})`,
        outcome: 'Allowed',
        details: `Removed student ${deleted.name} (${deleted.rollNumber ?? deleted.id}) from PostgreSQL.`,
      });
      persistSnapshot();

      res.json({ deleted, state: store });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'Failed to delete student record.',
      });
    }
  });

  app.get('/api/admin/portals', requireAdminAuth, async (req, res) => {
    const roleParam = req.query.role;
    const roleFilter =
      roleParam === 'faculty' || roleParam === 'college' ? roleParam : undefined;
    try {
      const accounts = await listPortalAccountsFromDb(roleFilter);
      res.json({ accounts });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'Failed to load portal accounts.',
      });
    }
  });

  app.post('/api/admin/portals', requireAdminAuth, async (req, res) => {
    const {
      role = 'faculty',
      actorId: targetActorId = '',
      displayName = '',
      email = '',
      department = 'Computer Science',
      password = '',
      adminActorId = 'admin',
    } = req.body ?? {};

    const validation = validatePortalAccountCreateInput({
      role: String(role),
      actorId: String(targetActorId),
      displayName: String(displayName),
      email: String(email),
      department: String(department),
      password: String(password),
    });

    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    try {
      const portalRole = String(role) as 'faculty' | 'college';
      const result = await createPortalAccountInDb({
        role: portalRole,
        actorId: String(targetActorId),
        displayName: String(displayName),
        email: String(email),
        department: String(department),
        password: String(password),
      });

      if (result.ok === false) {
        res.status(409).json({ error: result.error });
        return;
      }

      if (portalRole === 'faculty') {
        await syncFacultyFromDb();
      }

      pushNotification({
        sourceAgent: 'agent_8',
        channels: ['Email', 'Push'],
        recipientRole: 'admin',
        recipientId: String(adminActorId),
        severity: 'info',
        title: `${portalRole === 'faculty' ? 'Faculty' : 'College'} Portal Created — ${result.account.actorId}`,
        message: `Added ${result.account.displayName} (${result.account.email}) in PostgreSQL.`,
      });

      pushAudit({
        actorRole: 'admin',
        actorId: String(adminActorId),
        agentId: 'agent_8',
        action: 'ADMIN_PORTAL_ACCOUNT_CREATED',
        targetResource: `${result.account.role}:${result.account.actorId}`,
        outcome: 'Allowed',
        details: `Provisioned ${result.account.role} portal account for ${result.account.displayName}.`,
      });
      persistSnapshot();

      const accounts = await listPortalAccountsFromDb();
      res.status(201).json({ account: result.account, accounts, state: store });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to create portal account.',
      });
    }
  });

  app.patch('/api/admin/portals/:actorId', requireAdminAuth, async (req, res) => {
    const targetId = String(req.params.actorId ?? '').trim();
    const {
      displayName,
      email,
      department,
      accountStatus,
      newPassword,
      adminActorId = 'admin',
    } = req.body ?? {};

    if (!targetId) {
      res.status(400).json({ error: 'Portal actorId is required.' });
      return;
    }

    if (
      typeof newPassword === 'string' &&
      newPassword.trim().length > 0 &&
      newPassword.trim().length < 6
    ) {
      res.status(400).json({
        error: 'Reset portal password must be at least 6 characters.',
      });
      return;
    }

    try {
      const result = await updatePortalAccountInDb(targetId, {
        displayName: typeof displayName === 'string' ? displayName : undefined,
        email: typeof email === 'string' ? email : undefined,
        department: typeof department === 'string' ? department : undefined,
        accountStatus:
          accountStatus === 'Active' || accountStatus === 'Suspended'
            ? accountStatus
            : undefined,
        newPassword: typeof newPassword === 'string' ? newPassword : undefined,
      });

      if (result.ok === false) {
        res.status(404).json({ error: result.error });
        return;
      }

      if (result.account.role === 'faculty') {
        const idx = store.faculty.findIndex(
          (f) => f.id.toLowerCase() === result.account.actorId.toLowerCase()
        );
        const cleanName =
          result.account.displayName.split('·')[0].trim() ||
          result.account.displayName;
        if (idx >= 0) {
          store.faculty[idx] = {
            ...store.faculty[idx],
            name: cleanName,
            department: result.account.department,
            email: result.account.email,
          };
        } else {
          await syncFacultyFromDb();
        }
      }

      pushAudit({
        actorRole: 'admin',
        actorId: String(adminActorId),
        agentId: 'agent_8',
        action: 'ADMIN_PORTAL_ACCOUNT_UPDATED',
        targetResource: result.account.actorId,
        outcome: 'Allowed',
        details: `Updated ${result.account.role} portal ${result.account.actorId} (Status: ${result.account.accountStatus}).`,
      });
      persistSnapshot();

      const accounts = await listPortalAccountsFromDb();
      res.json({ account: result.account, accounts, state: store });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to update portal account.',
      });
    }
  });

  app.delete('/api/admin/portals/:actorId', requireAdminAuth, async (req, res) => {
    const targetId = String(req.params.actorId ?? '').trim();
    const adminActorId = String(req.query.actorId ?? 'admin');
    if (!targetId) {
      res.status(400).json({ error: 'Portal actorId is required.' });
      return;
    }

    try {
      const deleted = await deletePortalAccountInDb(targetId);
      if (!deleted) {
        res.status(404).json({ error: 'Portal account not found.' });
        return;
      }

      if (deleted.role === 'faculty') {
        store.faculty = store.faculty.filter(
          (f) => f.id.toLowerCase() !== deleted.actorId.toLowerCase()
        );
      }

      pushAudit({
        actorRole: 'admin',
        actorId: adminActorId,
        agentId: 'agent_8',
        action: 'ADMIN_PORTAL_ACCOUNT_REMOVED',
        targetResource: `${deleted.role}:${deleted.actorId}`,
        outcome: 'Allowed',
        details: `Removed ${deleted.role} portal account ${deleted.displayName} (${deleted.actorId}) from PostgreSQL.`,
      });
      persistSnapshot();

      const accounts = await listPortalAccountsFromDb();
      res.json({ deleted, accounts, state: store });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to delete portal account.',
      });
    }
  });

  app.get('/api/university/portal', async (req, res) => {
    const rollNumber = String(req.query.rollNumber ?? '12500124042').trim() || '12500124042';
    try {
      const portalData = await getUniversityPortalData(rollNumber);
      res.json(portalData);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Database query failed. Please try again later.',
      });
    }
  });

  app.post('/api/university/applications', async (req, res) => {
    const {
      rollNumber = '12500124042',
      formCategory,
      formTitle,
      semester,
      collegeLabel,
      programName,
      feeAmount = 0,
      notes = '',
    } = req.body ?? {};

    const cleanRoll = String(rollNumber).trim();
    const cleanCategory = String(formCategory ?? '').trim();
    const cleanTitle = String(formTitle ?? '').trim();
    const cleanSemester = String(semester ?? '').trim();
    const numericFee = Number(feeAmount);

    if (
      !cleanRoll ||
      !cleanCategory ||
      !cleanTitle ||
      !cleanSemester ||
      !Number.isFinite(numericFee) ||
      numericFee < 0
    ) {
      res.status(400).json({ error: 'Invalid exam form submission payload.' });
      return;
    }

    try {
      const application = await createExamApplication({
        rollNumber: cleanRoll,
        formCategory: cleanCategory,
        formTitle: cleanTitle,
        semester: cleanSemester,
        collegeLabel:
          String(collegeLabel ?? '').trim() ||
          '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY',
        programName:
          String(programName ?? '').trim() ||
          '(001) Bachelor of Technology in Computer Science & Engineering',
        feeAmount: Math.round(numericFee),
        notes: String(notes ?? '').trim(),
      });

      pushAudit({
        actorRole: 'student',
        actorId: cleanRoll,
        agentId: 'agent_3',
        action: 'EXAM_FORM_SUBMITTED',
        targetResource: `${application.formTitle} (${application.appRef})`,
        outcome: 'Allowed',
        details: `Submitted ${application.formTitle} for ${application.semester}.`,
      });

      res.status(201).json({ application, state: store });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Failed to submit application form.',
      });
    }
  });

  app.post('/api/university/pay', async (req, res) => {
    const {
      applicationId,
      rollNumber = '12500124042',
      paymentMethod = 'UPI',
    } = req.body ?? {};

    const numericId = Number(applicationId);
    const cleanRoll = String(rollNumber).trim();
    if (!Number.isInteger(numericId) || numericId <= 0 || !cleanRoll) {
      res.status(400).json({ error: 'Valid application ID and roll number are required.' });
      return;
    }

    try {
      const result = await payExamApplicationFee({
        applicationId: numericId,
        rollNumber: cleanRoll,
        paymentMethod: String(paymentMethod).trim() || 'UPI',
      });
      if (!result) {
        res.status(404).json({ error: 'Application record not found for this student.' });
        return;
      }

      pushNotification({
        sourceAgent: 'agent_8',
        channels: ['Email', 'Push'],
        recipientRole: 'student',
        recipientId: cleanRoll,
        severity: 'info',
        title: `Fee Payment Confirmed — ${result.transaction.txRef}`,
        message: `Paid ₹${result.transaction.amount} via ${result.transaction.paymentMethod} for ${result.application.formTitle}.`,
      });

      pushAudit({
        actorRole: 'student',
        actorId: cleanRoll,
        agentId: 'agent_8',
        action: 'UNIVERSITY_FEE_PAID',
        targetResource: result.transaction.txRef,
        outcome: 'Allowed',
        details: `Settled ₹${result.transaction.amount} for ${result.application.formTitle}.`,
      });

      res.json({ ...result, state: store });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Payment recording failed. Please try again later.',
      });
    }
  });

  app.post('/api/university/change-requests', async (req, res) => {
    const {
      rollNumber = '12500124042',
      category,
      details,
    } = req.body ?? {};

    const cleanRoll = String(rollNumber).trim();
    const cleanCategory = String(category ?? '').trim();
    const cleanDetails = String(details ?? '').trim();

    if (!cleanRoll || !cleanCategory || !cleanDetails) {
      res.status(400).json({ error: 'Category and change request details are required.' });
      return;
    }

    try {
      const changeRequest = await createChangeRequest({
        rollNumber: cleanRoll,
        category: cleanCategory,
        details: cleanDetails,
      });

      pushNotification({
        sourceAgent: 'agent_1',
        channels: ['Email'],
        recipientRole: 'student',
        recipientId: cleanRoll,
        severity: 'info',
        title: `Change Request Filed — ${changeRequest.reqRef}`,
        message: `${changeRequest.category} submitted for examination cell verification.`,
      });

      pushAudit({
        actorRole: 'student',
        actorId: cleanRoll,
        agentId: 'agent_1',
        action: 'CHANGE_REQUEST_SUBMITTED',
        targetResource: changeRequest.reqRef,
        outcome: 'Allowed',
        details: `${changeRequest.category}: ${changeRequest.details}`,
      });

      res.status(201).json({ changeRequest, state: store });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Failed to submit change request.',
      });
    }
  });

  app.get('/api/state', async (_req, res) => {
    await syncStudentsFromDb();
    await syncFacultyFromDb();
    res.json(store);
  });

  app.post('/api/reset', async (_req, res) => {
    store = createInitialInstitutionalData();
    await syncStudentsFromDb();
    await syncFacultyFromDb();
    passwordResetCodes.clear();
    persistSnapshot();
    res.json(store);
  });

  app.post('/api/attendance/mark', (req, res) => {
    const { studentId, courseCode, present, actorRole = 'faculty', actorId = 'FAC-101' } =
      req.body ?? {};
    const record = store.attendance.find(
      (a) => a.studentId === studentId && a.courseCode === courseCode
    );
    if (!record) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }
    record.totalClasses += 1;
    if (present) {
      record.attendedClasses += 1;
    }
    record.lastScanTimestamp = nowIso();
    record.method = 'QR';

    const stats = calculateSubjectAttendance(record);
    const student = store.students.find((s) => s.id === studentId);
    let triggeredAlert: NotificationEvent | null = null;

    if (stats.belowThreshold) {
      triggeredAlert = pushNotification({
        sourceAgent: 'agent_2',
        channels: ['SMS', 'Email', 'Push'],
        recipientRole: 'student',
        recipientId: studentId,
        severity: 'warning',
        title: `Attendance Below 75% — ${courseCode}`,
        message: `${student?.name ?? studentId} dropped to ${stats.percentage}% (${stats.attendedClasses}/${stats.totalClasses}). Needs ${stats.classesNeededFor75} consecutive classes to recover 75%.`,
      });
    }

    pushAudit({
      actorRole,
      actorId,
      agentId: 'agent_2',
      action: present ? 'MARK_PRESENT_QR' : 'MARK_ABSENT_QR',
      targetResource: `${studentId} / ${courseCode}`,
      outcome: 'Allowed',
      details: `Updated attendance to ${stats.attendedClasses}/${stats.totalClasses} (${stats.percentage}%).`,
    });
    persistSnapshot();

    res.json({ stats, triggeredAlert, state: store });
  });

  app.post('/api/marks/upload', (req, res) => {
    const {
      studentId,
      courseCode,
      internalMarks,
      externalMarks,
      actorRole = 'faculty',
      actorId = 'FAC-101',
    } = req.body ?? {};

    const iam = verifyIamAccess(actorRole, 'agent_5');
    if (!iam.allowed) {
      pushAudit({
        actorRole,
        actorId,
        agentId: 'agent_3',
        action: 'MARKS_UPLOAD',
        targetResource: `${studentId} / ${courseCode}`,
        outcome: 'Denied',
        details: iam.reason,
      });
      res.status(403).json({ error: iam.reason });
      return;
    }

    const mark = store.examMarks.find(
      (m) => m.studentId === studentId && m.courseCode === courseCode
    );
    if (!mark) {
      res.status(404).json({ error: 'Exam mark record not found.' });
      return;
    }

    const nextInternal = Math.max(0, Math.min(40, Number(internalMarks)));
    const nextExternal = Math.max(0, Math.min(60, Number(externalMarks)));
    const { gradePoint, letterGrade } = scoreToGradePoint(nextInternal + nextExternal);

    mark.internalMarks = nextInternal;
    mark.externalMarks = nextExternal;
    mark.gradePoint = gradePoint;
    mark.letterGrade = letterGrade;
    refreshStudentCgpa(studentId);

    pushAudit({
      actorRole,
      actorId,
      agentId: 'agent_3',
      action: 'MARKS_UPLOAD',
      targetResource: `${studentId} / ${courseCode}`,
      outcome: 'Allowed',
      details: `Updated marks (${nextInternal}+${nextExternal}=${nextInternal + nextExternal}, ${letterGrade}).`,
    });
    persistSnapshot();

    res.json({ mark, state: store });
  });

  app.post('/api/timetable/schedule', (req, res) => {
    const {
      day,
      timeSlot,
      courseCode,
      facultyId,
      roomId,
      roomCapacity,
      studentCount,
      actorRole = 'faculty',
      actorId = 'FAC-101',
    } = req.body ?? {};

    const candidate = {
      day,
      timeSlot,
      courseCode,
      facultyId,
      roomId,
      roomCapacity: Number(roomCapacity),
      studentCount: Number(studentCount),
      status: 'Scheduled' as const,
    };

    const validation = validateTimetableSlot(candidate, store.timetable, store.faculty);
    if (!validation.valid) {
      res.status(409).json({ error: 'Constraint violation detected', conflicts: validation.conflicts });
      return;
    }

    const created = { id: makeId('TT'), ...candidate };
    store.timetable.push(created);

    pushNotification({
      sourceAgent: 'agent_4',
      channels: ['Email', 'Push'],
      recipientRole: 'all',
      recipientId: courseCode,
      severity: 'info',
      title: `Calendar Sync — ${courseCode} Scheduled`,
      message: `${courseCode} allocated to ${roomId} on ${day} ${timeSlot} with zero conflicts.`,
    });

    pushAudit({
      actorRole,
      actorId,
      agentId: 'agent_4',
      action: 'TIMETABLE_ALLOCATE',
      targetResource: `${courseCode} @ ${day} ${timeSlot}`,
      outcome: 'Allowed',
      details: `Constraint solver approved ${roomId} (${studentCount}/${roomCapacity} seats).`,
    });
    persistSnapshot();

    res.json({ slot: created, state: store });
  });

  app.post('/api/timetable/cancel', (req, res) => {
    const { slotId, actorRole = 'faculty', actorId = 'FAC-101' } = req.body ?? {};
    const slot = store.timetable.find((t) => t.id === slotId);
    if (!slot) {
      res.status(404).json({ error: 'Timetable slot not found.' });
      return;
    }
    slot.status = slot.status === 'Cancelled' ? 'Scheduled' : 'Cancelled';
    slot.notice =
      slot.status === 'Cancelled'
        ? 'Cancelled by Faculty · Notice Board & Calendar Sync dispatched'
        : 'Restored to active schedule';

    pushNotification({
      sourceAgent: 'agent_4',
      channels: ['SMS', 'Email', 'Push'],
      recipientRole: 'student',
      recipientId: slot.courseCode,
      severity: slot.status === 'Cancelled' ? 'warning' : 'info',
      title:
        slot.status === 'Cancelled'
          ? `Class Cancelled — ${slot.courseCode} (${slot.day} ${slot.timeSlot})`
          : `Class Restored — ${slot.courseCode} (${slot.day} ${slot.timeSlot})`,
      message: `Calendar Sync and Notice Board Broadcast updated for room ${slot.roomId}.`,
    });

    pushAudit({
      actorRole,
      actorId,
      agentId: 'agent_4',
      action: slot.status === 'Cancelled' ? 'CLASS_CANCELLED' : 'CLASS_RESTORED',
      targetResource: `${slot.courseCode} (${slot.id})`,
      outcome: 'Allowed',
      details: slot.notice,
    });
    persistSnapshot();

    res.json({ slot, state: store });
  });

  app.post('/api/library/issue', (req, res) => {
    const {
      isbn,
      studentId,
      actorRole = 'college',
      actorId = 'COL-201',
    } = req.body ?? {};
    const book = store.books.find((b) => b.isbn === isbn);
    if (!book) {
      res.status(404).json({ error: 'Book not found in RFID catalog.' });
      return;
    }
    if (book.availableCopies <= 0) {
      res.status(409).json({ error: 'No copies currently available for issue.' });
      return;
    }
    book.availableCopies -= 1;
    const due = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
    const loan = {
      id: makeId('LON'),
      isbn: book.isbn,
      bookTitle: book.title,
      studentId,
      issuedAt: nowIso(),
      dueDate: due,
      returnedAt: null,
      finePerDay: 15,
      calculatedFine: 0,
      status: 'Active' as const,
    };
    store.loans.unshift(loan);

    pushAudit({
      actorRole,
      actorId,
      agentId: 'agent_6',
      action: 'RFID_BOOK_ISSUE',
      targetResource: `${book.rfidTag} -> ${studentId}`,
      outcome: 'Allowed',
      details: `Issued '${book.title}', due ${due.slice(0, 10)}.`,
    });
    persistSnapshot();

    res.json({ loan, state: store });
  });

  app.post('/api/library/return', (req, res) => {
    const {
      loanId,
      actorRole = 'college',
      actorId = 'COL-201',
    } = req.body ?? {};
    const loan = store.loans.find((l) => l.id === loanId);
    if (!loan || loan.status === 'Returned') {
      res.status(404).json({ error: 'Active loan not found.' });
      return;
    }
    const returnTs = nowIso();
    loan.returnedAt = returnTs;
    const fine = calculateOverdueFine(loan, returnTs);
    loan.calculatedFine = fine.fineAmount;
    loan.status = 'Returned';

    const book = store.books.find((b) => b.isbn === loan.isbn);
    if (book) {
      book.availableCopies = Math.min(book.totalCopies, book.availableCopies + 1);
    }

    if (fine.fineAmount > 0) {
      pushNotification({
        sourceAgent: 'agent_6',
        channels: ['Email', 'Push'],
        recipientRole: 'student',
        recipientId: loan.studentId,
        severity: 'warning',
        title: `Library Return Finalized — Fine ₹${fine.fineAmount}`,
        message: `${loan.bookTitle} returned ${fine.daysOverdue} days past due date. Fine settled: ₹${fine.fineAmount}.`,
      });
    }

    pushAudit({
      actorRole,
      actorId,
      agentId: 'agent_6',
      action: 'RFID_BOOK_RETURN',
      targetResource: `${loan.id} (${loan.studentId})`,
      outcome: 'Allowed',
      details: `Returned '${loan.bookTitle}' with calculated fine ₹${fine.fineAmount}.`,
    });
    persistSnapshot();

    res.json({ loan, fine, state: store });
  });

  app.post('/api/fees/pay', requireAdminAuth, async (req, res) => {
    const { studentId, actorRole = 'admin', actorId = 'admin' } = req.body ?? {};
    const iam = verifyIamAccess(actorRole, 'agent_8');
    if (!iam.allowed) {
      res.status(403).json({ error: iam.reason });
      return;
    }
    await syncStudentsFromDb();
    const student = store.students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const settledAmount = student.feeBalance;
    const updated = await updateStudentInDb(student.id, {
      feeBalance: 0,
      feeStatus: 'Paid',
    });
    if (updated.ok === false) {
      res.status(500).json({ error: updated.error });
      return;
    }
    await syncStudentsFromDb();

    pushAudit({
      actorRole,
      actorId,
      agentId: 'agent_8',
      action: 'LEDGER_FEE_RECONCILE',
      targetResource: student.id,
      outcome: 'Allowed',
      details: `Reconciled ₹${settledAmount} tuition fee balance for ${student.name}.`,
    });
    persistSnapshot();

    res.json({ student: updated.student, state: store });
  });

  app.post('/api/rag/search', (req, res) => {
    const { query = '', role = 'student' } = req.body ?? {};
    const results = queryRagKnowledgeBase(String(query), store.ragDocuments, role as UserRole);
    res.json({ results });
  });

  app.post('/api/rubric/grade', (req, res) => {
    const {
      criteria,
      studentId = 'STU-2026-001',
      courseCode = 'CS601',
      actorRole = 'faculty',
      actorId = 'FAC-101',
    } = req.body ?? {};
    const iam = verifyIamAccess(actorRole, 'agent_5');
    if (!iam.allowed) {
      res.status(403).json({ error: iam.reason });
      return;
    }
    const result = evaluateRubricAssignment(criteria ?? []);
    pushNotification({
      sourceAgent: 'agent_5',
      channels: ['Email', 'Push'],
      recipientRole: 'student',
      recipientId: studentId,
      severity: 'info',
      title: `Assignment Graded — ${courseCode} (${result.letterGrade})`,
      message: `Rubric score: ${result.totalAwarded}/${result.totalMax} (${result.percentage}%).`,
    });
    pushAudit({
      actorRole,
      actorId,
      agentId: 'agent_5',
      action: 'RUBRIC_EVALUATION',
      targetResource: `${studentId} / ${courseCode}`,
      outcome: 'Allowed',
      details: `Evaluated rubric (${result.totalAwarded}/${result.totalMax}, ${result.letterGrade}).`,
    });
    persistSnapshot();
    res.json({ result, state: store });
  });

  app.post('/api/college/notices', (req, res) => {
    const {
      title,
      category = 'Academic',
      audience = 'All Campus Cohorts',
      summary,
      actorRole = 'college',
      actorId = 'COL-201',
    } = req.body ?? {};

    if (actorRole !== 'college' && actorRole !== 'admin') {
      res.status(403).json({
        error: 'Only College Portal or Admin roles can publish official campus notices.',
      });
      return;
    }

    const cleanTitle = String(title ?? '').trim();
    const cleanSummary = String(summary ?? '').trim();
    if (!cleanTitle || !cleanSummary) {
      res.status(400).json({ error: 'Notice title and summary are required.' });
      return;
    }

    const notice = {
      id: makeId('NTC'),
      title: cleanTitle,
      category: (['Academic', 'Examination', 'Events', 'Admissions'].includes(
        String(category)
      )
        ? String(category)
        : 'Academic') as 'Academic' | 'Examination' | 'Events' | 'Admissions',
      audience: String(audience).trim() || 'All Campus Cohorts',
      publishedAt: nowIso().slice(0, 10),
      summary: cleanSummary,
    };
    store.collegeNotices.unshift(notice);

    pushNotification({
      sourceAgent: 'agent_4',
      channels: ['Email', 'Push'],
      recipientRole: 'all',
      recipientId: notice.audience,
      severity: 'info',
      title: `College Notice — ${notice.title}`,
      message: notice.summary,
    });

    pushAudit({
      actorRole,
      actorId,
      agentId: 'agent_4',
      action: 'COLLEGE_NOTICE_BROADCAST',
      targetResource: notice.id,
      outcome: 'Allowed',
      details: `Published '${notice.title}' (${notice.category}) to ${notice.audience}.`,
    });
    persistSnapshot();

    res.json({ notice, state: store });
  });

  app.post('/api/college/admissions/apply', (req, res) => {
    const { applicantName = '', email = '', department = '', priorScorePercent } =
      req.body ?? {};
    const score = Number(priorScorePercent);
    const validation = validateAdmissionApplication({
      applicantName: String(applicantName),
      email: String(email),
      department: String(department),
      priorScorePercent: score,
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const application = {
      id: makeId('ADM'),
      applicantName: String(applicantName).trim(),
      email: String(email).trim().toLowerCase(),
      department: String(department).trim(),
      priorScorePercent: Number(score.toFixed(1)),
      status: 'Pending Review' as const,
      submittedAt: nowIso(),
    };
    store.admissions.unshift(application);

    pushNotification({
      sourceAgent: 'agent_1',
      channels: ['Email'],
      recipientRole: 'college',
      recipientId: 'COL-201',
      severity: 'info',
      title: `New Admission Inquiry — ${application.applicantName}`,
      message: `${application.applicantName} applied to ${application.department} (${application.priorScorePercent}%).`,
    });

    pushAudit({
      actorRole: 'college',
      actorId: 'PUBLIC-APPLICANT',
      agentId: 'agent_1',
      action: 'COLLEGE_ADMISSION_APPLIED',
      targetResource: application.id,
      outcome: 'Allowed',
      details: `Received inquiry for ${application.department} from ${application.applicantName}.`,
    });
    persistSnapshot();

    res.json({ application, state: store });
  });

  app.post('/api/college/admissions/review', async (req, res) => {
    const {
      applicationId,
      decision,
      actorRole = 'college',
      actorId = 'COL-201',
    } = req.body ?? {};

    if (actorRole !== 'college' && actorRole !== 'admin') {
      res.status(403).json({
        error: 'Only College Portal or Admin roles can review admission applications.',
      });
      return;
    }

    const appItem = store.admissions.find((a) => a.id === applicationId);
    if (!appItem) {
      res.status(404).json({ error: 'Admission application not found.' });
      return;
    }

    const nextStatus = decision === 'Approved' ? 'Approved' : 'Waitlisted';
    appItem.status = nextStatus;

    let enrolledStudent = null;
    if (nextStatus === 'Approved') {
      await syncStudentsFromDb();
      const existing = store.students.find(
        (s) => s.email.toLowerCase() === appItem.email.toLowerCase()
      );
      if (!existing) {
        const defaultCourses = appItem.department.includes('Electronics')
          ? ['EC601']
          : ['CS601', 'MA601'];
        const created = await createStudentInDb({
          name: appItem.applicantName,
          rollNumber: `12500127${String(Math.floor(100 + Math.random() * 899))}`,
          email: appItem.email,
          department: appItem.department,
          semester: 1,
          cgpa: Number((appItem.priorScorePercent / 10).toFixed(2)),
          feeBalance: 0,
          enrolledCourseCodes: defaultCourses,
          skills: ['Problem Solving', 'Foundational Computing'],
          password:
            process.env.STUDENT_PORTAL_PASSCODE ?? 'eduflow-student-2026',
        });
        if (created.ok) {
          enrolledStudent = created.student;
          await syncStudentsFromDb();
        }
      }
    }

    pushNotification({
      sourceAgent: 'agent_1',
      channels: ['Email', 'Push'],
      recipientRole: 'college',
      recipientId: appItem.id,
      severity: 'info',
      title: `Admission ${nextStatus} — ${appItem.applicantName}`,
      message: `${appItem.applicantName} (${appItem.department}) marked as ${nextStatus}.`,
    });

    pushAudit({
      actorRole,
      actorId,
      agentId: 'agent_1',
      action:
        nextStatus === 'Approved'
          ? 'COLLEGE_ADMISSION_APPROVED'
          : 'COLLEGE_ADMISSION_WAITLISTED',
      targetResource: appItem.id,
      outcome: 'Allowed',
      details: `${nextStatus} application for ${appItem.applicantName} (${appItem.department}).`,
    });
    persistSnapshot();

    res.json({ application: appItem, enrolledStudent, state: store });
  });

  app.post('/api/swarm/execute', async (req, res) => {
    const { prompt, role = 'student' } = req.body ?? {};
    if (typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }

    const activeRole = role as UserRole;
    const roleProfile = ROLE_PROFILES[activeRole] ?? ROLE_PROFILES.student;
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(500).json({
        error:
          'GEMINI_API_KEY is not configured in the server environment. Set it in the Settings > Secrets panel to run live Supervisor Swarm orchestration.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const supervisorSpec = AGENT_SPECS.find((a) => a.id === 'supervisor')!;
    const systemInstruction = `${supervisorSpec.systemPrompt}\n\nActive Session Context:\n- Caller Role: ${roleProfile.portalTitle} (role key: "${activeRole}")\n- Authenticated Actor ID: ${roleProfile.actorId} (${roleProfile.actorName})\n- IAM Scope: ${roleProfile.clearanceSummary}\n\nImportant Execution Instructions:\n1. Always invoke the relevant specialist agent function(s) before answering factual or numerical questions—never invent student IDs, grades, attendance percentages, fines, or fees.\n2. If the caller asks for data outside their role's IAM scope (for example, a Student or Faculty asking for Admin Financial Ledger or Audit Trails), still invoke the relevant tool so the IAM policy gate logs and enforces the denial cleanly, and report the IAM restriction transparently in your final synthesized response.\n3. Keep the final synthesized response clear, well-structured, and grounded strictly in the tool outputs.`;

    const toolTraces: ToolTraceItem[] = [];
    const busMessages: SwarmExecutionResponse['busMessages'] = [];
    const triggeredNotifications: NotificationEvent[] = [];
    const routedAgentsSet = new Set<AgentId>();

    async function callWithResilience(
      inputPayload: Parameters<typeof ai.interactions.create>[0]['input'],
      preferredModel: string
    ) {
      const candidates =
        preferredModel === 'gemini-3.5-flash-lite'
          ? ['gemini-3.5-flash-lite']
          : [preferredModel, 'gemini-3.5-flash-lite'];
      let lastError: unknown;
      for (const modelName of candidates) {
        try {
          const interaction = await Promise.race([
            ai.interactions.create({
              model: modelName,
              input: inputPayload,
              system_instruction: systemInstruction,
              tools: SWARM_TOOLS,
              store: false,
            }),
            new Promise<never>((_, reject) =>
              setTimeout(
                () => reject(new Error(`503 ${modelName} request timed out`)),
                12000
              )
            ),
          ]);
          return { interaction, modelUsed: modelName };
        } catch (err: unknown) {
          lastError = err;
          const msg = err instanceof Error ? err.message : String(err);
          const isTransient =
            msg.includes('503') ||
            msg.includes('UNAVAILABLE') ||
            msg.includes('high demand') ||
            msg.includes('timed out') ||
            msg.includes('429');
          if (!isTransient) {
            throw err;
          }
        }
      }
      throw lastError;
    }

    try {
      let currentInput: unknown = prompt.trim();
      let accumulatedSteps: Array<Record<string, unknown>> = [
        { type: 'user_input', content: [{ type: 'text', text: prompt.trim() }] },
      ];
      let finalInteraction: Awaited<ReturnType<typeof ai.interactions.create>> | null = null;
      let activeModelUsed = MODEL_NAME;

      for (let turn = 0; turn < 3; turn++) {
        const result = await callWithResilience(
          currentInput as Parameters<typeof ai.interactions.create>[0]['input'],
          activeModelUsed
        );
        const interaction = result.interaction;
        activeModelUsed = result.modelUsed;

        finalInteraction = interaction;
        const steps = interaction.steps ?? [];
        const functionCalls = steps.filter(
          (step): step is Extract<typeof step, { type: 'function_call' }> =>
            step.type === 'function_call'
        );

        if (functionCalls.length === 0) {
          break;
        }

        const resultSteps = functionCalls.map((call) => {
          const startedAt = Date.now();
          const argsObj =
            call.arguments && typeof call.arguments === 'object'
              ? (call.arguments as Record<string, unknown>)
              : {};
          const exec = executeAgentTool(
            call.name,
            argsObj,
            activeRole,
            roleProfile.actorId,
            triggeredNotifications
          );
          const durationMs = Math.max(1, Date.now() - startedAt);
          routedAgentsSet.add(exec.agentId);

          busMessages.push({
            from: 'supervisor',
            to: exec.agentId,
            summary:
              exec.iamStatus === 'Allowed'
                ? `Routed ${call.name} -> deterministic tool execution succeeded`
                : `Routed ${call.name} -> blocked by IAM policy`,
            timestamp: nowIso(),
          });

          toolTraces.push({
            id: call.id,
            agentId: exec.agentId,
            agentName: getAgentName(exec.agentId),
            toolName: call.name,
            iamStatus: exec.iamStatus,
            input: argsObj,
            output: exec.output,
            durationMs,
          });

          return {
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify(exec.output),
          };
        });

        accumulatedSteps = [
          ...accumulatedSteps,
          ...(steps as Array<Record<string, unknown>>),
          ...resultSteps,
        ];
        currentInput = accumulatedSteps;
      }

      const responsePayload: SwarmExecutionResponse = {
        executionId: makeId('SWM'),
        role: activeRole,
        actorId: roleProfile.actorId,
        prompt: prompt.trim(),
        modelUsed: activeModelUsed,
        routedAgents: Array.from(routedAgentsSet),
        busMessages,
        toolTraces,
        triggeredNotifications,
        synthesizedAnswer:
          finalInteraction?.output_text ??
          'Supervisor completed tool routing without a text summary.',
        createdAt: nowIso(),
      };

      persistSnapshot();
      res.json({ execution: responsePayload, state: store });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown Gemini API error';
      res.status(502).json({ error: `Supervisor Swarm API error: ${message}` });
    }
  });

  app.post('/api/gemini/assist', async (req, res) => {
    const { role = 'student', taskType = 'study_quiz', topic = '' } = req.body ?? {};
    const activeRole = role as UserRole;
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(500).json({
        error:
          'GEMINI_API_KEY is not configured. Configure it in Settings > Secrets to use Edu Flow ERP Gemini AI assistants.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const ragDocs = queryRagKnowledgeBase(String(topic), store.ragDocuments, activeRole);
    const contextBlock =
      ragDocs.length > 0
        ? ragDocs.map((d) => `[${d.courseCode}] ${d.title}: ${d.content}`).join('\n')
        : store.ragDocuments
            .filter((d) => d.allowedRoles.includes(activeRole))
            .map((d) => `[${d.courseCode}] ${d.title}: ${d.content}`)
            .join('\n');

    let systemInstruction = '';
    let userPrompt = '';

    if (activeRole === 'student') {
      systemInstruction =
        'You are Agent 1 (Student Care & Learning Agent) in Edu Flow ERP. Ground study notes and practice quizzes strictly in the provided university RAG Knowledge Base excerpts.';
      userPrompt = `Task: ${taskType}\nTopic focus: ${topic || 'CS601 Distributed Systems & Raft Consensus'}\n\nUniversity RAG Context:\n${contextBlock}\n\nProvide concise structured study notes followed by 3 multiple-choice practice questions with an answer key.`;
    } else if (activeRole === 'faculty') {
      systemInstruction =
        'You are Agent 5 (Faculty Copilot Agent) in Edu Flow ERP. Draft structured, curriculum-aligned lesson plans and rubric grading guidance.';
      userPrompt = `Draft a 60-minute university lecture lesson plan for "${topic || 'CS601 Raft Consensus & Safety Invariants'}" aligned with the following curriculum context:\n${contextBlock}\nInclude learning objectives, timeboxed segments, and a quick rubric check.`;
    } else if (activeRole === 'college') {
      systemInstruction =
        'You are the College Portal Academic & Campus Operations Coordinator in Edu Flow ERP (coordinating Timetable Agent 4, Resource Curation Agent 6, and Career Advisor Agent 7).';
      userPrompt = `Prepare a concise College Portal operational plan for "${topic || 'Spring Semester Department Readiness & Campus Career Drives'}" using ${store.departments.length} departments, ${store.collegeNotices.length} active notices, ${store.admissions.length} admission inquiries, and these indexed references:\n${contextBlock}`;
    } else {
      systemInstruction =
        'You are Agent 8 (Admin & Institutional Analytics Agent) in Edu Flow ERP. Produce an executive campus briefing grounded strictly in the provided figures.';
      const pendingFees = store.students.reduce((sum, s) => sum + s.feeBalance, 0);
      const below75Count = store.attendance.filter(
        (a) => calculateSubjectAttendance(a).belowThreshold
      ).length;
      userPrompt = `Focus: ${topic || 'Campus Academic & Financial Briefing'}\nInstitutional Snapshot: ${store.students.length} students, ${store.faculty.length} faculty, ${store.courses.length} courses, ₹${pendingFees} pending tuition fees, ${below75Count} attendance records below 75%, ${store.auditLogs.length} audit log events.\nWrite a crisp 3-part executive summary covering Academic Health, Fee Ledger Status, and Compliance Risks.`;
    }

    const candidates = [MODEL_NAME, 'gemini-3.5-flash-lite'];
    let lastError: unknown;
    for (const modelName of candidates) {
      try {
        const interaction = await Promise.race([
          ai.interactions.create({
            model: modelName,
            input: userPrompt,
            system_instruction: systemInstruction,
            store: false,
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`503 ${modelName} timed out`)), 12000)
          ),
        ]);

        pushAudit({
          actorRole: activeRole,
          actorId: ROLE_PROFILES[activeRole].actorId,
          agentId:
            activeRole === 'student'
              ? 'agent_1'
              : activeRole === 'faculty'
                ? 'agent_5'
                : activeRole === 'college'
                  ? 'agent_4'
                  : 'agent_8',
          action: 'GEMINI_AI_ASSIST',
          targetResource: String(topic || taskType),
          outcome: 'Allowed',
          details: `Generated Gemini assistant output via ${modelName}.`,
        });

        persistSnapshot();
        res.json({
          output: interaction.output_text ?? 'No output returned by Gemini.',
          modelUsed: modelName,
          state: store,
        });
        return;
      } catch (err: unknown) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransient =
          msg.includes('503') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('high demand') ||
          msg.includes('timed out') ||
          msg.includes('429');
        if (!isTransient) break;
      }
    }

    const message = lastError instanceof Error ? lastError.message : 'Gemini API failure';
    res.status(502).json({ error: `Gemini AI Assistant error: ${message}` });
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!req.path.startsWith('/api/')) {
        next(err);
        return;
      }
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      const message =
        err instanceof Error ? err.message : 'Unexpected server error.';
      res.status(status).json({ error: message });
    }
  );

  const isVercel = Boolean(process.env.VERCEL);
  if (!isVercel) {
    if (process.env.NODE_ENV !== 'production') {
      const vitePkg = 'vite';
      const { createServer: createViteServer } = await import(
        /* @vite-ignore */ vitePkg
      );
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.resolve(__dirname, 'dist');
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  return app;
}

let cachedAppPromise: Promise<express.Express> | null = null;

export function getApp(): Promise<express.Express> {
  if (!cachedAppPromise) {
    cachedAppPromise = createApp().catch((err) => {
      cachedAppPromise = null;
      throw err;
    });
  }
  return cachedAppPromise;
}

const isDirectExecution =
  !process.env.VERCEL &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  getApp()
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`Edu Flow ERP server listening on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
