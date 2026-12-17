import { createInitialInstitutionalData } from '../core/blueprintData.ts';
import type { StudentRecord } from '../core/types.ts';
import { hashPassword, verifyPassword } from '../lib/serverAuth.ts';
import {
  type AdminAccountSummary,
  type PortalRoleSummary,
  matchesEnvAdminCredentials,
} from './supabaseRepo.ts';

interface MemAdminRecord extends AdminAccountSummary {
  passwordSalt: string;
  passwordHash: string;
}

interface MemPortalRecord extends PortalRoleSummary {
  passwordSalt: string;
  passwordHash: string;
}

interface MemStudentRecord {
  student: StudentRecord;
  passwordSalt: string;
  passwordHash: string;
}

interface MemExamApp {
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
  submittedAt: string | null;
}

interface MemTx {
  id: number;
  txRef: string;
  rollNumber: string;
  applicationId: number | null;
  formTitle: string;
  amount: number;
  paymentMethod: string;
  status: string;
  paidAt: string | null;
}

interface MemChangeReq {
  id: number;
  reqRef: string;
  rollNumber: string;
  category: string;
  details: string;
  status: string;
  createdAt: string | null;
}

let memAdmin: MemAdminRecord | null = null;
let memPortals: MemPortalRecord[] | null = null;
let memStudents: MemStudentRecord[] | null = null;
const memAppsByRoll = new Map<string, MemExamApp[]>();
const memTxByRoll = new Map<string, MemTx[]>();
const memReqsByRoll = new Map<string, MemChangeReq[]>();
let nextId = 100;

export function memEnsureAdmin(): AdminAccountSummary {
  if (!memAdmin) {
    const defaultUsername = 'admin';
    const defaultPassword = 'Admin@123';
    const cred = hashPassword(defaultPassword);
    memAdmin = {
      id: 1,
      username: defaultUsername,
      displayName: 'Chief Administrator · Admin',
      email: 'admin@campus.edu',
      updatedAt: new Date().toISOString(),
      passwordSalt: cred.salt,
      passwordHash: cred.hash,
    };
  }
  const { passwordSalt: _s, passwordHash: _h, ...summary } = memAdmin;
  return summary;
}

export function memAuthenticateAdmin(
  identifier: string,
  password: string
): { authenticated: boolean; account?: AdminAccountSummary } {
  memEnsureAdmin();
  if (!memAdmin) return { authenticated: false };
  const norm = identifier.trim().toLowerCase();
  if (!norm || !password) return { authenticated: false };
  const matches =
    memAdmin.username.toLowerCase() === norm ||
    memAdmin.email.toLowerCase() === norm ||
    norm === 'adm-001';
  if (
    matches &&
    verifyPassword(password, memAdmin.passwordSalt, memAdmin.passwordHash)
  ) {
    const { passwordSalt: _s, passwordHash: _h, ...summary } = memAdmin;
    return { authenticated: true, account: summary };
  }
  const envMatch = matchesEnvAdminCredentials(identifier, password);
  if (envMatch) {
    return { authenticated: true, account: envMatch };
  }
  return { authenticated: false };
}

export function memFindAdmin(identifier: string): AdminAccountSummary | null {
  memEnsureAdmin();
  if (!memAdmin) return null;
  const norm = identifier.trim().toLowerCase();
  if (!norm) return null;
  const matches =
    memAdmin.username.toLowerCase() === norm ||
    memAdmin.email.toLowerCase() === norm ||
    norm === 'adm-001';
  if (!matches) return null;
  const { passwordSalt: _s, passwordHash: _h, ...summary } = memAdmin;
  return summary;
}

export function memResetAdminPassword(newPassword: string): AdminAccountSummary {
  memEnsureAdmin();
  const cred = hashPassword(newPassword);
  memAdmin = {
    ...memAdmin!,
    passwordSalt: cred.salt,
    passwordHash: cred.hash,
    updatedAt: new Date().toISOString(),
  };
  const { passwordSalt: _s, passwordHash: _h, ...summary } = memAdmin;
  return summary;
}

export function memUpdateAdminCredentials(input: {
  currentPassword: string;
  newUsername: string;
  newPassword?: string;
}): { ok: true; account: AdminAccountSummary } | { ok: false; error: string } {
  memEnsureAdmin();
  if (!memAdmin) return { ok: false, error: 'Admin account record not found.' };
  if (!verifyPassword(input.currentPassword, memAdmin.passwordSalt, memAdmin.passwordHash)) {
    return { ok: false, error: 'Current admin password is incorrect.' };
  }
  const nextCred =
    input.newPassword && input.newPassword.trim().length > 0
      ? hashPassword(input.newPassword)
      : null;
  memAdmin = {
    ...memAdmin,
    username: input.newUsername.trim().toLowerCase(),
    ...(nextCred
      ? { passwordSalt: nextCred.salt, passwordHash: nextCred.hash }
      : {}),
    updatedAt: new Date().toISOString(),
  };
  const { passwordSalt: _s, passwordHash: _h, ...summary } = memAdmin;
  return { ok: true, account: summary };
}

export function memEnsurePortals(): void {
  if (memPortals) return;
  const facultyCred = hashPassword(
    process.env.FACULTY_PORTAL_PASSCODE ?? 'eduflow-faculty-2026'
  );
  const collegeCred = hashPassword(
    process.env.COLLEGE_PORTAL_PASSCODE ?? 'eduflow-college-2026'
  );
  memPortals = [
    {
      id: 1,
      role: 'faculty',
      actorId: 'FAC-101',
      displayName: 'Bidisha Roy · Faculty Software',
      email: 'bidisha.roy@campus.edu',
      department: 'Computer Science',
      accountStatus: 'Active',
      aliases: ['fac-101', 'bidisha.roy@campus.edu'],
      updatedAt: new Date().toISOString(),
      passwordSalt: facultyCred.salt,
      passwordHash: facultyCred.hash,
    },
    {
      id: 2,
      role: 'college',
      actorId: 'COL-201',
      displayName: 'Dr. Arjun Deshmukh · Dean of College Affairs',
      email: 'college@campus.edu',
      department: 'College Administration',
      accountStatus: 'Active',
      aliases: ['col-201', 'college@campus.edu'],
      updatedAt: new Date().toISOString(),
      passwordSalt: collegeCred.salt,
      passwordHash: collegeCred.hash,
    },
  ];
}

function stripPortalSecret(row: MemPortalRecord): PortalRoleSummary {
  const { passwordSalt: _s, passwordHash: _h, ...summary } = row;
  return summary;
}

export function memListPortals(role?: 'faculty' | 'college'): PortalRoleSummary[] {
  memEnsurePortals();
  return memPortals!
    .filter((p) => !role || p.role === role)
    .map(stripPortalSecret);
}

export function memCreatePortal(input: {
  role: 'faculty' | 'college';
  actorId: string;
  displayName: string;
  email: string;
  department: string;
  password: string;
}): { ok: true; account: PortalRoleSummary } | { ok: false; error: string } {
  memEnsurePortals();
  const cleanActorId = input.actorId.trim().toUpperCase();
  const cleanEmail = input.email.trim().toLowerCase();
  if (
    memPortals!.some(
      (p) =>
        p.actorId.toLowerCase() === cleanActorId.toLowerCase() ||
        p.email.toLowerCase() === cleanEmail
    )
  ) {
    return {
      ok: false,
      error: 'A portal account with this ID or email already exists.',
    };
  }
  const cred = hashPassword(input.password);
  const record: MemPortalRecord = {
    id: nextId++,
    role: input.role,
    actorId: cleanActorId,
    displayName: input.displayName.trim(),
    email: cleanEmail,
    department: input.department.trim(),
    accountStatus: 'Active',
    aliases: [cleanActorId.toLowerCase(), cleanEmail],
    updatedAt: new Date().toISOString(),
    passwordSalt: cred.salt,
    passwordHash: cred.hash,
  };
  memPortals!.push(record);
  return { ok: true, account: stripPortalSecret(record) };
}

export function memUpdatePortal(
  actorIdOrEmail: string,
  updates: {
    displayName?: string;
    email?: string;
    department?: string;
    accountStatus?: 'Active' | 'Suspended';
    newPassword?: string;
  }
): { ok: true; account: PortalRoleSummary } | { ok: false; error: string } {
  memEnsurePortals();
  const norm = actorIdOrEmail.trim().toLowerCase();
  const idx = memPortals!.findIndex(
    (p) =>
      p.actorId.toLowerCase() === norm ||
      p.email.toLowerCase() === norm ||
      String(p.id) === norm
  );
  if (idx < 0) {
    return { ok: false, error: 'Portal account not found.' };
  }
  const cur = memPortals![idx];
  const nextEmail = updates.email?.trim().toLowerCase() || cur.email;
  const cred =
    updates.newPassword && updates.newPassword.trim().length >= 6
      ? hashPassword(updates.newPassword.trim())
      : null;
  memPortals![idx] = {
    ...cur,
    displayName: updates.displayName?.trim() || cur.displayName,
    email: nextEmail,
    department: updates.department?.trim() || cur.department,
    accountStatus:
      updates.accountStatus === 'Suspended' || updates.accountStatus === 'Active'
        ? updates.accountStatus
        : cur.accountStatus,
    aliases: Array.from(
      new Set([cur.actorId.toLowerCase(), nextEmail, ...cur.aliases])
    ),
    ...(cred ? { passwordSalt: cred.salt, passwordHash: cred.hash } : {}),
    updatedAt: new Date().toISOString(),
  };
  return { ok: true, account: stripPortalSecret(memPortals![idx]) };
}

export function memDeletePortal(actorId: string): PortalRoleSummary | null {
  memEnsurePortals();
  const norm = actorId.trim().toLowerCase();
  const idx = memPortals!.findIndex(
    (p) => p.actorId.toLowerCase() === norm || String(p.id) === norm
  );
  if (idx < 0) return null;
  const [removed] = memPortals!.splice(idx, 1);
  return stripPortalSecret(removed);
}

export function memAuthenticatePortal(
  role: 'faculty' | 'college',
  identifier: string,
  password: string
): { authenticated: boolean; suspended?: boolean; account?: PortalRoleSummary } {
  memEnsurePortals();
  const norm = identifier.trim().toLowerCase();
  if (!norm || !password) return { authenticated: false };
  const row = memPortals!.find(
    (p) =>
      p.role === role &&
      (p.actorId.toLowerCase() === norm ||
        p.email.toLowerCase() === norm ||
        p.aliases.some((a) => a.toLowerCase() === norm))
  );
  if (!row) return { authenticated: false };
  if (row.accountStatus === 'Suspended') {
    return { authenticated: false, suspended: true, account: stripPortalSecret(row) };
  }
  if (!verifyPassword(password, row.passwordSalt, row.passwordHash)) {
    return { authenticated: false };
  }
  return { authenticated: true, account: stripPortalSecret(row) };
}

export function memFindPortal(
  role: 'faculty' | 'college',
  identifier: string
): PortalRoleSummary | null {
  memEnsurePortals();
  const norm = identifier.trim().toLowerCase();
  if (!norm) return null;
  const row = memPortals!.find(
    (p) =>
      p.role === role &&
      (p.actorId.toLowerCase() === norm ||
        p.email.toLowerCase() === norm ||
        p.aliases.some((a) => a.toLowerCase() === norm))
  );
  return row ? stripPortalSecret(row) : null;
}

export function memResetPortalPassword(
  role: 'faculty' | 'college',
  identifier: string,
  newPassword: string
): PortalRoleSummary | null {
  memEnsurePortals();
  const norm = identifier.trim().toLowerCase();
  const idx = memPortals!.findIndex(
    (p) =>
      p.role === role &&
      (p.actorId.toLowerCase() === norm ||
        p.email.toLowerCase() === norm ||
        p.aliases.some((a) => a.toLowerCase() === norm))
  );
  if (idx < 0) return null;
  const cred = hashPassword(newPassword);
  memPortals![idx] = {
    ...memPortals![idx],
    passwordSalt: cred.salt,
    passwordHash: cred.hash,
    updatedAt: new Date().toISOString(),
  };
  return stripPortalSecret(memPortals![idx]);
}

export function memEnsureStudents(): void {
  if (memStudents) return;
  const defaultPass =
    process.env.STUDENT_PORTAL_PASSCODE?.trim() || 'eduflow-student-2026';
  const initial = createInitialInstitutionalData().students;
  const rollByStudentId: Record<string, string> = {
    'STU-2026-001': '12500124041',
    'STU-2026-002': '12500124043',
    'STU-2026-003': '12500124044',
    'STU-2026-004': '12500124045',
  };
  memStudents = [
    ...initial.map((st, idx) => {
      const cred = hashPassword(defaultPass);
      return {
        student: {
          ...st,
          rollNumber: rollByStudentId[st.id] ?? `1250012405${idx}`,
          accountStatus: 'Active' as const,
        },
        passwordSalt: cred.salt,
        passwordHash: cred.hash,
      };
    }),
    (() => {
      const cred = hashPassword(defaultPass);
      return {
        student: {
          id: 'STU-2026-005',
          rollNumber: '12500124042',
          name: 'MAYANK ANAND',
          email: 'mayankanand1200@gmail.com',
          department: 'Computer Science',
          semester: 5,
          enrolledCourseCodes: ['CS601', 'CS602', 'CS603', 'MA601'],
          skills: ['TypeScript', 'React', 'PostgreSQL', 'Distributed Systems'],
          backlogs: 0,
          cgpa: 8.75,
          feeBalance: 0,
          feeStatus: 'Paid' as const,
          accountStatus: 'Active' as const,
        },
        passwordSalt: cred.salt,
        passwordHash: cred.hash,
      };
    })(),
  ];
}

export function memListStudents(): StudentRecord[] {
  memEnsureStudents();
  return memStudents!.map((entry) => entry.student);
}

export function memAuthenticateStudent(
  identifier: string,
  password: string
): { authenticated: boolean; suspended?: boolean; student?: StudentRecord } {
  memEnsureStudents();
  const norm = identifier.trim().toLowerCase();
  if (!norm || !password) return { authenticated: false };
  const entry = memStudents!.find(
    (s) =>
      s.student.id.toLowerCase() === norm ||
      (s.student.rollNumber ?? '').toLowerCase() === norm ||
      s.student.email.toLowerCase() === norm
  );
  if (!entry) return { authenticated: false };
  if (entry.student.accountStatus === 'Suspended') {
    return { authenticated: false, suspended: true, student: entry.student };
  }
  if (!verifyPassword(password, entry.passwordSalt, entry.passwordHash)) {
    return { authenticated: false };
  }
  return { authenticated: true, student: entry.student };
}

export function memFindStudent(identifier: string): StudentRecord | null {
  memEnsureStudents();
  const norm = identifier.trim().toLowerCase();
  if (!norm) return null;
  const entry = memStudents!.find(
    (s) =>
      s.student.id.toLowerCase() === norm ||
      (s.student.rollNumber ?? '').toLowerCase() === norm ||
      s.student.email.toLowerCase() === norm
  );
  return entry?.student ?? null;
}

export function memResetStudentPassword(
  identifier: string,
  newPassword: string
): StudentRecord | null {
  memEnsureStudents();
  const norm = identifier.trim().toLowerCase();
  const entry = memStudents!.find(
    (s) =>
      s.student.id.toLowerCase() === norm ||
      (s.student.rollNumber ?? '').toLowerCase() === norm ||
      s.student.email.toLowerCase() === norm
  );
  if (!entry) return null;
  const cred = hashPassword(newPassword);
  entry.passwordSalt = cred.salt;
  entry.passwordHash = cred.hash;
  return entry.student;
}

export function memCreateStudent(input: {
  name: string;
  rollNumber: string;
  email: string;
  department: string;
  semester: number;
  cgpa: number;
  backlogs?: number;
  feeBalance: number;
  enrolledCourseCodes?: string[];
  skills?: string[];
  password: string;
}): { ok: true; student: StudentRecord } | { ok: false; error: string } {
  memEnsureStudents();
  const cleanRoll = input.rollNumber.trim();
  const cleanEmail = input.email.trim().toLowerCase();
  if (
    memStudents!.some(
      (s) =>
        (s.student.rollNumber ?? '').toLowerCase() === cleanRoll.toLowerCase() ||
        s.student.email.toLowerCase() === cleanEmail
    )
  ) {
    return { ok: false, error: 'A student with this roll number or email already exists.' };
  }
  let maxSeq = 5;
  for (const s of memStudents!) {
    const m = s.student.id.match(/(\d+)$/);
    if (m) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && val > maxSeq) maxSeq = val;
    }
  }
  const studentId = `STU-2026-${String(maxSeq + 1).padStart(3, '0')}`;
  const cred = hashPassword(input.password);
  const balance = Math.max(0, Math.round(input.feeBalance));
  const student: StudentRecord = {
    id: studentId,
    rollNumber: cleanRoll,
    name: input.name.trim(),
    email: cleanEmail,
    department: input.department.trim(),
    semester: input.semester,
    cgpa: Number(input.cgpa.toFixed(2)),
    backlogs: Math.max(0, Math.round(input.backlogs ?? 0)),
    feeBalance: balance,
    feeStatus: balance > 0 ? 'Pending' : 'Paid',
    enrolledCourseCodes:
      input.enrolledCourseCodes && input.enrolledCourseCodes.length > 0
        ? input.enrolledCourseCodes
        : input.department.toLowerCase().includes('electronics')
          ? ['EC601']
          : ['CS601', 'CS602'],
    skills:
      input.skills && input.skills.length > 0
        ? input.skills
        : ['Problem Solving', 'Git', 'SQL'],
    accountStatus: 'Active',
  };
  memStudents!.push({ student, passwordSalt: cred.salt, passwordHash: cred.hash });
  return { ok: true, student };
}

export function memUpdateStudent(
  idOrRoll: string,
  updates: {
    name?: string;
    email?: string;
    rollNumber?: string;
    department?: string;
    semester?: number;
    cgpa?: number;
    backlogs?: number;
    feeBalance?: number;
    feeStatus?: 'Paid' | 'Pending' | 'Overdue';
    accountStatus?: 'Active' | 'Suspended';
    newPassword?: string;
  }
): { ok: true; student: StudentRecord } | { ok: false; error: string } {
  memEnsureStudents();
  const target = idOrRoll.trim();
  const entry = memStudents!.find(
    (s) => s.student.id === target || s.student.rollNumber === target
  );
  if (!entry) return { ok: false, error: 'Student record not found.' };
  const row = entry.student;
  const nextBalance =
    typeof updates.feeBalance === 'number'
      ? Math.max(0, Math.round(updates.feeBalance))
      : row.feeBalance;
  const nextFeeStatus =
    updates.feeStatus ??
    (typeof updates.feeBalance === 'number'
      ? nextBalance === 0
        ? 'Paid'
        : row.feeStatus === 'Overdue'
          ? 'Overdue'
          : 'Pending'
      : row.feeStatus);
  if (updates.newPassword && updates.newPassword.trim().length >= 6) {
    const cred = hashPassword(updates.newPassword.trim());
    entry.passwordSalt = cred.salt;
    entry.passwordHash = cred.hash;
  }
  entry.student = {
    ...row,
    name: updates.name?.trim() || row.name,
    email: updates.email?.trim().toLowerCase() || row.email,
    rollNumber: updates.rollNumber?.trim() || row.rollNumber,
    department: updates.department?.trim() || row.department,
    semester:
      typeof updates.semester === 'number' &&
      Number.isInteger(updates.semester) &&
      updates.semester >= 1 &&
      updates.semester <= 8
        ? updates.semester
        : row.semester,
    cgpa:
      typeof updates.cgpa === 'number' &&
      !Number.isNaN(updates.cgpa) &&
      updates.cgpa >= 0 &&
      updates.cgpa <= 10
        ? Number(updates.cgpa.toFixed(2))
        : row.cgpa,
    backlogs:
      typeof updates.backlogs === 'number' && updates.backlogs >= 0
        ? Math.round(updates.backlogs)
        : row.backlogs,
    feeBalance: nextBalance,
    feeStatus: nextFeeStatus,
    accountStatus:
      updates.accountStatus === 'Suspended' || updates.accountStatus === 'Active'
        ? updates.accountStatus
        : row.accountStatus,
  };
  return { ok: true, student: entry.student };
}

export function memDeleteStudent(idOrRoll: string): StudentRecord | null {
  memEnsureStudents();
  const target = idOrRoll.trim();
  const idx = memStudents!.findIndex(
    (s) => s.student.id === target || s.student.rollNumber === target
  );
  if (idx < 0) return null;
  const [removed] = memStudents!.splice(idx, 1);
  return removed.student;
}

export function memEnsureUniversitySeeded(rollNumber: string): void {
  if (!memAppsByRoll.has(rollNumber)) {
    const now = new Date().toISOString();
    const id1 = nextId++;
    const id2 = nextId++;
    const id3 = nextId++;
    const id4 = nextId++;
    memAppsByRoll.set(rollNumber, [
      {
        id: id4,
        appRef: `APP-${rollNumber}-04`,
        rollNumber,
        formCategory: 'Enrollmentform',
        formTitle: 'Enrollmentform',
        semester: 'Fifth Semester (5th Sem)',
        collegeLabel: '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY',
        programName: '(001) Bachelor of Technology in Computer Science & Engineering',
        status: 'Completed',
        paymentStatus: 'Paid',
        feeAmount: 1200,
        actionLabel: 'Closed',
        notes: 'Session 2026-27 Odd Semester Enrollment Approved',
        submittedAt: now,
      },
      {
        id: id3,
        appRef: `APP-${rollNumber}-03`,
        rollNumber,
        formCategory: 'Backlog Enrollment Form',
        formTitle: 'Backlog Enrollment Form',
        semester: 'Third Semester (3rd Sem)',
        collegeLabel: '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY',
        programName: '(001) Bachelor of Technology in Computer Science & Engineering',
        status: 'Completed',
        paymentStatus: 'Unpaid',
        feeAmount: 1200,
        actionLabel: 'View',
        notes: 'Pending backlog examination fee payment confirmation',
        submittedAt: now,
      },
      {
        id: id2,
        appRef: `APP-${rollNumber}-02`,
        rollNumber,
        formCategory: 'Backlog Form',
        formTitle: 'Backlog Form',
        semester: 'Third Semester (3rd Sem)',
        collegeLabel: '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY',
        programName: '(001) Bachelor of Technology in Computer Science & Engineering',
        status: 'Completed',
        paymentStatus: 'Paid',
        feeAmount: 1000,
        actionLabel: 'View',
        notes: 'Verified by Departmental Examination Cell',
        submittedAt: now,
      },
      {
        id: id1,
        appRef: `APP-${rollNumber}-01`,
        rollNumber,
        formCategory: 'Examform',
        formTitle: 'Examform',
        semester: 'Fifth Semester (5th Sem)',
        collegeLabel: '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY',
        programName: '(001) Bachelor of Technology in Computer Science & Engineering',
        status: 'In progress',
        paymentStatus: 'Pending',
        feeAmount: 1400,
        actionLabel: 'Closed',
        notes: 'Regular 5th Semester Theory & Sessional Examination Registration',
        submittedAt: now,
      },
    ]);
    memTxByRoll.set(rollNumber, [
      {
        id: nextId++,
        txRef: `TXN-${rollNumber}-801`,
        rollNumber,
        applicationId: id2,
        formTitle: 'Enrollmentform (5th Sem · 2026-27)',
        amount: 1200,
        paymentMethod: 'UPI',
        status: 'Success',
        paidAt: now,
      },
      {
        id: nextId++,
        txRef: `TXN-${rollNumber}-802`,
        rollNumber,
        applicationId: id2,
        formTitle: 'Backlog Form (3rd Sem)',
        amount: 1000,
        paymentMethod: 'NetBanking',
        status: 'Success',
        paidAt: now,
      },
    ]);
    memReqsByRoll.set(rollNumber, []);
  }
}

export function memGetUniversityData(rollNumber: string) {
  memEnsureUniversitySeeded(rollNumber);
  return {
    applications: memAppsByRoll.get(rollNumber) ?? [],
    transactions: memTxByRoll.get(rollNumber) ?? [],
    changeRequests: memReqsByRoll.get(rollNumber) ?? [],
  };
}

export function memCreateExamApplication(input: {
  rollNumber: string;
  formCategory: string;
  formTitle: string;
  semester: string;
  collegeLabel: string;
  programName: string;
  feeAmount: number;
  notes?: string;
}) {
  memEnsureUniversitySeeded(input.rollNumber);
  const row: MemExamApp = {
    id: nextId++,
    appRef: `APP-${input.rollNumber}-${Date.now().toString(36).toUpperCase()}`,
    rollNumber: input.rollNumber,
    formCategory: input.formCategory,
    formTitle: input.formTitle,
    semester: input.semester,
    collegeLabel: input.collegeLabel,
    programName: input.programName,
    status: 'Completed',
    paymentStatus: input.feeAmount > 0 ? 'Unpaid' : 'Paid',
    feeAmount: input.feeAmount,
    actionLabel: 'View',
    notes: input.notes ?? '',
    submittedAt: new Date().toISOString(),
  };
  memAppsByRoll.get(input.rollNumber)!.unshift(row);
  return row;
}

export function memPayExamApplicationFee(input: {
  applicationId: number;
  rollNumber: string;
  paymentMethod: string;
}) {
  memEnsureUniversitySeeded(input.rollNumber);
  const apps = memAppsByRoll.get(input.rollNumber) ?? [];
  const appRow = apps.find((a) => a.id === input.applicationId);
  if (!appRow) return null;
  appRow.paymentStatus = 'Paid';
  appRow.status = 'Completed';
  const tx: MemTx = {
    id: nextId++,
    txRef: `TXN-${Date.now().toString(36).toUpperCase()}`,
    rollNumber: input.rollNumber,
    applicationId: appRow.id,
    formTitle: `${appRow.formTitle} (${appRow.semester})`,
    amount: appRow.feeAmount > 0 ? appRow.feeAmount : 1200,
    paymentMethod: input.paymentMethod,
    status: 'Success',
    paidAt: new Date().toISOString(),
  };
  memTxByRoll.get(input.rollNumber)!.unshift(tx);
  return { application: appRow, transaction: tx };
}

export function memCreateChangeRequest(input: {
  rollNumber: string;
  category: string;
  details: string;
}) {
  memEnsureUniversitySeeded(input.rollNumber);
  const req: MemChangeReq = {
    id: nextId++,
    reqRef: `CRQ-${Date.now().toString(36).toUpperCase()}`,
    rollNumber: input.rollNumber,
    category: input.category,
    details: input.details,
    status: 'Submitted',
    createdAt: new Date().toISOString(),
  };
  memReqsByRoll.get(input.rollNumber)!.unshift(req);
  return req;
}
