import type { SupabaseClient } from '@supabase/supabase-js';
import { createInitialInstitutionalData } from '../core/blueprintData.ts';
import type { InstitutionalSnapshot, StudentRecord } from '../core/types.ts';
import { hashPassword, verifyPassword } from '../lib/serverAuth.ts';
import { getSupabaseClient } from './supabaseClient.ts';

export interface AdminAccountSummary {
  id: number;
  username: string;
  displayName: string;
  email: string;
  updatedAt: string | null;
}

export interface PortalRoleSummary {
  id: number;
  role: 'faculty' | 'college';
  actorId: string;
  displayName: string;
  email: string;
  department: string;
  accountStatus: 'Active' | 'Suspended';
  aliases: string[];
  updatedAt: string | null;
}

interface SupabaseStudentRow {
  id: number;
  student_id: string;
  roll_number: string;
  name: string;
  email: string;
  department: string;
  semester: number;
  cgpa: string;
  backlogs: number;
  fee_balance: number;
  fee_status: string;
  enrolled_course_codes: string[];
  skills: string[];
  account_status: string;
  portal_password_salt: string;
  portal_password_hash: string;
  created_at?: string | null;
}

interface SupabaseAdminRow {
  id: number;
  username: string;
  display_name: string;
  email: string;
  password_salt: string;
  password_hash: string;
  updated_at?: string | null;
}

interface SupabasePortalRow {
  id: number;
  role: string;
  actor_id: string;
  display_name: string;
  email: string;
  department?: string;
  account_status?: string;
  aliases: string[];
  password_salt: string;
  password_hash: string;
  updated_at?: string | null;
}

function mapStudentRow(row: SupabaseStudentRow): StudentRecord {
  const numericCgpa = Number(row.cgpa);
  return {
    id: row.student_id,
    rollNumber: row.roll_number,
    name: row.name,
    email: row.email,
    department: row.department,
    semester: row.semester,
    enrolledCourseCodes: Array.isArray(row.enrolled_course_codes)
      ? row.enrolled_course_codes
      : [],
    skills: Array.isArray(row.skills) ? row.skills : [],
    backlogs: row.backlogs,
    cgpa: Number.isFinite(numericCgpa) ? numericCgpa : 0,
    feeBalance: row.fee_balance,
    feeStatus:
      row.fee_status === 'Pending' || row.fee_status === 'Overdue'
        ? row.fee_status
        : 'Paid',
    accountStatus: row.account_status === 'Suspended' ? 'Suspended' : 'Active',
  };
}

function mapExamApp(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    appRef: String(row.app_ref ?? ''),
    rollNumber: String(row.roll_number ?? ''),
    formCategory: String(row.form_category ?? ''),
    formTitle: String(row.form_title ?? ''),
    semester: String(row.semester ?? ''),
    collegeLabel: String(row.college_label ?? ''),
    programName: String(row.program_name ?? ''),
    status: String(row.status ?? ''),
    paymentStatus: String(row.payment_status ?? ''),
    feeAmount: Number(row.fee_amount ?? 0),
    actionLabel: String(row.action_label ?? 'View'),
    notes: String(row.notes ?? ''),
    submittedAt: row.submitted_at ? String(row.submitted_at) : null,
  };
}

function mapTransaction(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    txRef: String(row.tx_ref ?? ''),
    rollNumber: String(row.roll_number ?? ''),
    applicationId:
      row.application_id !== null && row.application_id !== undefined
        ? Number(row.application_id)
        : null,
    formTitle: String(row.form_title ?? ''),
    amount: Number(row.amount ?? 0),
    paymentMethod: String(row.payment_method ?? ''),
    status: String(row.status ?? ''),
    paidAt: row.paid_at ? String(row.paid_at) : null,
  };
}

function mapChangeRequest(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    reqRef: String(row.req_ref ?? ''),
    rollNumber: String(row.roll_number ?? ''),
    category: String(row.category ?? ''),
    details: String(row.details ?? ''),
    status: String(row.status ?? 'Submitted'),
    createdAt: row.created_at ? String(row.created_at) : null,
  };
}

export class SupabaseSchemaError extends Error {
  constructor(context: string, detail: string) {
    super(`Supabase schema missing or outdated (${context}): ${detail}`);
    this.name = 'SupabaseSchemaError';
  }
}

export function isSupabaseSchemaError(err: unknown): boolean {
  if (err instanceof SupabaseSchemaError) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /Could not find the table|Could not find the .* column|schema cache|PGRST205|PGRST204|does not exist|42P01|42703/i.test(
    msg
  );
}

function assertNoSupabaseError(
  error: { message: string; code?: string } | null,
  context: string
) {
  if (error) {
    const combined = `${error.code ?? ''} ${error.message}`;
    if (isSupabaseSchemaError(new Error(combined))) {
      throw new SupabaseSchemaError(context, error.message);
    }
    console.error(`Supabase API error (${context}):`, error.message);
    throw new Error(`Supabase API error (${context}): ${error.message}`);
  }
}

export function matchesEnvAdminCredentials(
  identifier: string,
  password: string
): AdminAccountSummary | null {
  const envUser = process.env.ADMIN_PORTAL_USERNAME?.trim();
  const envPass = process.env.ADMIN_PORTAL_PASSCODE?.trim();
  if (!envUser || !envPass) return null;

  const norm = identifier.trim().toLowerCase();
  if (norm !== envUser.toLowerCase() || password !== envPass) {
    return null;
  }

  return {
    id: 1,
    username: envUser,
    displayName: `Chief Administrator · ${envUser}`,
    email: 'admin@campus.edu',
    updatedAt: new Date().toISOString(),
  };
}

export async function sbEnsureDefaultAdminSeeded(
  client: SupabaseClient = getSupabaseClient()
): Promise<AdminAccountSummary> {
  const { data: existing, error } = await client
    .from('admin_credentials')
    .select('*')
    .order('id', { ascending: true });

  assertNoSupabaseError(error, 'admin_credentials select');

  const rows = (existing ?? []) as SupabaseAdminRow[];
  if (rows.length > 0) {
    const adminRow = rows.find((r) => r.username.toLowerCase() === 'admin');
    const legacyMayankRow =
      !adminRow && rows.find((r) => r.username.toLowerCase() === 'mayank');

    if (legacyMayankRow) {
      const cred = hashPassword('Admin@123');
      const { data: migrated, error: migErr } = await client
        .from('admin_credentials')
        .update({
          username: 'admin',
          display_name: 'Chief Administrator · Admin',
          email: 'admin@campus.edu',
          password_salt: cred.salt,
          password_hash: cred.hash,
          updated_at: new Date().toISOString(),
        })
        .eq('id', legacyMayankRow.id)
        .select('*');
      assertNoSupabaseError(migErr, 'admin_credentials legacy migrate');
      const row = (migrated?.[0] as SupabaseAdminRow | undefined) ?? legacyMayankRow;
      return {
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        email: row.email,
        updatedAt: row.updated_at ?? null,
      };
    }

    if (
      adminRow &&
      (verifyPassword('Admin@1234', adminRow.password_salt, adminRow.password_hash) ||
        verifyPassword('eduflow-admin-2026', adminRow.password_salt, adminRow.password_hash))
    ) {
      const cred = hashPassword('Admin@123');
      const { data: upgraded, error: upgErr } = await client
        .from('admin_credentials')
        .update({
          password_salt: cred.salt,
          password_hash: cred.hash,
          updated_at: new Date().toISOString(),
        })
        .eq('id', adminRow.id)
        .select('*');
      assertNoSupabaseError(upgErr, 'admin_credentials password upgrade');
      const row = (upgraded?.[0] as SupabaseAdminRow | undefined) ?? adminRow;
      return {
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        email: row.email,
        updatedAt: row.updated_at ?? null,
      };
    }

    const row = adminRow ?? rows[0];
    return {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      email: row.email,
      updatedAt: row.updated_at ?? null,
    };
  }

  const defaultUsername = 'admin';
  const defaultPassword = 'Admin@123';
  const cred = hashPassword(defaultPassword);

  const { data: inserted, error: insertError } = await client
    .from('admin_credentials')
    .upsert(
      {
        username: defaultUsername,
        display_name: 'Chief Administrator · Admin',
        email: 'admin@campus.edu',
        password_salt: cred.salt,
        password_hash: cred.hash,
      },
      { onConflict: 'username', ignoreDuplicates: true }
    )
    .select('*');

  assertNoSupabaseError(insertError, 'admin_credentials upsert');

  let row = (inserted?.[0] as SupabaseAdminRow | undefined) ?? undefined;
  if (!row) {
    const { data: refetched, error: refetchErr } = await client
      .from('admin_credentials')
      .select('*')
      .order('id', { ascending: true })
      .limit(1);
    assertNoSupabaseError(refetchErr, 'admin_credentials refetch');
    row = refetched?.[0] as SupabaseAdminRow;
  }

  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    email: row.email,
    updatedAt: row.updated_at ?? null,
  };
}

export async function sbAuthenticateAdmin(
  identifier: string,
  password: string,
  client: SupabaseClient = getSupabaseClient()
): Promise<{ authenticated: boolean; account?: AdminAccountSummary }> {
  await sbEnsureDefaultAdminSeeded(client);
  const normalized = identifier.trim().toLowerCase();
  if (!normalized || !password) return { authenticated: false };

  const { data: rows, error } = await client
    .from('admin_credentials')
    .select('*')
    .order('id', { ascending: true });

  assertNoSupabaseError(error, 'admin_credentials auth query');

  const matched = ((rows ?? []) as SupabaseAdminRow[]).find(
    (row) =>
      row.username.toLowerCase() === normalized ||
      row.email.toLowerCase() === normalized ||
      normalized === 'adm-001'
  );

  if (
    matched &&
    verifyPassword(password, matched.password_salt, matched.password_hash)
  ) {
    return {
      authenticated: true,
      account: {
        id: matched.id,
        username: matched.username,
        displayName: matched.display_name,
        email: matched.email,
        updatedAt: matched.updated_at ?? null,
      },
    };
  }

  const envMatch = matchesEnvAdminCredentials(identifier, password);
  if (envMatch) {
    return { authenticated: true, account: envMatch };
  }

  return { authenticated: false };
}

export async function sbFindAdminByIdentifier(
  identifier: string,
  client: SupabaseClient = getSupabaseClient()
): Promise<AdminAccountSummary | null> {
  await sbEnsureDefaultAdminSeeded(client);
  const normalized = identifier.trim().toLowerCase();
  if (!normalized) return null;

  const { data: rows, error } = await client
    .from('admin_credentials')
    .select('*')
    .order('id', { ascending: true });

  assertNoSupabaseError(error, 'admin_credentials find');

  const matched = ((rows ?? []) as SupabaseAdminRow[]).find(
    (row) =>
      row.username.toLowerCase() === normalized ||
      row.email.toLowerCase() === normalized ||
      normalized === 'adm-001'
  );

  if (!matched) return null;
  return {
    id: matched.id,
    username: matched.username,
    displayName: matched.display_name,
    email: matched.email,
    updatedAt: matched.updated_at ?? null,
  };
}

export async function sbResetAdminPassword(
  newPassword: string,
  client: SupabaseClient = getSupabaseClient()
): Promise<AdminAccountSummary> {
  const current = await sbEnsureDefaultAdminSeeded(client);
  const cred = hashPassword(newPassword);
  const { data: updated, error } = await client
    .from('admin_credentials')
    .update({
      password_salt: cred.salt,
      password_hash: cred.hash,
      updated_at: new Date().toISOString(),
    })
    .eq('id', current.id)
    .select('*');

  assertNoSupabaseError(error, 'admin_credentials reset');
  const row = updated![0] as SupabaseAdminRow;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    email: row.email,
    updatedAt: row.updated_at ?? null,
  };
}

export async function sbUpdateAdminCredentials(
  input: {
    currentPassword: string;
    newUsername: string;
    newPassword?: string;
  },
  client: SupabaseClient = getSupabaseClient()
): Promise<
  { ok: true; account: AdminAccountSummary } | { ok: false; error: string }
> {
  await sbEnsureDefaultAdminSeeded(client);
  const { data: rows, error } = await client
    .from('admin_credentials')
    .select('*')
    .order('id', { ascending: true })
    .limit(1);

  assertNoSupabaseError(error, 'admin_credentials update read');
  const current = rows?.[0] as SupabaseAdminRow | undefined;
  if (!current) {
    return { ok: false, error: 'Admin account record not found.' };
  }

  const currentValid = verifyPassword(
    input.currentPassword,
    current.password_salt,
    current.password_hash
  );
  if (!currentValid) {
    return { ok: false, error: 'Current admin password is incorrect.' };
  }

  const cleanUsername = input.newUsername.trim().toLowerCase();
  const nextCred =
    input.newPassword && input.newPassword.trim().length > 0
      ? hashPassword(input.newPassword)
      : null;

  const { data: updated, error: updErr } = await client
    .from('admin_credentials')
    .update({
      username: cleanUsername,
      ...(nextCred
        ? { password_salt: nextCred.salt, password_hash: nextCred.hash }
        : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('id', current.id)
    .select('*');

  assertNoSupabaseError(updErr, 'admin_credentials update write');
  const row = updated![0] as SupabaseAdminRow;
  return {
    ok: true,
    account: {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      email: row.email,
      updatedAt: row.updated_at ?? null,
    },
  };
}

export async function sbEnsurePortalAccountsSeeded(
  client: SupabaseClient = getSupabaseClient()
): Promise<void> {
  const { data: existing, error } = await client
    .from('portal_credentials')
    .select('id')
    .limit(1);

  assertNoSupabaseError(error, 'portal_credentials check');
  if (existing && existing.length > 0) return;

  const facultyCred = hashPassword(
    process.env.FACULTY_PORTAL_PASSCODE ?? 'eduflow-faculty-2026'
  );
  const collegeCred = hashPassword(
    process.env.COLLEGE_PORTAL_PASSCODE ?? 'eduflow-college-2026'
  );

  const { error: upsertErr } = await client
    .from('portal_credentials')
    .upsert(
      [
        {
          role: 'faculty',
          actor_id: 'FAC-101',
          display_name: 'Bidisha Roy · Faculty Software',
          email: 'bidisha.roy@campus.edu',
          department: 'Computer Science',
          account_status: 'Active',
          aliases: ['fac-101', 'bidisha.roy@campus.edu'],
          password_salt: facultyCred.salt,
          password_hash: facultyCred.hash,
        },
        {
          role: 'college',
          actor_id: 'COL-201',
          display_name: 'Dr. Arjun Deshmukh · Dean of College Affairs',
          email: 'college@campus.edu',
          department: 'College Administration',
          account_status: 'Active',
          aliases: ['col-201', 'college@campus.edu'],
          password_salt: collegeCred.salt,
          password_hash: collegeCred.hash,
        },
      ],
      { onConflict: 'actor_id', ignoreDuplicates: true }
    );

  assertNoSupabaseError(upsertErr, 'portal_credentials seed');
}

function mapSupabasePortalRow(row: SupabasePortalRow): PortalRoleSummary {
  const role = row.role === 'college' ? 'college' : 'faculty';
  return {
    id: row.id,
    role,
    actorId: row.actor_id,
    displayName: row.display_name,
    email: row.email,
    department: row.department ?? 'General',
    accountStatus: row.account_status === 'Suspended' ? 'Suspended' : 'Active',
    aliases: Array.isArray(row.aliases) ? row.aliases : [],
    updatedAt: row.updated_at ?? null,
  };
}

export async function sbListPortalAccounts(
  role?: 'faculty' | 'college',
  client: SupabaseClient = getSupabaseClient()
): Promise<PortalRoleSummary[]> {
  await sbEnsurePortalAccountsSeeded(client);
  let query = client.from('portal_credentials').select('*').order('id', { ascending: true });
  if (role) {
    query = query.eq('role', role);
  }
  const { data, error } = await query;
  assertNoSupabaseError(error, 'portal_credentials list');
  return ((data ?? []) as SupabasePortalRow[]).map(mapSupabasePortalRow);
}

export async function sbCreatePortalAccount(
  input: {
    role: 'faculty' | 'college';
    actorId: string;
    displayName: string;
    email: string;
    department: string;
    password: string;
  },
  client: SupabaseClient = getSupabaseClient()
): Promise<{ ok: true; account: PortalRoleSummary } | { ok: false; error: string }> {
  await sbEnsurePortalAccountsSeeded(client);
  const cleanActorId = input.actorId.trim().toUpperCase();
  const cleanEmail = input.email.trim().toLowerCase();

  const { data: existing, error: dupErr } = await client
    .from('portal_credentials')
    .select('id,actor_id,email');
  assertNoSupabaseError(dupErr, 'portal_credentials duplicate check');

  const conflict = ((existing ?? []) as Array<{ actor_id: string; email: string }>).some(
    (row) =>
      row.actor_id.toLowerCase() === cleanActorId.toLowerCase() ||
      row.email.toLowerCase() === cleanEmail
  );
  if (conflict) {
    return {
      ok: false,
      error: 'A portal account with this ID or email already exists.',
    };
  }

  const cred = hashPassword(input.password);
  const { data: inserted, error: insertErr } = await client
    .from('portal_credentials')
    .insert({
      role: input.role,
      actor_id: cleanActorId,
      display_name: input.displayName.trim(),
      email: cleanEmail,
      department: input.department.trim(),
      account_status: 'Active',
      aliases: [cleanActorId.toLowerCase(), cleanEmail],
      password_salt: cred.salt,
      password_hash: cred.hash,
    })
    .select('*');

  assertNoSupabaseError(insertErr, 'portal_credentials insert');
  return {
    ok: true,
    account: mapSupabasePortalRow(inserted![0] as SupabasePortalRow),
  };
}

export async function sbUpdatePortalAccount(
  actorIdOrEmail: string,
  updates: {
    displayName?: string;
    email?: string;
    department?: string;
    accountStatus?: 'Active' | 'Suspended';
    newPassword?: string;
  },
  client: SupabaseClient = getSupabaseClient()
): Promise<{ ok: true; account: PortalRoleSummary } | { ok: false; error: string }> {
  await sbEnsurePortalAccountsSeeded(client);
  const norm = actorIdOrEmail.trim().toLowerCase();
  const { data: rows, error: findErr } = await client
    .from('portal_credentials')
    .select('*');
  assertNoSupabaseError(findErr, 'portal_credentials lookup');

  const row = ((rows ?? []) as SupabasePortalRow[]).find(
    (item) =>
      item.actor_id.toLowerCase() === norm || item.email.toLowerCase() === norm
  );
  if (!row) {
    return { ok: false, error: 'Portal account not found in Supabase.' };
  }

  const nextEmail = updates.email?.trim().toLowerCase() || row.email;
  const passwordUpdate =
    updates.newPassword && updates.newPassword.trim().length >= 6
      ? hashPassword(updates.newPassword.trim())
      : null;

  const existingAliases = Array.isArray(row.aliases) ? row.aliases : [];
  const nextAliases = Array.from(
    new Set([row.actor_id.toLowerCase(), nextEmail, ...existingAliases])
  );

  const { data: updated, error: updErr } = await client
    .from('portal_credentials')
    .update({
      display_name: updates.displayName?.trim() || row.display_name,
      email: nextEmail,
      department: updates.department?.trim() || row.department || 'General',
      account_status:
        updates.accountStatus === 'Suspended' || updates.accountStatus === 'Active'
          ? updates.accountStatus
          : row.account_status || 'Active',
      aliases: nextAliases,
      ...(passwordUpdate
        ? {
            password_salt: passwordUpdate.salt,
            password_hash: passwordUpdate.hash,
          }
        : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('id', row.id)
    .select('*');

  assertNoSupabaseError(updErr, 'portal_credentials update');
  return {
    ok: true,
    account: mapSupabasePortalRow(updated![0] as SupabasePortalRow),
  };
}

export async function sbDeletePortalAccount(
  actorId: string,
  client: SupabaseClient = getSupabaseClient()
): Promise<PortalRoleSummary | null> {
  await sbEnsurePortalAccountsSeeded(client);
  const norm = actorId.trim().toLowerCase();
  const { data: rows, error: findErr } = await client
    .from('portal_credentials')
    .select('*');
  assertNoSupabaseError(findErr, 'portal_credentials delete lookup');

  const row = ((rows ?? []) as SupabasePortalRow[]).find(
    (item) => item.actor_id.toLowerCase() === norm
  );
  if (!row) return null;

  const { error: delErr } = await client
    .from('portal_credentials')
    .delete()
    .eq('id', row.id);
  assertNoSupabaseError(delErr, 'portal_credentials delete');
  return mapSupabasePortalRow(row);
}

export async function sbAuthenticatePortalRoleAccount(
  role: 'faculty' | 'college',
  identifier: string,
  password: string,
  client: SupabaseClient = getSupabaseClient()
): Promise<{ authenticated: boolean; suspended?: boolean; account?: PortalRoleSummary }> {
  await sbEnsurePortalAccountsSeeded(client);
  const normalized = identifier.trim().toLowerCase();
  if (!normalized || !password) return { authenticated: false };

  const { data: rows, error } = await client
    .from('portal_credentials')
    .select('*')
    .eq('role', role);

  assertNoSupabaseError(error, 'portal_credentials auth');
  const row = ((rows ?? []) as SupabasePortalRow[]).find((item) => {
    const aliases = Array.isArray(item.aliases)
      ? item.aliases.map((a) => String(a).toLowerCase())
      : [];
    return (
      item.actor_id.toLowerCase() === normalized ||
      item.email.toLowerCase() === normalized ||
      aliases.includes(normalized)
    );
  });
  if (!row) return { authenticated: false };
  if (row.account_status === 'Suspended') {
    return { authenticated: false, suspended: true, account: mapSupabasePortalRow(row) };
  }

  const ok = verifyPassword(password, row.password_salt, row.password_hash);
  if (!ok) return { authenticated: false };

  return {
    authenticated: true,
    account: mapSupabasePortalRow(row),
  };
}

export async function sbFindPortalRoleAccount(
  role: 'faculty' | 'college',
  identifier: string,
  client: SupabaseClient = getSupabaseClient()
): Promise<PortalRoleSummary | null> {
  await sbEnsurePortalAccountsSeeded(client);
  const normalized = identifier.trim().toLowerCase();
  if (!normalized) return null;

  const { data: rows, error } = await client
    .from('portal_credentials')
    .select('*')
    .eq('role', role);

  assertNoSupabaseError(error, 'portal_credentials find');
  const row = ((rows ?? []) as SupabasePortalRow[]).find((item) => {
    const aliases = Array.isArray(item.aliases)
      ? item.aliases.map((a) => String(a).toLowerCase())
      : [];
    return (
      item.actor_id.toLowerCase() === normalized ||
      item.email.toLowerCase() === normalized ||
      aliases.includes(normalized)
    );
  });

  return row ? mapSupabasePortalRow(row) : null;
}

export async function sbResetPortalRolePassword(
  role: 'faculty' | 'college',
  identifier: string,
  newPassword: string,
  client: SupabaseClient = getSupabaseClient()
): Promise<PortalRoleSummary | null> {
  const target = await sbFindPortalRoleAccount(role, identifier, client);
  if (!target) return null;
  const cred = hashPassword(newPassword);
  const { data: updated, error } = await client
    .from('portal_credentials')
    .update({
      password_salt: cred.salt,
      password_hash: cred.hash,
      updated_at: new Date().toISOString(),
    })
    .eq('id', target.id)
    .select('*');

  assertNoSupabaseError(error, 'portal_credentials reset');
  const row = updated?.[0] as SupabasePortalRow | undefined;
  return row ? mapSupabasePortalRow(row) : null;
}

export async function sbEnsureStudentsSeeded(
  client: SupabaseClient = getSupabaseClient()
): Promise<void> {
  const { data: existing, error } = await client
    .from('students')
    .select('id')
    .limit(1);

  assertNoSupabaseError(error, 'students seed check');
  if (existing && existing.length > 0) return;

  const defaultPass =
    process.env.STUDENT_PORTAL_PASSCODE?.trim() || 'eduflow-student-2026';
  const initial = createInitialInstitutionalData().students;
  const rollByStudentId: Record<string, string> = {
    'STU-2026-001': '12500124041',
    'STU-2026-002': '12500124043',
    'STU-2026-003': '12500124044',
    'STU-2026-004': '12500124045',
  };

  const rows = [
    ...initial.map((st, idx) => {
      const cred = hashPassword(defaultPass);
      return {
        student_id: st.id,
        roll_number: rollByStudentId[st.id] ?? `1250012405${idx}`,
        name: st.name,
        email: st.email.toLowerCase(),
        department: st.department,
        semester: st.semester,
        cgpa: st.cgpa.toFixed(2),
        backlogs: st.backlogs,
        fee_balance: st.feeBalance,
        fee_status: st.feeStatus,
        enrolled_course_codes: st.enrolledCourseCodes,
        skills: st.skills,
        account_status: 'Active',
        portal_password_salt: cred.salt,
        portal_password_hash: cred.hash,
      };
    }),
    (() => {
      const cred = hashPassword(defaultPass);
      return {
        student_id: 'STU-2026-005',
        roll_number: '12500124042',
        name: 'MAYANK ANAND',
        email: 'mayankanand1200@gmail.com',
        department: 'Computer Science',
        semester: 5,
        cgpa: '8.75',
        backlogs: 0,
        fee_balance: 0,
        fee_status: 'Paid',
        enrolled_course_codes: ['CS601', 'CS602', 'CS603', 'MA601'],
        skills: ['TypeScript', 'React', 'PostgreSQL', 'Distributed Systems'],
        account_status: 'Active',
        portal_password_salt: cred.salt,
        portal_password_hash: cred.hash,
      };
    })(),
  ];

  const { error: upsertErr } = await client
    .from('students')
    .upsert(rows, { onConflict: 'student_id', ignoreDuplicates: true });

  assertNoSupabaseError(upsertErr, 'students seed upsert');
}

export async function sbListStudents(
  client: SupabaseClient = getSupabaseClient()
): Promise<StudentRecord[]> {
  await sbEnsureStudentsSeeded(client);
  const { data: rows, error } = await client
    .from('students')
    .select('*')
    .order('id', { ascending: true });

  assertNoSupabaseError(error, 'students list');
  return ((rows ?? []) as SupabaseStudentRow[]).map(mapStudentRow);
}

export async function sbFindStudentRowByIdentifier(
  identifier: string,
  client: SupabaseClient = getSupabaseClient()
): Promise<SupabaseStudentRow | null> {
  await sbEnsureStudentsSeeded(client);
  const norm = identifier.trim().toLowerCase();
  if (!norm) return null;

  const { data: rows, error } = await client
    .from('students')
    .select('*')
    .order('id', { ascending: true });

  assertNoSupabaseError(error, 'students lookup');
  const found = ((rows ?? []) as SupabaseStudentRow[]).find(
    (r) =>
      r.student_id.toLowerCase() === norm ||
      r.roll_number.toLowerCase() === norm ||
      r.email.toLowerCase() === norm
  );
  return found ?? null;
}

export async function sbFindStudentByIdentifier(
  identifier: string,
  client: SupabaseClient = getSupabaseClient()
): Promise<StudentRecord | null> {
  const row = await sbFindStudentRowByIdentifier(identifier, client);
  return row ? mapStudentRow(row) : null;
}

export async function sbAuthenticateStudent(
  identifier: string,
  password: string,
  client: SupabaseClient = getSupabaseClient()
): Promise<{
  authenticated: boolean;
  suspended?: boolean;
  student?: StudentRecord;
}> {
  if (!identifier.trim() || !password) return { authenticated: false };
  const row = await sbFindStudentRowByIdentifier(identifier, client);
  if (!row) return { authenticated: false };

  if (row.account_status === 'Suspended') {
    return {
      authenticated: false,
      suspended: true,
      student: mapStudentRow(row),
    };
  }

  const ok = verifyPassword(
    password,
    row.portal_password_salt,
    row.portal_password_hash
  );
  if (!ok) return { authenticated: false };

  return { authenticated: true, student: mapStudentRow(row) };
}

export async function sbResetStudentPassword(
  identifier: string,
  newPassword: string,
  client: SupabaseClient = getSupabaseClient()
): Promise<StudentRecord | null> {
  const row = await sbFindStudentRowByIdentifier(identifier, client);
  if (!row) return null;

  const cred = hashPassword(newPassword);
  const { data: updated, error } = await client
    .from('students')
    .update({
      portal_password_salt: cred.salt,
      portal_password_hash: cred.hash,
    })
    .eq('id', row.id)
    .select('*');

  assertNoSupabaseError(error, 'students reset password');
  return updated?.[0] ? mapStudentRow(updated[0] as SupabaseStudentRow) : null;
}

export async function sbCreateStudent(
  input: {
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
  },
  client: SupabaseClient = getSupabaseClient()
): Promise<{ ok: true; student: StudentRecord } | { ok: false; error: string }> {
  await sbEnsureStudentsSeeded(client);
  const cleanRoll = input.rollNumber.trim();
  const cleanEmail = input.email.trim().toLowerCase();

  const { data: existing, error: dupErr } = await client
    .from('students')
    .select('id, student_id, roll_number, email');

  assertNoSupabaseError(dupErr, 'students duplicate check');
  const existingRows = (existing ?? []) as Array<{
    id: number;
    student_id: string;
    roll_number: string;
    email: string;
  }>;

  if (
    existingRows.some(
      (r) =>
        r.roll_number.toLowerCase() === cleanRoll.toLowerCase() ||
        r.email.toLowerCase() === cleanEmail
    )
  ) {
    return {
      ok: false,
      error: 'A student with this roll number or email already exists.',
    };
  }

  let maxSeq = 5;
  for (const row of existingRows) {
    const m = row.student_id.match(/(\d+)$/);
    if (m) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && val > maxSeq) maxSeq = val;
    }
  }
  const studentId = `STU-2026-${String(maxSeq + 1).padStart(3, '0')}`;
  const cred = hashPassword(input.password);
  const balance = Math.max(0, Math.round(input.feeBalance));
  const feeStatus = balance > 0 ? 'Pending' : 'Paid';
  const defaultCourses =
    input.enrolledCourseCodes && input.enrolledCourseCodes.length > 0
      ? input.enrolledCourseCodes
      : input.department.toLowerCase().includes('electronics')
        ? ['EC601']
        : ['CS601', 'CS602'];
  const defaultSkills =
    input.skills && input.skills.length > 0
      ? input.skills
      : ['Problem Solving', 'Git', 'SQL'];

  const { data: inserted, error: insertErr } = await client
    .from('students')
    .insert({
      student_id: studentId,
      roll_number: cleanRoll,
      name: input.name.trim(),
      email: cleanEmail,
      department: input.department.trim(),
      semester: input.semester,
      cgpa: input.cgpa.toFixed(2),
      backlogs: Math.max(0, Math.round(input.backlogs ?? 0)),
      fee_balance: balance,
      fee_status: feeStatus,
      enrolled_course_codes: defaultCourses,
      skills: defaultSkills,
      account_status: 'Active',
      portal_password_salt: cred.salt,
      portal_password_hash: cred.hash,
    })
    .select('*');

  assertNoSupabaseError(insertErr, 'students insert');
  return {
    ok: true,
    student: mapStudentRow(inserted![0] as SupabaseStudentRow),
  };
}

export async function sbUpdateStudent(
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
  },
  client: SupabaseClient = getSupabaseClient()
): Promise<{ ok: true; student: StudentRecord } | { ok: false; error: string }> {
  const row = await sbFindStudentRowByIdentifier(idOrRoll, client);
  if (!row) {
    return { ok: false, error: 'Student record not found in Supabase.' };
  }

  const nextBalance =
    typeof updates.feeBalance === 'number'
      ? Math.max(0, Math.round(updates.feeBalance))
      : row.fee_balance;
  const nextFeeStatus =
    updates.feeStatus ??
    (typeof updates.feeBalance === 'number'
      ? nextBalance === 0
        ? 'Paid'
        : row.fee_status === 'Overdue'
          ? 'Overdue'
          : 'Pending'
      : row.fee_status);

  const passwordUpdate =
    updates.newPassword && updates.newPassword.trim().length >= 6
      ? hashPassword(updates.newPassword.trim())
      : null;

  const { data: updated, error } = await client
    .from('students')
    .update({
      name: updates.name?.trim() || row.name,
      email: updates.email?.trim().toLowerCase() || row.email,
      roll_number: updates.rollNumber?.trim() || row.roll_number,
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
          ? updates.cgpa.toFixed(2)
          : row.cgpa,
      backlogs:
        typeof updates.backlogs === 'number' && updates.backlogs >= 0
          ? Math.round(updates.backlogs)
          : row.backlogs,
      fee_balance: nextBalance,
      fee_status: nextFeeStatus,
      account_status:
        updates.accountStatus === 'Suspended' || updates.accountStatus === 'Active'
          ? updates.accountStatus
          : row.account_status,
      ...(passwordUpdate
        ? {
            portal_password_salt: passwordUpdate.salt,
            portal_password_hash: passwordUpdate.hash,
          }
        : {}),
    })
    .eq('id', row.id)
    .select('*');

  if (error) {
    return {
      ok: false,
      error: `Could not update student (${error.message}).`,
    };
  }

  return {
    ok: true,
    student: mapStudentRow(updated![0] as SupabaseStudentRow),
  };
}

export async function sbDeleteStudent(
  idOrRoll: string,
  client: SupabaseClient = getSupabaseClient()
): Promise<StudentRecord | null> {
  const row = await sbFindStudentRowByIdentifier(idOrRoll, client);
  if (!row) return null;

  const { error } = await client.from('students').delete().eq('id', row.id);
  assertNoSupabaseError(error, 'students delete');
  return mapStudentRow(row);
}

export async function sbGetOrCreateUser(
  params: {
    uid: string;
    email: string;
    displayName?: string;
    role?: string;
    rollNumber?: string;
    program?: string;
    collegeName?: string;
  },
  client: SupabaseClient = getSupabaseClient()
) {
  const { data, error } = await client
    .from('users')
    .upsert(
      {
        uid: params.uid,
        email: params.email,
        display_name: params.displayName ?? '',
        role: params.role ?? 'student',
        roll_number: params.rollNumber ?? '',
        program: params.program ?? '',
        college_name: params.collegeName ?? '',
      },
      { onConflict: 'uid' }
    )
    .select('*');

  assertNoSupabaseError(error, 'users upsert');
  return data?.[0] ?? null;
}

export async function sbEnsureUniversityPortalSeeded(
  rollNumber: string,
  client: SupabaseClient = getSupabaseClient()
) {
  const { data: existingApps, error: checkErr } = await client
    .from('exam_applications')
    .select('id')
    .eq('roll_number', rollNumber)
    .limit(1);

  assertNoSupabaseError(checkErr, 'exam_applications check');
  if (existingApps && existingApps.length > 0) return;

  const { data: seededApps, error: appInsertErr } = await client
    .from('exam_applications')
    .upsert(
      [
        {
          app_ref: `APP-${rollNumber}-01`,
          roll_number: rollNumber,
          form_category: 'Examform',
          form_title: 'Examform',
          semester: 'Fifth Semester (5th Sem)',
          college_label: '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY',
          program_name:
            '(001) Bachelor of Technology in Computer Science & Engineering',
          status: 'In progress',
          payment_status: 'Pending',
          fee_amount: 1400,
          action_label: 'Closed',
          notes: 'Regular 5th Semester Theory & Sessional Examination Registration',
        },
        {
          app_ref: `APP-${rollNumber}-02`,
          roll_number: rollNumber,
          form_category: 'Backlog Form',
          form_title: 'Backlog Form',
          semester: 'Third Semester (3rd Sem)',
          college_label: '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY',
          program_name:
            '(001) Bachelor of Technology in Computer Science & Engineering',
          status: 'Completed',
          payment_status: 'Paid',
          fee_amount: 1000,
          action_label: 'View',
          notes: 'Verified by Departmental Examination Cell',
        },
        {
          app_ref: `APP-${rollNumber}-03`,
          roll_number: rollNumber,
          form_category: 'Backlog Enrollment Form',
          form_title: 'Backlog Enrollment Form',
          semester: 'Third Semester (3rd Sem)',
          college_label: '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY',
          program_name:
            '(001) Bachelor of Technology in Computer Science & Engineering',
          status: 'Completed',
          payment_status: 'Unpaid',
          fee_amount: 1200,
          action_label: 'View',
          notes: 'Pending backlog examination fee payment confirmation',
        },
        {
          app_ref: `APP-${rollNumber}-04`,
          roll_number: rollNumber,
          form_category: 'Enrollmentform',
          form_title: 'Enrollmentform',
          semester: 'Fifth Semester (5th Sem)',
          college_label: '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY',
          program_name:
            '(001) Bachelor of Technology in Computer Science & Engineering',
          status: 'Completed',
          payment_status: 'Paid',
          fee_amount: 1200,
          action_label: 'Closed',
          notes: 'Session 2026-27 Odd Semester Enrollment Approved',
        },
      ],
      { onConflict: 'app_ref', ignoreDuplicates: true }
    )
    .select('id');

  assertNoSupabaseError(appInsertErr, 'exam_applications seed');

  const { data: existingTx, error: txCheckErr } = await client
    .from('transactions')
    .select('id')
    .eq('roll_number', rollNumber)
    .limit(1);

  assertNoSupabaseError(txCheckErr, 'transactions check');
  if (existingTx && existingTx.length > 0) return;

  const refAppId = seededApps?.[1]?.id ?? null;
  const { error: txInsertErr } = await client.from('transactions').upsert(
    [
      {
        tx_ref: `TXN-${rollNumber}-801`,
        roll_number: rollNumber,
        application_id: refAppId,
        form_title: 'Enrollmentform (5th Sem · 2026-27)',
        amount: 1200,
        payment_method: 'UPI',
        status: 'Success',
      },
      {
        tx_ref: `TXN-${rollNumber}-802`,
        roll_number: rollNumber,
        application_id: refAppId,
        form_title: 'Backlog Form (3rd Sem)',
        amount: 1000,
        payment_method: 'NetBanking',
        status: 'Success',
      },
      {
        tx_ref: `TXN-${rollNumber}-803`,
        roll_number: rollNumber,
        application_id: refAppId,
        form_title: 'Examform (4th Sem · Regular)',
        amount: 1200,
        payment_method: 'UPI',
        status: 'Success',
      },
      {
        tx_ref: `TXN-${rollNumber}-804`,
        roll_number: rollNumber,
        application_id: refAppId,
        form_title: 'Enrollmentform (4th Sem)',
        amount: 1000,
        payment_method: 'Debit Card',
        status: 'Success',
      },
      {
        tx_ref: `TXN-${rollNumber}-805`,
        roll_number: rollNumber,
        application_id: refAppId,
        form_title: 'MAR & MOOCs For Honors Verification',
        amount: 500,
        payment_method: 'UPI',
        status: 'Success',
      },
      {
        tx_ref: `TXN-${rollNumber}-806`,
        roll_number: rollNumber,
        application_id: refAppId,
        form_title: 'Examform (3rd Sem · Regular)',
        amount: 1200,
        payment_method: 'NetBanking',
        status: 'Success',
      },
      {
        tx_ref: `TXN-${rollNumber}-807`,
        roll_number: rollNumber,
        application_id: refAppId,
        form_title: 'Enrollmentform (3rd Sem)',
        amount: 1000,
        payment_method: 'UPI',
        status: 'Success',
      },
      {
        tx_ref: `TXN-${rollNumber}-808`,
        roll_number: rollNumber,
        application_id: refAppId,
        form_title: 'University Registration & Admit Card',
        amount: 600,
        payment_method: 'Debit Card',
        status: 'Success',
      },
    ],
    { onConflict: 'tx_ref', ignoreDuplicates: true }
  );

  assertNoSupabaseError(txInsertErr, 'transactions seed');
}

export async function sbGetUniversityPortalData(
  rollNumber: string,
  client: SupabaseClient = getSupabaseClient()
) {
  await sbEnsureUniversityPortalSeeded(rollNumber, client);
  const [appsRes, txsRes, reqsRes] = await Promise.all([
    client
      .from('exam_applications')
      .select('*')
      .eq('roll_number', rollNumber)
      .order('id', { ascending: false }),
    client
      .from('transactions')
      .select('*')
      .eq('roll_number', rollNumber)
      .order('id', { ascending: false }),
    client
      .from('change_requests')
      .select('*')
      .eq('roll_number', rollNumber)
      .order('id', { ascending: false }),
  ]);

  assertNoSupabaseError(appsRes.error, 'exam_applications fetch');
  assertNoSupabaseError(txsRes.error, 'transactions fetch');
  assertNoSupabaseError(reqsRes.error, 'change_requests fetch');

  return {
    applications: (appsRes.data ?? []).map((r) =>
      mapExamApp(r as Record<string, unknown>)
    ),
    transactions: (txsRes.data ?? []).map((r) =>
      mapTransaction(r as Record<string, unknown>)
    ),
    changeRequests: (reqsRes.data ?? []).map((r) =>
      mapChangeRequest(r as Record<string, unknown>)
    ),
  };
}

export async function sbCreateExamApplication(
  input: {
    rollNumber: string;
    formCategory: string;
    formTitle: string;
    semester: string;
    collegeLabel: string;
    programName: string;
    feeAmount: number;
    notes?: string;
  },
  client: SupabaseClient = getSupabaseClient()
) {
  const appRef = `APP-${input.rollNumber}-${Date.now().toString(36).toUpperCase()}`;
  const { data, error } = await client
    .from('exam_applications')
    .insert({
      app_ref: appRef,
      roll_number: input.rollNumber,
      form_category: input.formCategory,
      form_title: input.formTitle,
      semester: input.semester,
      college_label: input.collegeLabel,
      program_name: input.programName,
      status: 'Completed',
      payment_status: input.feeAmount > 0 ? 'Unpaid' : 'Paid',
      fee_amount: input.feeAmount,
      action_label: 'View',
      notes: input.notes ?? '',
    })
    .select('*');

  assertNoSupabaseError(error, 'exam_applications insert');
  return mapExamApp(data![0] as Record<string, unknown>);
}

export async function sbPayExamApplicationFee(
  input: {
    applicationId: number;
    rollNumber: string;
    paymentMethod: string;
  },
  client: SupabaseClient = getSupabaseClient()
) {
  const { data: existing, error: fetchErr } = await client
    .from('exam_applications')
    .select('*')
    .eq('id', input.applicationId)
    .limit(1);

  assertNoSupabaseError(fetchErr, 'exam_applications lookup');
  const appRow = existing?.[0] as Record<string, unknown> | undefined;
  if (!appRow || String(appRow.roll_number) !== input.rollNumber) {
    return null;
  }

  const { data: updated, error: updErr } = await client
    .from('exam_applications')
    .update({
      payment_status: 'Paid',
      status: 'Completed',
    })
    .eq('id', input.applicationId)
    .select('*');

  assertNoSupabaseError(updErr, 'exam_applications pay update');

  const txRef = `TXN-${Date.now().toString(36).toUpperCase()}`;
  const rawFee = Number(appRow.fee_amount ?? 0);
  const amount = rawFee > 0 ? rawFee : 1200;

  const { data: txData, error: txErr } = await client
    .from('transactions')
    .insert({
      tx_ref: txRef,
      roll_number: input.rollNumber,
      application_id: Number(appRow.id),
      form_title: `${String(appRow.form_title)} (${String(appRow.semester)})`,
      amount,
      payment_method: input.paymentMethod,
      status: 'Success',
    })
    .select('*');

  assertNoSupabaseError(txErr, 'transactions insert');

  return {
    application: mapExamApp(updated![0] as Record<string, unknown>),
    transaction: mapTransaction(txData![0] as Record<string, unknown>),
  };
}

export async function sbCreateChangeRequest(
  input: {
    rollNumber: string;
    category: string;
    details: string;
  },
  client: SupabaseClient = getSupabaseClient()
) {
  const reqRef = `CRQ-${Date.now().toString(36).toUpperCase()}`;
  const { data, error } = await client
    .from('change_requests')
    .insert({
      req_ref: reqRef,
      roll_number: input.rollNumber,
      category: input.category,
      details: input.details,
      status: 'Submitted',
    })
    .select('*');

  assertNoSupabaseError(error, 'change_requests insert');
  return mapChangeRequest(data![0] as Record<string, unknown>);
}

export async function sbLoadInstitutionalSnapshot(
  client: SupabaseClient = getSupabaseClient()
): Promise<InstitutionalSnapshot | null> {
  const { data, error } = await client
    .from('institutional_snapshots')
    .select('payload')
    .eq('key', 'primary')
    .limit(1);

  assertNoSupabaseError(error, 'institutional_snapshots select');
  const payload = data?.[0]?.payload;
  return payload ? (payload as InstitutionalSnapshot) : null;
}

export async function sbSaveInstitutionalSnapshot(
  snapshot: InstitutionalSnapshot,
  client: SupabaseClient = getSupabaseClient()
): Promise<void> {
  const { error } = await client
    .from('institutional_snapshots')
    .upsert(
      {
        key: 'primary',
        payload: snapshot,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );

  assertNoSupabaseError(error, 'institutional_snapshots upsert');
}
