import type {
  AgentId,
  AttendanceRecord,
  BookLoan,
  ExamMarkRecord,
  FacultyRecord,
  PlacementDrive,
  RagDocument,
  StudentRecord,
  TimetableSlot,
  UserRole,
} from './types.ts';

const AGENT_ALLOWED_ROLES: Record<AgentId, UserRole[]> = {
  supervisor: ['student', 'faculty', 'admin', 'college'],
  agent_1: ['student', 'faculty', 'admin', 'college'],
  agent_2: ['student', 'faculty', 'admin', 'college'],
  agent_3: ['student', 'faculty', 'admin'],
  agent_4: ['student', 'faculty', 'admin', 'college'],
  agent_5: ['faculty', 'admin'],
  agent_6: ['student', 'faculty', 'admin', 'college'],
  agent_7: ['student', 'admin', 'college'],
  agent_8: ['admin'],
};

export function verifyIamAccess(
  role: UserRole,
  agentId: AgentId
): { allowed: boolean; reason: string } {
  const allowedRoles = AGENT_ALLOWED_ROLES[agentId] ?? [];
  if (allowedRoles.includes(role)) {
    return {
      allowed: true,
      reason: `IAM clearance verified for role '${role}' on ${agentId}.`,
    };
  }
  return {
    allowed: false,
    reason: `IAM Access Denied: Role '${role}' lacks clearance to invoke ${agentId} (${allowedRoles.join(', ')} required).`,
  };
}

export function calculateSubjectAttendance(record: AttendanceRecord): {
  courseCode: string;
  attendedClasses: number;
  totalClasses: number;
  percentage: number;
  belowThreshold: boolean;
  classesNeededFor75: number;
} {
  if (record.totalClasses <= 0) {
    return {
      courseCode: record.courseCode,
      attendedClasses: 0,
      totalClasses: 0,
      percentage: 100,
      belowThreshold: false,
      classesNeededFor75: 0,
    };
  }
  const percentage = Number(
    ((record.attendedClasses / record.totalClasses) * 100).toFixed(2)
  );
  const belowThreshold = percentage < 75;
  // Solve (attended + x) / (total + x) >= 0.75 => x >= 3*total - 4*attended
  const rawNeeded = 3 * record.totalClasses - 4 * record.attendedClasses;
  const classesNeededFor75 = rawNeeded > 0 ? Math.ceil(rawNeeded) : 0;

  return {
    courseCode: record.courseCode,
    attendedClasses: record.attendedClasses,
    totalClasses: record.totalClasses,
    percentage,
    belowThreshold,
    classesNeededFor75,
  };
}

export function scoreToGradePoint(totalMarks: number): {
  gradePoint: number;
  letterGrade: string;
} {
  const clamped = Math.max(0, Math.min(100, totalMarks));
  if (clamped >= 90) return { gradePoint: 10, letterGrade: 'O' };
  if (clamped >= 80) return { gradePoint: 9, letterGrade: 'A+' };
  if (clamped >= 70) return { gradePoint: 8, letterGrade: 'A' };
  if (clamped >= 60) return { gradePoint: 7, letterGrade: 'B+' };
  if (clamped >= 50) return { gradePoint: 6, letterGrade: 'B' };
  if (clamped >= 40) return { gradePoint: 5, letterGrade: 'C' };
  return { gradePoint: 0, letterGrade: 'F' };
}

export function calculateSGPA(marks: ExamMarkRecord[]): {
  totalCredits: number;
  sgpa: number;
  courseBreakdown: Array<{
    courseCode: string;
    totalMarks: number;
    credits: number;
    gradePoint: number;
    letterGrade: string;
  }>;
} {
  if (marks.length === 0) {
    return { totalCredits: 0, sgpa: 0, courseBreakdown: [] };
  }
  let weightedPoints = 0;
  let totalCredits = 0;
  const courseBreakdown = marks.map((m) => {
    const totalMarks = m.internalMarks + m.externalMarks;
    const { gradePoint, letterGrade } = scoreToGradePoint(totalMarks);
    weightedPoints += gradePoint * m.credits;
    totalCredits += m.credits;
    return {
      courseCode: m.courseCode,
      totalMarks,
      credits: m.credits,
      gradePoint,
      letterGrade,
    };
  });

  const sgpa =
    totalCredits > 0 ? Number((weightedPoints / totalCredits).toFixed(2)) : 0;

  return { totalCredits, sgpa, courseBreakdown };
}

export function calculateCGPA(
  semesterSgpas: Array<{ credits: number; sgpa: number }>
): number {
  const totals = semesterSgpas.reduce(
    (acc, sem) => {
      acc.weighted += sem.credits * sem.sgpa;
      acc.credits += sem.credits;
      return acc;
    },
    { weighted: 0, credits: 0 }
  );
  if (totals.credits <= 0) return 0;
  return Number((totals.weighted / totals.credits).toFixed(2));
}

export function calculateOverdueFine(
  loan: Pick<BookLoan, 'dueDate' | 'returnedAt' | 'finePerDay'>,
  asOfIso: string
): { daysOverdue: number; fineAmount: number; isOverdue: boolean } {
  const dueMs = Date.parse(loan.dueDate);
  const compareMs = Date.parse(loan.returnedAt ?? asOfIso);
  if (Number.isNaN(dueMs) || Number.isNaN(compareMs) || compareMs <= dueMs) {
    return { daysOverdue: 0, fineAmount: 0, isOverdue: false };
  }
  const diffDays = Math.ceil((compareMs - dueMs) / (1000 * 60 * 60 * 24));
  const fineAmount = Number((diffDays * loan.finePerDay).toFixed(2));
  return {
    daysOverdue: diffDays,
    fineAmount,
    isOverdue: diffDays > 0,
  };
}

export function validateTimetableSlot(
  candidate: Omit<TimetableSlot, 'id'>,
  existingSlots: TimetableSlot[],
  facultyList: FacultyRecord[]
): { valid: boolean; conflicts: string[] } {
  const conflicts: string[] = [];

  if (candidate.studentCount > candidate.roomCapacity) {
    conflicts.push(
      `Room capacity exceeded: ${candidate.studentCount} enrolled > ${candidate.roomCapacity} seats in ${candidate.roomId}.`
    );
  }

  const faculty = facultyList.find((f) => f.id === candidate.facultyId);
  const slotPrefix = `${candidate.day} ${candidate.timeSlot.split('-')[0]}`;
  if (faculty && !faculty.availableSlots.includes(slotPrefix)) {
    conflicts.push(
      `Faculty ${faculty.name} is unavailable at ${slotPrefix} (available: ${faculty.availableSlots.join(', ')}).`
    );
  }

  for (const slot of existingSlots) {
    if (slot.status === 'Cancelled') continue;
    if (slot.day === candidate.day && slot.timeSlot === candidate.timeSlot) {
      if (slot.roomId === candidate.roomId) {
        conflicts.push(
          `Room collision: ${slot.roomId} is already booked by ${slot.courseCode} on ${slot.day} ${slot.timeSlot}.`
        );
      }
      if (slot.facultyId === candidate.facultyId) {
        conflicts.push(
          `Faculty collision: ${candidate.facultyId} is already teaching ${slot.courseCode} on ${slot.day} ${slot.timeSlot}.`
        );
      }
    }
  }

  return {
    valid: conflicts.length === 0,
    conflicts,
  };
}

export interface RubricCriterion {
  criterion: string;
  maxScore: number;
  awardedScore: number;
  feedback: string;
}

export function evaluateRubricAssignment(criteria: RubricCriterion[]): {
  totalAwarded: number;
  totalMax: number;
  percentage: number;
  letterGrade: string;
} {
  const totalAwarded = criteria.reduce(
    (sum, c) => sum + Math.max(0, Math.min(c.maxScore, c.awardedScore)),
    0
  );
  const totalMax = criteria.reduce((sum, c) => sum + Math.max(0, c.maxScore), 0);
  const percentage =
    totalMax > 0 ? Number(((totalAwarded / totalMax) * 100).toFixed(2)) : 0;
  const { letterGrade } = scoreToGradePoint(percentage);

  return { totalAwarded, totalMax, percentage, letterGrade };
}

export function analyzeSkillGapAndEligibility(
  student: StudentRecord,
  drive: PlacementDrive
): {
  driveId: string;
  company: string;
  roleTitle: string;
  eligible: boolean;
  reasons: string[];
  matchedSkills: string[];
  missingSkills: string[];
  matchPercentage: number;
} {
  const reasons: string[] = [];
  if (student.cgpa < drive.minCgpa) {
    reasons.push(
      `CGPA ${student.cgpa.toFixed(2)} is below minimum cutoff ${drive.minCgpa.toFixed(2)}.`
    );
  }
  if (student.backlogs > drive.maxBacklogs) {
    reasons.push(
      `Active backlogs (${student.backlogs}) exceed allowed maximum (${drive.maxBacklogs}).`
    );
  }

  const normalizedStudentSkills = new Set(
    student.skills.map((s) => s.trim().toLowerCase())
  );
  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const reqSkill of drive.requiredSkills) {
    if (normalizedStudentSkills.has(reqSkill.trim().toLowerCase())) {
      matchedSkills.push(reqSkill);
    } else {
      missingSkills.push(reqSkill);
    }
  }

  const matchPercentage =
    drive.requiredSkills.length > 0
      ? Math.round((matchedSkills.length / drive.requiredSkills.length) * 100)
      : 100;

  return {
    driveId: drive.id,
    company: drive.company,
    roleTitle: drive.roleTitle,
    eligible: reasons.length === 0,
    reasons: reasons.length === 0 ? ['Meets CGPA and backlog eligibility criteria.'] : reasons,
    matchedSkills,
    missingSkills,
    matchPercentage,
  };
}

export function queryRagKnowledgeBase(
  query: string,
  documents: RagDocument[],
  role: UserRole
): Array<RagDocument & { relevanceScore: number }> {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  return documents
    .filter((doc) => doc.allowedRoles.includes(role))
    .map((doc) => {
      const haystack = `${doc.courseCode} ${doc.title} ${doc.docType} ${doc.content}`.toLowerCase();
      let hits = 0;
      for (const token of tokens) {
        if (haystack.includes(token)) {
          hits += 1;
        }
      }
      const relevanceScore =
        tokens.length > 0 ? Number((hits / tokens.length).toFixed(2)) : 0;
      return { ...doc, relevanceScore };
    })
    .filter((d) => (tokens.length === 0 ? true : d.relevanceScore > 0))
    .sort((a, b) => b.relevanceScore - a.relevanceScore);
}

export type ThemePreference = 'system' | 'light' | 'dark';

export function resolveEffectiveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean
): 'light' | 'dark' {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return systemPrefersDark ? 'dark' : 'light';
}

export function validatePasswordReset(
  newPassword: string,
  confirmPassword: string
): { valid: boolean; error?: string } {
  const trimmed = newPassword.trim();
  if (trimmed.length < 8) {
    return {
      valid: false,
      error: 'New password must be at least 8 characters long.',
    };
  }
  if (newPassword !== confirmPassword) {
    return {
      valid: false,
      error: 'New password and confirmation do not match.',
    };
  }
  return { valid: true };
}

export function validateAdmissionApplication(input: {
  applicantName: string;
  email: string;
  department: string;
  priorScorePercent: number;
}): { valid: boolean; error?: string } {
  if (!input.applicantName.trim() || input.applicantName.trim().length < 2) {
    return { valid: false, error: 'Applicant full name is required.' };
  }
  const emailTrimmed = input.email.trim();
  if (!emailTrimmed.includes('@') || !emailTrimmed.includes('.')) {
    return { valid: false, error: 'Enter a valid email address.' };
  }
  if (!input.department.trim()) {
    return { valid: false, error: 'Select a target academic department.' };
  }
  if (
    Number.isNaN(input.priorScorePercent) ||
    input.priorScorePercent < 40 ||
    input.priorScorePercent > 100
  ) {
    return {
      valid: false,
      error: 'Prior academic score must be between 40% and 100%.',
    };
  }
  return { valid: true };
}

export function validateAdminCredentialUpdate(input: {
  currentPassword: string;
  newUsername: string;
  newPassword: string;
  confirmPassword: string;
}): { valid: boolean; normalizedUsername?: string; error?: string } {
  if (!input.currentPassword) {
    return { valid: false, error: 'Current password is required.' };
  }
  const cleanUser = input.newUsername.trim().toLowerCase();
  if (cleanUser.length < 3 || !/^[a-z0-9._-]+$/.test(cleanUser)) {
    return {
      valid: false,
      error:
        'Username must be at least 3 characters (letters, numbers, dot, underscore, or hyphen).',
    };
  }
  if (input.newPassword.trim().length > 0 || input.confirmPassword.trim().length > 0) {
    const passCheck = validatePasswordReset(input.newPassword, input.confirmPassword);
    if (!passCheck.valid) {
      return { valid: false, error: passCheck.error };
    }
  }
  return { valid: true, normalizedUsername: cleanUser };
}

export function validateStudentCreateInput(input: {
  name: string;
  email: string;
  rollNumber: string;
  department: string;
  semester: number;
  cgpa: number;
  feeBalance: number;
  password?: string;
}): { valid: boolean; error?: string } {
  if (!input.name.trim() || input.name.trim().length < 2) {
    return { valid: false, error: 'Student full name must be at least 2 characters.' };
  }
  const emailTrimmed = input.email.trim();
  if (!emailTrimmed.includes('@') || !emailTrimmed.includes('.')) {
    return { valid: false, error: 'Enter a valid student email address.' };
  }
  if (!input.rollNumber.trim() || input.rollNumber.trim().length < 3) {
    return { valid: false, error: 'Roll number / Student ID must be at least 3 characters.' };
  }
  if (!input.department.trim()) {
    return { valid: false, error: 'Department is required.' };
  }
  if (!Number.isInteger(input.semester) || input.semester < 1 || input.semester > 8) {
    return { valid: false, error: 'Semester must be between 1 and 8.' };
  }
  if (Number.isNaN(input.cgpa) || input.cgpa < 0 || input.cgpa > 10) {
    return { valid: false, error: 'CGPA must be between 0.0 and 10.0.' };
  }
  if (Number.isNaN(input.feeBalance) || input.feeBalance < 0) {
    return { valid: false, error: 'Fee balance cannot be negative.' };
  }
  if (input.password !== undefined && input.password.trim().length < 6) {
    return { valid: false, error: 'Student portal password must be at least 6 characters.' };
  }
  return { valid: true };
}

export function validatePortalAccountCreateInput(input: {
  role: string;
  actorId: string;
  displayName: string;
  email: string;
  department: string;
  password?: string;
}): { valid: boolean; error?: string } {
  if (input.role !== 'faculty' && input.role !== 'college') {
    return { valid: false, error: 'Portal role must be faculty or college.' };
  }
  if (!input.actorId.trim() || input.actorId.trim().length < 3) {
    return { valid: false, error: 'Portal ID must be at least 3 characters (e.g. FAC-106 or COL-202).' };
  }
  if (!input.displayName.trim() || input.displayName.trim().length < 2) {
    return { valid: false, error: 'Full name must be at least 2 characters.' };
  }
  const emailTrimmed = input.email.trim();
  if (!emailTrimmed.includes('@') || !emailTrimmed.includes('.')) {
    return { valid: false, error: 'Enter a valid campus email address.' };
  }
  if (!input.department.trim()) {
    return { valid: false, error: 'Department is required.' };
  }
  if (input.password !== undefined && input.password.trim().length < 6) {
    return { valid: false, error: 'Portal password must be at least 6 characters.' };
  }
  return { valid: true };
}

