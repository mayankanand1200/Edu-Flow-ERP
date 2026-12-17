export type UserRole = 'student' | 'faculty' | 'admin' | 'college';

export type AgentId =
  | 'supervisor'
  | 'agent_1'
  | 'agent_2'
  | 'agent_3'
  | 'agent_4'
  | 'agent_5'
  | 'agent_6'
  | 'agent_7'
  | 'agent_8';

export interface AgentSpec {
  id: AgentId;
  code: string;
  name: string;
  shortName: string;
  layer: 'orchestrator' | 'swarm';
  capabilities: string[];
  tools: string[];
  allowedRoles: UserRole[];
  systemPrompt: string;
}

export interface ArchitectureLayer {
  id: number;
  title: string;
  subtitle: string;
  components: string[];
  responsibility: string;
}

export interface StudentRecord {
  id: string;
  rollNumber?: string;
  name: string;
  email: string;
  department: string;
  semester: number;
  enrolledCourseCodes: string[];
  skills: string[];
  backlogs: number;
  cgpa: number;
  feeBalance: number;
  feeStatus: 'Paid' | 'Pending' | 'Overdue';
  accountStatus?: 'Active' | 'Suspended';
}

export interface FacultyRecord {
  id: string;
  name: string;
  department: string;
  email: string;
  assignedCourses: string[];
  availableSlots: string[];
}

export interface CourseRecord {
  code: string;
  title: string;
  department: string;
  credits: number;
  facultyId: string;
  weeklyHours: number;
  enrolledCount: number;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  courseCode: string;
  attendedClasses: number;
  totalClasses: number;
  lastScanTimestamp: string;
  method: 'QR' | 'Biometric' | 'FacultySync';
}

export interface ExamMarkRecord {
  id: string;
  studentId: string;
  courseCode: string;
  semester: number;
  credits: number;
  internalMarks: number; // out of 40
  externalMarks: number; // out of 60
  gradePoint: number;
  letterGrade: string;
}

export interface TimetableSlot {
  id: string;
  day: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri';
  timeSlot: string;
  courseCode: string;
  facultyId: string;
  roomId: string;
  roomCapacity: number;
  studentCount: number;
  status: 'Scheduled' | 'Cancelled' | 'Rescheduled';
  notice?: string;
}

export interface LibraryBook {
  isbn: string;
  title: string;
  author: string;
  department: string;
  rfidTag: string;
  totalCopies: number;
  availableCopies: number;
  digitalSummary?: string;
}

export interface BookLoan {
  id: string;
  isbn: string;
  bookTitle: string;
  studentId: string;
  issuedAt: string;
  dueDate: string;
  returnedAt: string | null;
  finePerDay: number;
  calculatedFine: number;
  status: 'Active' | 'Overdue' | 'Returned';
}

export interface PlacementDrive {
  id: string;
  company: string;
  roleTitle: string;
  packageLpa: number;
  minCgpa: number;
  maxBacklogs: number;
  requiredSkills: string[];
  deadline: string;
  type: 'Internship' | 'Full-Time';
}

export interface DepartmentRecord {
  code: string;
  name: string;
  headName: string;
  intakeSeats: number;
  accreditedLabs: number;
  highlights: string;
}

export interface CollegeNotice {
  id: string;
  title: string;
  category: 'Academic' | 'Examination' | 'Events' | 'Admissions';
  audience: string;
  publishedAt: string;
  summary: string;
}

export interface AdmissionApplication {
  id: string;
  applicantName: string;
  email: string;
  department: string;
  priorScorePercent: number;
  status: 'Pending Review' | 'Approved' | 'Waitlisted';
  submittedAt: string;
}

export interface RagDocument {
  id: string;
  courseCode: string;
  title: string;
  docType: 'Syllabus' | 'Lecture Notes' | 'Research Paper' | 'Policy';
  allowedRoles: UserRole[];
  content: string;
  updatedAt: string;
}

export interface NotificationEvent {
  id: string;
  timestamp: string;
  sourceAgent: AgentId;
  channels: Array<'SMS' | 'Email' | 'Push'>;
  recipientRole: UserRole | 'all';
  recipientId: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorRole: UserRole;
  actorId: string;
  agentId: AgentId;
  action: string;
  targetResource: string;
  outcome: 'Allowed' | 'Denied';
  details: string;
}

export interface ToolTraceItem {
  id: string;
  agentId: AgentId;
  agentName: string;
  toolName: string;
  iamStatus: 'Allowed' | 'Denied';
  input: Record<string, unknown>;
  output: unknown;
  durationMs: number;
}

export interface SwarmExecutionResponse {
  executionId: string;
  role: UserRole;
  actorId: string;
  prompt: string;
  modelUsed?: string;
  routedAgents: AgentId[];
  busMessages: Array<{
    from: AgentId;
    to: AgentId;
    summary: string;
    timestamp: string;
  }>;
  toolTraces: ToolTraceItem[];
  triggeredNotifications: NotificationEvent[];
  synthesizedAnswer: string;
  createdAt: string;
}

export interface InstitutionalSnapshot {
  students: StudentRecord[];
  faculty: FacultyRecord[];
  courses: CourseRecord[];
  attendance: AttendanceRecord[];
  examMarks: ExamMarkRecord[];
  timetable: TimetableSlot[];
  books: LibraryBook[];
  loans: BookLoan[];
  placementDrives: PlacementDrive[];
  departments: DepartmentRecord[];
  collegeNotices: CollegeNotice[];
  admissions: AdmissionApplication[];
  ragDocuments: RagDocument[];
  notifications: NotificationEvent[];
  auditLogs: AuditLogEntry[];
}
