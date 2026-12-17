import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeSkillGapAndEligibility,
  calculateCGPA,
  calculateOverdueFine,
  calculateSGPA,
  calculateSubjectAttendance,
  evaluateRubricAssignment,
  queryRagKnowledgeBase,
  resolveEffectiveTheme,
  validateAdminCredentialUpdate,
  validateAdmissionApplication,
  validatePasswordReset,
  validateStudentCreateInput,
  validateTimetableSlot,
  verifyIamAccess,
} from './engines';
import { createInitialInstitutionalData } from './blueprintData';

test('verifyIamAccess restricts Admin agent_8 to admin role only', () => {
  assert.equal(verifyIamAccess('admin', 'agent_8').allowed, true);
  assert.equal(verifyIamAccess('student', 'agent_8').allowed, false);
  assert.equal(verifyIamAccess('faculty', 'agent_8').allowed, false);
  assert.equal(verifyIamAccess('college', 'agent_6').allowed, true);
  assert.equal(verifyIamAccess('college', 'agent_4').allowed, true);
  assert.equal(verifyIamAccess('college', 'agent_8').allowed, false);
});

test('calculateSubjectAttendance enforces strict 75% threshold and computes recovery classes', () => {
  const below = calculateSubjectAttendance({
    id: 'A1',
    studentId: 'S1',
    courseCode: 'CS602',
    attendedClasses: 19,
    totalClasses: 26,
    lastScanTimestamp: '2026-12-16T00:00:00Z',
    method: 'QR',
  });
  assert.equal(below.percentage, 73.08);
  assert.equal(below.belowThreshold, true);
  assert.equal(below.classesNeededFor75, 2); // (19+2)/(26+2) = 21/28 = 75%

  const exact = calculateSubjectAttendance({
    id: 'A2',
    studentId: 'S1',
    courseCode: 'CS601',
    attendedClasses: 15,
    totalClasses: 20,
    lastScanTimestamp: '2026-12-16T00:00:00Z',
    method: 'QR',
  });
  assert.equal(exact.percentage, 75);
  assert.equal(exact.belowThreshold, false);
  assert.equal(exact.classesNeededFor75, 0);
});

test('calculateSGPA and calculateCGPA compute exact credit-weighted averages', () => {
  const data = createInitialInstitutionalData();
  const gyanMarks = data.examMarks.filter((m) => m.studentId === 'STU-2026-001');
  const result = calculateSGPA(gyanMarks);
  assert.equal(result.totalCredits, 14);
  // (9*4 + 8*4 + 10*3 + 8*3) / 14 = (36 + 32 + 30 + 24) / 14 = 122 / 14 = 8.71
  assert.equal(result.sgpa, 8.71);

  const cgpa = calculateCGPA([
    { credits: 20, sgpa: 8.6 },
    { credits: 14, sgpa: 8.71 },
  ]);
  assert.equal(cgpa, 8.65);
});

test('calculateOverdueFine computes exact daily fines using timestamps', () => {
  const overdue = calculateOverdueFine(
    {
      dueDate: '2026-12-12T23:59:00Z',
      returnedAt: null,
      finePerDay: 15,
    },
    '2026-12-17T23:59:00Z'
  );
  assert.equal(overdue.isOverdue, true);
  assert.equal(overdue.daysOverdue, 5);
  assert.equal(overdue.fineAmount, 75);

  const onTime = calculateOverdueFine(
    {
      dueDate: '2026-12-24T23:59:00Z',
      returnedAt: '2026-12-20T10:00:00Z',
      finePerDay: 15,
    },
    '2026-12-25T00:00:00Z'
  );
  assert.equal(onTime.isOverdue, false);
  assert.equal(onTime.fineAmount, 0);
});

test('validateTimetableSlot detects room capacity, faculty availability, and slot collisions', () => {
  const data = createInitialInstitutionalData();
  const collision = validateTimetableSlot(
    {
      day: 'Mon',
      timeSlot: '09:00-10:00',
      courseCode: 'CS602',
      facultyId: 'FAC-101',
      roomId: 'LH-201',
      roomCapacity: 80,
      studentCount: 62,
      status: 'Scheduled',
    },
    data.timetable,
    data.faculty
  );
  assert.equal(collision.valid, false);
  assert.ok(collision.conflicts.some((c) => c.includes('Room collision')));

  const validSlot = validateTimetableSlot(
    {
      day: 'Thu',
      timeSlot: '14:00-15:00',
      courseCode: 'CS602',
      facultyId: 'FAC-101',
      roomId: 'LH-201',
      roomCapacity: 80,
      studentCount: 62,
      status: 'Scheduled',
    },
    data.timetable,
    data.faculty
  );
  assert.equal(validSlot.valid, true);
  assert.equal(validSlot.conflicts.length, 0);
});

test('evaluateRubricAssignment and analyzeSkillGapAndEligibility compute deterministic outputs', () => {
  const rubric = evaluateRubricAssignment([
    { criterion: 'Raft Safety Proof', maxScore: 40, awardedScore: 36, feedback: 'Strong' },
    { criterion: 'Log Replication Code', maxScore: 40, awardedScore: 34, feedback: 'Clean' },
    { criterion: 'Tests & Edge Cases', maxScore: 20, awardedScore: 18, feedback: 'Complete' },
  ]);
  assert.equal(rubric.totalAwarded, 88);
  assert.equal(rubric.percentage, 88);
  assert.equal(rubric.letterGrade, 'A+');

  const data = createInitialInstitutionalData();
  const gyan = data.students[0];
  const drive = data.placementDrives[0];
  const eligibility = analyzeSkillGapAndEligibility(gyan, drive);
  assert.equal(eligibility.eligible, true);
  assert.equal(eligibility.matchPercentage, 100);
});

test('queryRagKnowledgeBase respects role-scoped IAM filtering', () => {
  const data = createInitialInstitutionalData();
  const studentResults = queryRagKnowledgeBase('attendance 75% policy', data.ragDocuments, 'student');
  assert.equal(studentResults.some((d) => d.id === 'RAG-104'), false);

  const adminResults = queryRagKnowledgeBase('attendance 75% policy', data.ragDocuments, 'admin');
  assert.equal(adminResults.some((d) => d.id === 'RAG-104'), true);
});

test('resolveEffectiveTheme defaults to system preference unless explicitly overridden', () => {
  assert.equal(resolveEffectiveTheme('system', true), 'dark');
  assert.equal(resolveEffectiveTheme('system', false), 'light');
  assert.equal(resolveEffectiveTheme('light', true), 'light');
  assert.equal(resolveEffectiveTheme('dark', false), 'dark');
});

test('validatePasswordReset enforces minimum length and matching confirmation', () => {
  assert.equal(validatePasswordReset('short', 'short').valid, false);
  assert.equal(validatePasswordReset('validpass1', 'mismatch1').valid, false);
  assert.equal(validatePasswordReset('validpass1', 'validpass1').valid, true);
});

test('validateAdmissionApplication verifies name, email, department, and score range', () => {
  assert.equal(
    validateAdmissionApplication({
      applicantName: 'Sneha',
      email: 'sneha@campus.edu',
      department: 'Computer Science',
      priorScorePercent: 91,
    }).valid,
    true
  );
  assert.equal(
    validateAdmissionApplication({
      applicantName: 'A',
      email: 'bad-email',
      department: 'Computer Science',
      priorScorePercent: 91,
    }).valid,
    false
  );
  assert.equal(
    validateAdmissionApplication({
      applicantName: 'Sneha',
      email: 'sneha@campus.edu',
      department: 'Computer Science',
      priorScorePercent: 25,
    }).valid,
    false
  );
});

test('validateAdminCredentialUpdate enforces current password, username syntax, and matching new password', () => {
  assert.equal(
    validateAdminCredentialUpdate({
      currentPassword: '',
      newUsername: 'mayank_admin',
      newPassword: '',
      confirmPassword: '',
    }).valid,
    false
  );
  assert.equal(
    validateAdminCredentialUpdate({
      currentPassword: 'oldpass1',
      newUsername: 'ab',
      newPassword: '',
      confirmPassword: '',
    }).valid,
    false
  );
  assert.equal(
    validateAdminCredentialUpdate({
      currentPassword: 'oldpass1',
      newUsername: 'Mayank_HOD',
      newPassword: '',
      confirmPassword: '',
    }).normalizedUsername,
    'mayank_hod'
  );
  assert.equal(
    validateAdminCredentialUpdate({
      currentPassword: 'oldpass1',
      newUsername: 'mayank',
      newPassword: 'newpassword1',
      confirmPassword: 'mismatch',
    }).valid,
    false
  );
  assert.equal(
    validateAdminCredentialUpdate({
      currentPassword: 'oldpass1',
      newUsername: 'mayank',
      newPassword: 'newpassword1',
      confirmPassword: 'newpassword1',
    }).valid,
    true
  );
});

test('validateStudentCreateInput validates required student fields and bounds', () => {
  assert.equal(
    validateStudentCreateInput({
      name: 'Priya Sharma',
      email: 'priya@campus.edu',
      rollNumber: '12500124099',
      department: 'Computer Science',
      semester: 5,
      cgpa: 8.9,
      feeBalance: 1200,
      password: 'student123',
    }).valid,
    true
  );
  assert.equal(
    validateStudentCreateInput({
      name: 'P',
      email: 'bad',
      rollNumber: '12',
      department: '',
      semester: 9,
      cgpa: 11,
      feeBalance: -5,
      password: '123',
    }).valid,
    false
  );
});


