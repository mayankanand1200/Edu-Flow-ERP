import { relations } from 'drizzle-orm';
import {
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const adminCredentials = pgTable('admin_credentials', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  displayName: text('display_name').notNull().default('Chief Administrator'),
  email: text('email').notNull().default('mayankanand1200@gmail.com'),
  passwordSalt: text('password_salt').notNull(),
  passwordHash: text('password_hash').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const portalCredentials = pgTable('portal_credentials', {
  id: serial('id').primaryKey(),
  role: text('role').notNull(),
  actorId: text('actor_id').notNull().unique(),
  displayName: text('display_name').notNull(),
  email: text('email').notNull(),
  department: text('department').notNull().default('General'),
  accountStatus: text('account_status').notNull().default('Active'),
  aliases: jsonb('aliases').$type<string[]>().notNull().default([]),
  passwordSalt: text('password_salt').notNull(),
  passwordHash: text('password_hash').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  studentId: text('student_id').notNull().unique(),
  rollNumber: text('roll_number').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  department: text('department').notNull(),
  semester: integer('semester').notNull().default(5),
  cgpa: text('cgpa').notNull().default('8.50'),
  backlogs: integer('backlogs').notNull().default(0),
  feeBalance: integer('fee_balance').notNull().default(0),
  feeStatus: text('fee_status').notNull().default('Paid'),
  enrolledCourseCodes: jsonb('enrolled_course_codes')
    .$type<string[]>()
    .notNull()
    .default([]),
  skills: jsonb('skills').$type<string[]>().notNull().default([]),
  accountStatus: text('account_status').notNull().default('Active'),
  portalPasswordSalt: text('portal_password_salt').notNull(),
  portalPasswordHash: text('portal_password_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  role: text('role').notNull().default('student'),
  rollNumber: text('roll_number').notNull().default(''),
  program: text('program').notNull().default(''),
  collegeName: text('college_name').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow(),
});

export const examApplications = pgTable('exam_applications', {
  id: serial('id').primaryKey(),
  appRef: text('app_ref').notNull().unique(),
  rollNumber: text('roll_number').notNull(),
  formCategory: text('form_category').notNull(),
  formTitle: text('form_title').notNull(),
  semester: text('semester').notNull(),
  collegeLabel: text('college_label').notNull(),
  programName: text('program_name').notNull(),
  status: text('status').notNull(),
  paymentStatus: text('payment_status').notNull(),
  feeAmount: integer('fee_amount').notNull().default(0),
  actionLabel: text('action_label').notNull().default('View'),
  notes: text('notes').notNull().default(''),
  submittedAt: timestamp('submitted_at').defaultNow(),
});

export const transactions = pgTable('transactions', {
  id: serial('id').primaryKey(),
  txRef: text('tx_ref').notNull().unique(),
  rollNumber: text('roll_number').notNull(),
  applicationId: integer('application_id').references(() => examApplications.id),
  formTitle: text('form_title').notNull(),
  amount: integer('amount').notNull(),
  paymentMethod: text('payment_method').notNull(),
  status: text('status').notNull(),
  paidAt: timestamp('paid_at').defaultNow(),
});

export const changeRequests = pgTable('change_requests', {
  id: serial('id').primaryKey(),
  reqRef: text('req_ref').notNull().unique(),
  rollNumber: text('roll_number').notNull(),
  category: text('category').notNull(),
  details: text('details').notNull(),
  status: text('status').notNull().default('Submitted'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const institutionalSnapshots = pgTable('institutional_snapshots', {
  key: text('key').primaryKey(),
  payload: jsonb('payload').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const examApplicationsRelations = relations(
  examApplications,
  ({ many }) => ({
    transactions: many(transactions),
  })
);

export const transactionsRelations = relations(transactions, ({ one }) => ({
  application: one(examApplications, {
    fields: [transactions.applicationId],
    references: [examApplications.id],
  }),
}));
