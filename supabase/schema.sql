-- Edu Flow ERP — Supabase SQL Editor Schema
-- Run this script once in your Supabase Dashboard -> SQL Editor -> New Query.
-- Once SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set in AI Studio Secrets,
-- the backend automatically seeds admin_credentials, portal_credentials, students,
-- and university portal records via the Supabase API.

-- 1. Admin Credentials Table
CREATE TABLE IF NOT EXISTS public.admin_credentials (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL DEFAULT 'Chief Administrator',
  email TEXT NOT NULL DEFAULT 'admin@campus.edu',
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Faculty & College Portal Credentials Table
CREATE TABLE IF NOT EXISTS public.portal_credentials (
  id SERIAL PRIMARY KEY,
  role TEXT NOT NULL,
  actor_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT 'General',
  account_status TEXT NOT NULL DEFAULT 'Active',
  aliases JSONB NOT NULL DEFAULT '[]'::jsonb,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.portal_credentials DROP CONSTRAINT IF EXISTS portal_credentials_role_key;
ALTER TABLE public.portal_credentials ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT 'General';
ALTER TABLE public.portal_credentials ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'Active';
CREATE UNIQUE INDEX IF NOT EXISTS portal_credentials_actor_id_unique ON public.portal_credentials(actor_id);

-- 3. Students Registry Table
CREATE TABLE IF NOT EXISTS public.students (
  id SERIAL PRIMARY KEY,
  student_id TEXT NOT NULL UNIQUE,
  roll_number TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  department TEXT NOT NULL,
  semester INTEGER NOT NULL DEFAULT 5 CHECK (semester BETWEEN 1 AND 8),
  cgpa TEXT NOT NULL DEFAULT '8.50',
  backlogs INTEGER NOT NULL DEFAULT 0 CHECK (backlogs >= 0),
  fee_balance INTEGER NOT NULL DEFAULT 0 CHECK (fee_balance >= 0),
  fee_status TEXT NOT NULL DEFAULT 'Paid' CHECK (fee_status IN ('Paid', 'Pending', 'Overdue')),
  enrolled_course_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
  skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  account_status TEXT NOT NULL DEFAULT 'Active' CHECK (account_status IN ('Active', 'Suspended')),
  portal_password_salt TEXT NOT NULL,
  portal_password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Portal Users Directory
CREATE TABLE IF NOT EXISTS public.users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'student',
  roll_number TEXT NOT NULL DEFAULT '',
  program TEXT NOT NULL DEFAULT '',
  college_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. University Exam & Enrollment Applications
CREATE TABLE IF NOT EXISTS public.exam_applications (
  id SERIAL PRIMARY KEY,
  app_ref TEXT NOT NULL UNIQUE,
  roll_number TEXT NOT NULL,
  form_category TEXT NOT NULL,
  form_title TEXT NOT NULL,
  semester TEXT NOT NULL,
  college_label TEXT NOT NULL,
  program_name TEXT NOT NULL,
  status TEXT NOT NULL,
  payment_status TEXT NOT NULL,
  fee_amount INTEGER NOT NULL DEFAULT 0,
  action_label TEXT NOT NULL DEFAULT 'View',
  notes TEXT NOT NULL DEFAULT '',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Fee & Exam Payment Transactions
CREATE TABLE IF NOT EXISTS public.transactions (
  id SERIAL PRIMARY KEY,
  tx_ref TEXT NOT NULL UNIQUE,
  roll_number TEXT NOT NULL,
  application_id INTEGER REFERENCES public.exam_applications(id) ON DELETE SET NULL,
  form_title TEXT NOT NULL,
  amount INTEGER NOT NULL,
  payment_method TEXT NOT NULL,
  status TEXT NOT NULL,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Student Profile & Exam Change Requests
CREATE TABLE IF NOT EXISTS public.change_requests (
  id SERIAL PRIMARY KEY,
  req_ref TEXT NOT NULL UNIQUE,
  roll_number TEXT NOT NULL,
  category TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Submitted',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Institutional Snapshots Store
CREATE TABLE IF NOT EXISTS public.institutional_snapshots (
  key TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_students_department ON public.students(department);
CREATE INDEX IF NOT EXISTS idx_students_account_status ON public.students(account_status);
CREATE INDEX IF NOT EXISTS idx_exam_applications_roll ON public.exam_applications(roll_number);
CREATE INDEX IF NOT EXISTS idx_transactions_roll ON public.transactions(roll_number);

-- Enable Row Level Security (All reads/writes are authenticated via backend API using SUPABASE_SERVICE_ROLE_KEY)
ALTER TABLE public.admin_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institutional_snapshots ENABLE ROW LEVEL SECURITY;

-- Refresh PostgREST schema cache so newly created tables are visible immediately via Supabase API
NOTIFY pgrst, 'reload schema';

