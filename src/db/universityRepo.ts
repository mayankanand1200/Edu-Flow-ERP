import { asc, desc, eq, ilike, or } from 'drizzle-orm';
import { createInitialInstitutionalData } from '../core/blueprintData.ts';
import type { InstitutionalSnapshot, StudentRecord } from '../core/types.ts';
import { hashPassword, verifyPassword } from '../lib/serverAuth.ts';
import { db, isPostgresConfigured } from './index.ts';
import {
  memAuthenticateAdmin,
  memAuthenticatePortal,
  memAuthenticateStudent,
  memCreateChangeRequest,
  memCreateExamApplication,
  memCreatePortal,
  memCreateStudent,
  memDeletePortal,
  memDeleteStudent,
  memEnsureAdmin,
  memEnsurePortals,
  memEnsureStudents,
  memEnsureUniversitySeeded,
  memFindAdmin,
  memFindPortal,
  memFindStudent,
  memGetUniversityData,
  memListPortals,
  memListStudents,
  memPayExamApplicationFee,
  memResetAdminPassword,
  memResetPortalPassword,
  memResetStudentPassword,
  memUpdateAdminCredentials,
  memUpdatePortal,
  memUpdateStudent,
} from './memoryFallback.ts';
import {
  adminCredentials,
  changeRequests,
  examApplications,
  institutionalSnapshots,
  portalCredentials,
  students,
  transactions,
  users,
} from './schema.ts';
import { isSupabaseApiConfigured } from './supabaseClient.ts';
import {
  type AdminAccountSummary,
  type PortalRoleSummary,
  isSupabaseSchemaError,
  matchesEnvAdminCredentials,
  sbAuthenticateAdmin,
  sbAuthenticatePortalRoleAccount,
  sbAuthenticateStudent,
  sbCreateChangeRequest,
  sbCreateExamApplication,
  sbCreatePortalAccount,
  sbCreateStudent,
  sbDeletePortalAccount,
  sbDeleteStudent,
  sbEnsureDefaultAdminSeeded,
  sbEnsurePortalAccountsSeeded,
  sbEnsureStudentsSeeded,
  sbEnsureUniversityPortalSeeded,
  sbFindAdminByIdentifier,
  sbFindPortalRoleAccount,
  sbFindStudentByIdentifier,
  sbGetOrCreateUser,
  sbGetUniversityPortalData,
  sbListPortalAccounts,
  sbListStudents,
  sbLoadInstitutionalSnapshot,
  sbPayExamApplicationFee,
  sbResetAdminPassword,
  sbResetPortalRolePassword,
  sbResetStudentPassword,
  sbSaveInstitutionalSnapshot,
  sbUpdateAdminCredentials,
  sbUpdatePortalAccount,
  sbUpdateStudent,
} from './supabaseRepo.ts';

export type { AdminAccountSummary, PortalRoleSummary };

const warnedMissingTables = new Set<string>();

async function runWithSupabaseFallback<T>(
  tableKey: string,
  supabaseFn: () => Promise<T>,
  pgFallbackFn: () => Promise<T>,
  memoryFallbackFn?: () => T | Promise<T>
): Promise<T> {
  const tryPgOrMemory = async (): Promise<T> => {
    if (isPostgresConfigured()) {
      try {
        return await pgFallbackFn();
      } catch (pgError) {
        if (memoryFallbackFn) {
          if (!warnedMissingTables.has(`pg:${tableKey}`)) {
            warnedMissingTables.add(`pg:${tableKey}`);
            console.warn(
              `PostgreSQL fallback unavailable for "${tableKey}"; using in-memory store.`,
              pgError instanceof Error ? pgError.message : ''
            );
          }
          return memoryFallbackFn();
        }
        throw pgError;
      }
    }
    if (memoryFallbackFn) {
      if (!warnedMissingTables.has(`mem:${tableKey}`)) {
        warnedMissingTables.add(`mem:${tableKey}`);
        console.warn(
          `Database table "${tableKey}" unavailable (PostgreSQL not configured); using in-memory fallback until /supabase/schema.sql is run.`
        );
      }
      return memoryFallbackFn();
    }
    return pgFallbackFn();
  };

  if (isPostgresConfigured()) {
    return tryPgOrMemory();
  }

  if (!isSupabaseApiConfigured()) {
    return tryPgOrMemory();
  }
  try {
    return await supabaseFn();
  } catch (error) {
    if (isSupabaseSchemaError(error)) {
      if (!warnedMissingTables.has(tableKey)) {
        warnedMissingTables.add(tableKey);
        console.warn(
          `Supabase table "${tableKey}" is missing from schema cache; using fallback until /supabase/schema.sql is run.`
        );
      }
      return tryPgOrMemory();
    }
    throw error;
  }
}

function mapStudentRow(row: typeof students.$inferSelect): StudentRecord {
  const numericCgpa = Number(row.cgpa);
  return {
    id: row.studentId,
    rollNumber: row.rollNumber,
    name: row.name,
    email: row.email,
    department: row.department,
    semester: row.semester,
    enrolledCourseCodes: Array.isArray(row.enrolledCourseCodes)
      ? row.enrolledCourseCodes
      : [],
    skills: Array.isArray(row.skills) ? row.skills : [],
    backlogs: row.backlogs,
    cgpa: Number.isFinite(numericCgpa) ? numericCgpa : 0,
    feeBalance: row.feeBalance,
    feeStatus:
      row.feeStatus === 'Pending' || row.feeStatus === 'Overdue'
        ? row.feeStatus
        : 'Paid',
    accountStatus: row.accountStatus === 'Suspended' ? 'Suspended' : 'Active',
  };
}

function mapPortalRow(
  row: typeof portalCredentials.$inferSelect
): PortalRoleSummary {
  const role = row.role === 'college' ? 'college' : 'faculty';
  return {
    id: row.id,
    role,
    actorId: row.actorId,
    displayName: row.displayName,
    email: row.email,
    department: row.department,
    accountStatus: row.accountStatus === 'Suspended' ? 'Suspended' : 'Active',
    aliases: Array.isArray(row.aliases) ? row.aliases : [],
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

export async function ensureDefaultAdminSeeded(): Promise<AdminAccountSummary> {
  return runWithSupabaseFallback(
    'admin_credentials',
    () => sbEnsureDefaultAdminSeeded(),
    async () => {
      try {
        const existing = await db
          .select()
          .from(adminCredentials)
          .orderBy(asc(adminCredentials.id));

        if (existing.length > 0) {
          const adminRow = existing.find(
            (r) => r.username.toLowerCase() === 'admin'
          );
          const legacyMayankRow =
            !adminRow &&
            existing.find((r) => r.username.toLowerCase() === 'mayank');

          if (legacyMayankRow) {
            const cred = hashPassword('Admin@123');
            const [migrated] = await db
              .update(adminCredentials)
              .set({
                username: 'admin',
                displayName: 'Chief Administrator · Admin',
                email: 'admin@campus.edu',
                passwordSalt: cred.salt,
                passwordHash: cred.hash,
                updatedAt: new Date(),
              })
              .where(eq(adminCredentials.id, legacyMayankRow.id))
              .returning();
            const row = migrated ?? legacyMayankRow;
            return {
              id: row.id,
              username: row.username,
              displayName: row.displayName,
              email: row.email,
              updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
            };
          }

          if (
            adminRow &&
            (verifyPassword('Admin@1234', adminRow.passwordSalt, adminRow.passwordHash) ||
              verifyPassword('eduflow-admin-2026', adminRow.passwordSalt, adminRow.passwordHash))
          ) {
            const cred = hashPassword('Admin@123');
            const [upgraded] = await db
              .update(adminCredentials)
              .set({
                passwordSalt: cred.salt,
                passwordHash: cred.hash,
                updatedAt: new Date(),
              })
              .where(eq(adminCredentials.id, adminRow.id))
              .returning();
            const row = upgraded ?? adminRow;
            return {
              id: row.id,
              username: row.username,
              displayName: row.displayName,
              email: row.email,
              updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
            };
          }

          const row = adminRow ?? existing[0];
          return {
            id: row.id,
            username: row.username,
            displayName: row.displayName,
            email: row.email,
            updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
          };
        }

        const defaultUsername = 'admin';
        const defaultPassword = 'Admin@123';
        const cred = hashPassword(defaultPassword);

        const inserted = await db
          .insert(adminCredentials)
          .values({
            username: defaultUsername,
            displayName: 'Chief Administrator · Admin',
            email: 'admin@campus.edu',
            passwordSalt: cred.salt,
            passwordHash: cred.hash,
          })
          .onConflictDoNothing()
          .returning();

        const row =
          inserted[0] ??
          (
            await db
              .select()
              .from(adminCredentials)
              .orderBy(asc(adminCredentials.id))
              .limit(1)
          )[0];

        return {
          id: row.id,
          username: row.username,
          displayName: row.displayName,
          email: row.email,
          updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
        };
      } catch (error) {
        console.error('Failed to ensure default admin credentials:', error);
        throw new Error('Admin credential store initialization failed.', {
          cause: error,
        });
      }
    },
    () => memEnsureAdmin()
  );
}

export async function getAdminAccountSummary(): Promise<AdminAccountSummary> {
  return ensureDefaultAdminSeeded();
}

export async function authenticateAdmin(
  identifier: string,
  password: string
): Promise<{
  authenticated: boolean;
  account?: AdminAccountSummary;
}> {
  return runWithSupabaseFallback(
    'admin_credentials',
    () => sbAuthenticateAdmin(identifier, password),
    async () => {
      await ensureDefaultAdminSeeded();
      const normalized = identifier.trim().toLowerCase();
      if (!normalized || !password) {
        return { authenticated: false };
      }

      const rows = await db
        .select()
        .from(adminCredentials)
        .orderBy(asc(adminCredentials.id));

      const matched = rows.find(
        (row) =>
          row.username.toLowerCase() === normalized ||
          row.email.toLowerCase() === normalized ||
          normalized === 'adm-001'
      );

      if (
        matched &&
        verifyPassword(password, matched.passwordSalt, matched.passwordHash)
      ) {
        return {
          authenticated: true,
          account: {
            id: matched.id,
            username: matched.username,
            displayName: matched.displayName,
            email: matched.email,
            updatedAt: matched.updatedAt ? matched.updatedAt.toISOString() : null,
          },
        };
      }

      const envMatch = matchesEnvAdminCredentials(identifier, password);
      if (envMatch) {
        return { authenticated: true, account: envMatch };
      }

      return { authenticated: false };
    },
    () => memAuthenticateAdmin(identifier, password)
  );
}

export async function findAdminByIdentifier(
  identifier: string
): Promise<AdminAccountSummary | null> {
  return runWithSupabaseFallback(
    'admin_credentials',
    () => sbFindAdminByIdentifier(identifier),
    async () => {
      await ensureDefaultAdminSeeded();
      const normalized = identifier.trim().toLowerCase();
      if (!normalized) return null;

      const rows = await db
        .select()
        .from(adminCredentials)
        .orderBy(asc(adminCredentials.id));

      const matched = rows.find(
        (row) =>
          row.username.toLowerCase() === normalized ||
          row.email.toLowerCase() === normalized ||
          normalized === 'adm-001'
      );

      if (!matched) return null;
      return {
        id: matched.id,
        username: matched.username,
        displayName: matched.displayName,
        email: matched.email,
        updatedAt: matched.updatedAt ? matched.updatedAt.toISOString() : null,
      };
    },
    () => memFindAdmin(identifier)
  );
}

export async function resetAdminPasswordInDb(
  newPassword: string
): Promise<AdminAccountSummary> {
  return runWithSupabaseFallback(
    'admin_credentials',
    () => sbResetAdminPassword(newPassword),
    async () => {
      const current = await ensureDefaultAdminSeeded();
      const cred = hashPassword(newPassword);
      const updated = await db
        .update(adminCredentials)
        .set({
          passwordSalt: cred.salt,
          passwordHash: cred.hash,
          updatedAt: new Date(),
        })
        .where(eq(adminCredentials.id, current.id))
        .returning();

      const row = updated[0];
      return {
        id: row.id,
        username: row.username,
        displayName: row.displayName,
        email: row.email,
        updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
      };
    },
    () => memResetAdminPassword(newPassword)
  );
}

export async function updateAdminCredentialsInDb(input: {
  currentPassword: string;
  newUsername: string;
  newPassword?: string;
}): Promise<
  { ok: true; account: AdminAccountSummary } | { ok: false; error: string }
> {
  return runWithSupabaseFallback(
    'admin_credentials',
    () => sbUpdateAdminCredentials(input),
    async () => {
      await ensureDefaultAdminSeeded();
      const rows = await db
        .select()
        .from(adminCredentials)
        .orderBy(asc(adminCredentials.id))
        .limit(1);

      const current = rows[0];
      if (!current) {
        return { ok: false, error: 'Admin account record not found.' };
      }

      const currentValid = verifyPassword(
        input.currentPassword,
        current.passwordSalt,
        current.passwordHash
      );
      if (!currentValid) {
        return { ok: false, error: 'Current admin password is incorrect.' };
      }

      const cleanUsername = input.newUsername.trim().toLowerCase();
      const nextCred =
        input.newPassword && input.newPassword.trim().length > 0
          ? hashPassword(input.newPassword)
          : null;

      const updated = await db
        .update(adminCredentials)
        .set({
          username: cleanUsername,
          ...(nextCred
            ? { passwordSalt: nextCred.salt, passwordHash: nextCred.hash }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(adminCredentials.id, current.id))
        .returning();

      const row = updated[0];
      return {
        ok: true,
        account: {
          id: row.id,
          username: row.username,
          displayName: row.displayName,
          email: row.email,
          updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
        },
      };
    },
    () => memUpdateAdminCredentials(input)
  );
}

export async function ensurePortalAccountsSeeded(): Promise<void> {
  return runWithSupabaseFallback(
    'portal_credentials',
    () => sbEnsurePortalAccountsSeeded(),
    async () => {
      try {
        const existing = await db
          .select({ id: portalCredentials.id })
          .from(portalCredentials)
          .limit(1);
        if (existing.length > 0) return;

        const facultyCred = hashPassword(
          process.env.FACULTY_PORTAL_PASSCODE ?? 'eduflow-faculty-2026'
        );
        const collegeCred = hashPassword(
          process.env.COLLEGE_PORTAL_PASSCODE ?? 'eduflow-college-2026'
        );

        await db
          .insert(portalCredentials)
          .values([
            {
              role: 'faculty',
              actorId: 'FAC-101',
              displayName: 'Bidisha Roy · Faculty Software',
              email: 'bidisha.roy@campus.edu',
              department: 'Computer Science',
              accountStatus: 'Active',
              aliases: ['fac-101', 'bidisha.roy@campus.edu'],
              passwordSalt: facultyCred.salt,
              passwordHash: facultyCred.hash,
            },
            {
              role: 'college',
              actorId: 'COL-201',
              displayName: 'Dr. Arjun Deshmukh · Dean of College Affairs',
              email: 'college@campus.edu',
              department: 'College Administration',
              accountStatus: 'Active',
              aliases: ['col-201', 'college@campus.edu'],
              passwordSalt: collegeCred.salt,
              passwordHash: collegeCred.hash,
            },
          ])
          .onConflictDoNothing();
      } catch (error) {
        console.error('Failed to seed portal_credentials table:', error);
        throw new Error('Portal credential store initialization failed.', {
          cause: error,
        });
      }
    },
    () => memEnsurePortals()
  );
}

export async function listPortalAccountsFromDb(
  role?: 'faculty' | 'college'
): Promise<PortalRoleSummary[]> {
  return runWithSupabaseFallback(
    'portal_credentials',
    () => sbListPortalAccounts(role),
    async () => {
      await ensurePortalAccountsSeeded();
      const rows = role
        ? await db
            .select()
            .from(portalCredentials)
            .where(eq(portalCredentials.role, role))
            .orderBy(asc(portalCredentials.id))
        : await db
            .select()
            .from(portalCredentials)
            .orderBy(asc(portalCredentials.id));
      return rows.map(mapPortalRow);
    },
    () => memListPortals(role)
  );
}

export async function createPortalAccountInDb(input: {
  role: 'faculty' | 'college';
  actorId: string;
  displayName: string;
  email: string;
  department: string;
  password: string;
}): Promise<
  { ok: true; account: PortalRoleSummary } | { ok: false; error: string }
> {
  return runWithSupabaseFallback(
    'portal_credentials',
    () => sbCreatePortalAccount(input),
    async () => {
      await ensurePortalAccountsSeeded();
      const cleanActorId = input.actorId.trim().toUpperCase();
      const cleanEmail = input.email.trim().toLowerCase();

      const existing = await db
        .select({ id: portalCredentials.id })
        .from(portalCredentials)
        .where(
          or(
            ilike(portalCredentials.actorId, cleanActorId),
            ilike(portalCredentials.email, cleanEmail)
          )
        )
        .limit(1);

      if (existing.length > 0) {
        return {
          ok: false,
          error: 'A portal account with this ID or email already exists.',
        };
      }

      const cred = hashPassword(input.password);
      const inserted = await db
        .insert(portalCredentials)
        .values({
          role: input.role,
          actorId: cleanActorId,
          displayName: input.displayName.trim(),
          email: cleanEmail,
          department: input.department.trim(),
          accountStatus: 'Active',
          aliases: [cleanActorId.toLowerCase(), cleanEmail],
          passwordSalt: cred.salt,
          passwordHash: cred.hash,
        })
        .returning();

      return { ok: true, account: mapPortalRow(inserted[0]) };
    },
    () => memCreatePortal(input)
  );
}

export async function updatePortalAccountInDb(
  actorIdOrEmail: string,
  updates: {
    displayName?: string;
    email?: string;
    department?: string;
    accountStatus?: 'Active' | 'Suspended';
    newPassword?: string;
  }
): Promise<
  { ok: true; account: PortalRoleSummary } | { ok: false; error: string }
> {
  return runWithSupabaseFallback(
    'portal_credentials',
    () => sbUpdatePortalAccount(actorIdOrEmail, updates),
    async () => {
      await ensurePortalAccountsSeeded();
      const norm = actorIdOrEmail.trim().toLowerCase();
      const rows = await db
        .select()
        .from(portalCredentials)
        .where(
          or(
            ilike(portalCredentials.actorId, norm),
            ilike(portalCredentials.email, norm)
          )
        )
        .limit(1);

      const row = rows[0];
      if (!row) {
        return { ok: false, error: 'Portal account not found in PostgreSQL.' };
      }

      const nextEmail = updates.email?.trim().toLowerCase() || row.email;
      const passwordUpdate =
        updates.newPassword && updates.newPassword.trim().length >= 6
          ? hashPassword(updates.newPassword.trim())
          : null;

      const existingAliases = Array.isArray(row.aliases) ? row.aliases : [];
      const nextAliases = Array.from(
        new Set([row.actorId.toLowerCase(), nextEmail, ...existingAliases])
      );

      const updated = await db
        .update(portalCredentials)
        .set({
          displayName: updates.displayName?.trim() || row.displayName,
          email: nextEmail,
          department: updates.department?.trim() || row.department,
          accountStatus:
            updates.accountStatus === 'Suspended' ||
            updates.accountStatus === 'Active'
              ? updates.accountStatus
              : row.accountStatus,
          aliases: nextAliases,
          ...(passwordUpdate
            ? {
                passwordSalt: passwordUpdate.salt,
                passwordHash: passwordUpdate.hash,
              }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(portalCredentials.id, row.id))
        .returning();

      return { ok: true, account: mapPortalRow(updated[0]) };
    },
    () => memUpdatePortal(actorIdOrEmail, updates)
  );
}

export async function deletePortalAccountInDb(
  actorId: string
): Promise<PortalRoleSummary | null> {
  return runWithSupabaseFallback(
    'portal_credentials',
    () => sbDeletePortalAccount(actorId),
    async () => {
      await ensurePortalAccountsSeeded();
      const norm = actorId.trim();
      const rows = await db
        .select()
        .from(portalCredentials)
        .where(ilike(portalCredentials.actorId, norm))
        .limit(1);

      const row = rows[0];
      if (!row) return null;

      await db
        .delete(portalCredentials)
        .where(eq(portalCredentials.id, row.id));
      return mapPortalRow(row);
    },
    () => memDeletePortal(actorId)
  );
}

export async function authenticatePortalRoleAccount(
  role: 'faculty' | 'college',
  identifier: string,
  password: string
): Promise<{
  authenticated: boolean;
  suspended?: boolean;
  account?: PortalRoleSummary;
}> {
  return runWithSupabaseFallback(
    'portal_credentials',
    () => sbAuthenticatePortalRoleAccount(role, identifier, password),
    async () => {
      await ensurePortalAccountsSeeded();
      const normalized = identifier.trim().toLowerCase();
      if (!normalized || !password) return { authenticated: false };

      const rows = await db
        .select()
        .from(portalCredentials)
        .where(eq(portalCredentials.role, role));

      const row = rows.find((item) => {
        const aliases = Array.isArray(item.aliases)
          ? item.aliases.map((a) => String(a).toLowerCase())
          : [];
        return (
          item.actorId.toLowerCase() === normalized ||
          item.email.toLowerCase() === normalized ||
          aliases.includes(normalized)
        );
      });
      if (!row) return { authenticated: false };

      if (row.accountStatus === 'Suspended') {
        return {
          authenticated: false,
          suspended: true,
          account: mapPortalRow(row),
        };
      }

      const ok = verifyPassword(password, row.passwordSalt, row.passwordHash);
      if (!ok) return { authenticated: false };

      return {
        authenticated: true,
        account: mapPortalRow(row),
      };
    },
    () => memAuthenticatePortal(role, identifier, password)
  );
}

export async function findPortalRoleAccount(
  role: 'faculty' | 'college',
  identifier: string
): Promise<PortalRoleSummary | null> {
  return runWithSupabaseFallback(
    'portal_credentials',
    () => sbFindPortalRoleAccount(role, identifier),
    async () => {
      await ensurePortalAccountsSeeded();
      const normalized = identifier.trim().toLowerCase();
      if (!normalized) return null;

      const rows = await db
        .select()
        .from(portalCredentials)
        .where(eq(portalCredentials.role, role));

      const row = rows.find((item) => {
        const aliases = Array.isArray(item.aliases)
          ? item.aliases.map((a) => String(a).toLowerCase())
          : [];
        return (
          item.actorId.toLowerCase() === normalized ||
          item.email.toLowerCase() === normalized ||
          aliases.includes(normalized)
        );
      });

      return row ? mapPortalRow(row) : null;
    },
    () => memFindPortal(role, identifier)
  );
}

export async function resetPortalRolePasswordInDb(
  role: 'faculty' | 'college',
  identifier: string,
  newPassword: string
): Promise<PortalRoleSummary | null> {
  return runWithSupabaseFallback(
    'portal_credentials',
    () => sbResetPortalRolePassword(role, identifier, newPassword),
    async () => {
      const target = await findPortalRoleAccount(role, identifier);
      if (!target) return null;
      const cred = hashPassword(newPassword);
      const updated = await db
        .update(portalCredentials)
        .set({
          passwordSalt: cred.salt,
          passwordHash: cred.hash,
          updatedAt: new Date(),
        })
        .where(eq(portalCredentials.id, target.id))
        .returning();

      return updated[0] ? mapPortalRow(updated[0]) : null;
    },
    () => memResetPortalPassword(role, identifier, newPassword)
  );
}

export async function ensureStudentsSeeded(): Promise<void> {
  return runWithSupabaseFallback(
    'students',
    () => sbEnsureStudentsSeeded(),
    async () => {
      try {
        const existing = await db.select({ id: students.id }).from(students).limit(1);
        if (existing.length > 0) {
          return;
        }

        const defaultPass =
          process.env.STUDENT_PORTAL_PASSCODE?.trim() || 'eduflow-student-2026';
        const initial = createInitialInstitutionalData().students;
        const rollByStudentId: Record<string, string> = {
          'STU-2026-001': '12500124041',
          'STU-2026-002': '12500124043',
          'STU-2026-003': '12500124044',
          'STU-2026-004': '12500124045',
        };

        const seedRows = [
          ...initial.map((st, idx) => {
            const cred = hashPassword(defaultPass);
            return {
              studentId: st.id,
              rollNumber: rollByStudentId[st.id] ?? `1250012405${idx}`,
              name: st.name,
              email: st.email.toLowerCase(),
              department: st.department,
              semester: st.semester,
              cgpa: st.cgpa.toFixed(2),
              backlogs: st.backlogs,
              feeBalance: st.feeBalance,
              feeStatus: st.feeStatus,
              enrolledCourseCodes: st.enrolledCourseCodes,
              skills: st.skills,
              accountStatus: 'Active',
              portalPasswordSalt: cred.salt,
              portalPasswordHash: cred.hash,
            };
          }),
          (() => {
            const cred = hashPassword(defaultPass);
            return {
              studentId: 'STU-2026-005',
              rollNumber: '12500124042',
              name: 'MAYANK ANAND',
              email: 'mayankanand1200@gmail.com',
              department: 'Computer Science',
              semester: 5,
              cgpa: '8.75',
              backlogs: 0,
              feeBalance: 0,
              feeStatus: 'Paid',
              enrolledCourseCodes: ['CS601', 'CS602', 'CS603', 'MA601'],
              skills: ['TypeScript', 'React', 'PostgreSQL', 'Distributed Systems'],
              accountStatus: 'Active',
              portalPasswordSalt: cred.salt,
              portalPasswordHash: cred.hash,
            };
          })(),
        ];

        await db.insert(students).values(seedRows).onConflictDoNothing();
      } catch (error) {
        console.error('Failed to seed students table:', error);
        throw new Error('Student database initialization failed.', { cause: error });
      }
    },
    () => memEnsureStudents()
  );
}

export async function ensureDatabaseSeeded(): Promise<void> {
  const results = await Promise.allSettled([
    ensureDefaultAdminSeeded(),
    ensurePortalAccountsSeeded(),
    ensureStudentsSeeded(),
  ]);
  for (const res of results) {
    if (res.status === 'rejected') {
      console.warn('Database startup seed step skipped:', res.reason);
    }
  }
}

export async function listStudentsFromDb(): Promise<StudentRecord[]> {
  return runWithSupabaseFallback(
    'students',
    () => sbListStudents(),
    async () => {
      await ensureStudentsSeeded();
      const rows = await db.select().from(students).orderBy(asc(students.id));
      return rows.map(mapStudentRow);
    },
    () => memListStudents()
  );
}

export async function authenticateStudent(
  identifier: string,
  password: string
): Promise<{
  authenticated: boolean;
  suspended?: boolean;
  student?: StudentRecord;
}> {
  return runWithSupabaseFallback(
    'students',
    () => sbAuthenticateStudent(identifier, password),
    async () => {
      await ensureStudentsSeeded();
      const norm = identifier.trim().toLowerCase();
      if (!norm || !password) return { authenticated: false };

      const matches = await db
        .select()
        .from(students)
        .where(
          or(
            ilike(students.studentId, norm),
            ilike(students.rollNumber, norm),
            ilike(students.email, norm)
          )
        )
        .limit(1);

      const row = matches[0];
      if (!row) return { authenticated: false };

      if (row.accountStatus === 'Suspended') {
        return {
          authenticated: false,
          suspended: true,
          student: mapStudentRow(row),
        };
      }

      const ok = verifyPassword(
        password,
        row.portalPasswordSalt,
        row.portalPasswordHash
      );
      if (!ok) {
        return { authenticated: false };
      }

      return {
        authenticated: true,
        student: mapStudentRow(row),
      };
    },
    () => memAuthenticateStudent(identifier, password)
  );
}

export async function findStudentByIdentifier(
  identifier: string
): Promise<StudentRecord | null> {
  return runWithSupabaseFallback(
    'students',
    () => sbFindStudentByIdentifier(identifier),
    async () => {
      await ensureStudentsSeeded();
      const norm = identifier.trim().toLowerCase();
      if (!norm) return null;

      const matches = await db
        .select()
        .from(students)
        .where(
          or(
            ilike(students.studentId, norm),
            ilike(students.rollNumber, norm),
            ilike(students.email, norm)
          )
        )
        .limit(1);

      return matches[0] ? mapStudentRow(matches[0]) : null;
    },
    () => memFindStudent(identifier)
  );
}

export async function resetStudentPasswordInDb(
  identifier: string,
  newPassword: string
): Promise<StudentRecord | null> {
  return runWithSupabaseFallback(
    'students',
    () => sbResetStudentPassword(identifier, newPassword),
    async () => {
      const target = await findStudentByIdentifier(identifier);
      if (!target) return null;

      const cred = hashPassword(newPassword);
      const updated = await db
        .update(students)
        .set({
          portalPasswordSalt: cred.salt,
          portalPasswordHash: cred.hash,
        })
        .where(eq(students.studentId, target.id))
        .returning();

      return updated[0] ? mapStudentRow(updated[0]) : null;
    },
    () => memResetStudentPassword(identifier, newPassword)
  );
}

export async function createStudentInDb(input: {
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
}): Promise<{ ok: true; student: StudentRecord } | { ok: false; error: string }> {
  return runWithSupabaseFallback(
    'students',
    () => sbCreateStudent(input),
    async () => {
      await ensureStudentsSeeded();
      const cleanRoll = input.rollNumber.trim();
      const cleanEmail = input.email.trim().toLowerCase();

      const existing = await db
        .select({ id: students.id, rollNumber: students.rollNumber, email: students.email })
        .from(students)
        .where(or(ilike(students.rollNumber, cleanRoll), ilike(students.email, cleanEmail)));

      if (existing.length > 0) {
        return {
          ok: false,
          error: 'A student with this roll number or email already exists.',
        };
      }

      const allStudents = await db
        .select({ studentId: students.studentId })
        .from(students);
      let maxSeq = 5;
      for (const row of allStudents) {
        const m = row.studentId.match(/(\d+)$/);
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

      const inserted = await db
        .insert(students)
        .values({
          studentId,
          rollNumber: cleanRoll,
          name: input.name.trim(),
          email: cleanEmail,
          department: input.department.trim(),
          semester: input.semester,
          cgpa: input.cgpa.toFixed(2),
          backlogs: Math.max(0, Math.round(input.backlogs ?? 0)),
          feeBalance: balance,
          feeStatus,
          enrolledCourseCodes: defaultCourses,
          skills: defaultSkills,
          accountStatus: 'Active',
          portalPasswordSalt: cred.salt,
          portalPasswordHash: cred.hash,
        })
        .returning();

      return { ok: true, student: mapStudentRow(inserted[0]) };
    },
    () => memCreateStudent(input)
  );
}

export async function updateStudentInDb(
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
): Promise<{ ok: true; student: StudentRecord } | { ok: false; error: string }> {
  return runWithSupabaseFallback(
    'students',
    () => sbUpdateStudent(idOrRoll, updates),
    async () => {
      await ensureStudentsSeeded();
      const targetKey = idOrRoll.trim();
      const found = await db
        .select()
        .from(students)
        .where(or(eq(students.studentId, targetKey), eq(students.rollNumber, targetKey)))
        .limit(1);

      const row = found[0];
      if (!row) {
        return { ok: false, error: 'Student record not found in PostgreSQL.' };
      }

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

      const passwordUpdate =
        updates.newPassword && updates.newPassword.trim().length >= 6
          ? hashPassword(updates.newPassword.trim())
          : null;

      try {
        const updated = await db
          .update(students)
          .set({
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
                ? updates.cgpa.toFixed(2)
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
            ...(passwordUpdate
              ? {
                  portalPasswordSalt: passwordUpdate.salt,
                  portalPasswordHash: passwordUpdate.hash,
                }
              : {}),
          })
          .where(eq(students.id, row.id))
          .returning();

        return { ok: true, student: mapStudentRow(updated[0]) };
      } catch (error) {
        console.error('Failed to update student record:', error);
        return {
          ok: false,
          error: 'Could not update student (check for duplicate email or roll number).',
        };
      }
    },
    () => memUpdateStudent(idOrRoll, updates)
  );
}

export async function deleteStudentInDb(
  idOrRoll: string
): Promise<StudentRecord | null> {
  return runWithSupabaseFallback(
    'students',
    () => sbDeleteStudent(idOrRoll),
    async () => {
      await ensureStudentsSeeded();
      const targetKey = idOrRoll.trim();
      const found = await db
        .select()
        .from(students)
        .where(or(eq(students.studentId, targetKey), eq(students.rollNumber, targetKey)))
        .limit(1);

      const row = found[0];
      if (!row) return null;

      await db.delete(students).where(eq(students.id, row.id));
      return mapStudentRow(row);
    },
    () => memDeleteStudent(idOrRoll)
  );
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string;
  role?: string;
  rollNumber?: string;
  program?: string;
  collegeName?: string;
}) {
  return runWithSupabaseFallback(
    'users',
    () => sbGetOrCreateUser(params),
    async () => {
      try {
        const result = await db
          .insert(users)
          .values({
            uid: params.uid,
            email: params.email,
            displayName: params.displayName ?? '',
            role: params.role ?? 'student',
            rollNumber: params.rollNumber ?? '',
            program: params.program ?? '',
            collegeName: params.collegeName ?? '',
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: {
              email: params.email,
              displayName: params.displayName ?? '',
              role: params.role ?? 'student',
            },
          })
          .returning();
        return result[0];
      } catch (error) {
        console.error('Database user upsert failed:', error);
        throw new Error('Database query failed. Please try again later.', {
          cause: error,
        });
      }
    },
    () => ({
      id: 1,
      uid: params.uid,
      email: params.email,
      displayName: params.displayName ?? '',
      role: params.role ?? 'student',
      rollNumber: params.rollNumber ?? '',
      program: params.program ?? '',
      collegeName: params.collegeName ?? '',
      createdAt: new Date(),
    })
  );
}

export async function ensureUniversityPortalSeeded(rollNumber: string) {
  return runWithSupabaseFallback(
    'exam_applications',
    () => sbEnsureUniversityPortalSeeded(rollNumber),
    async () => {
      try {
        const existingApps = await db
          .select()
          .from(examApplications)
          .where(eq(examApplications.rollNumber, rollNumber));

        if (existingApps.length === 0) {
          const seededApps = await db
            .insert(examApplications)
            .values([
              {
                appRef: `APP-${rollNumber}-01`,
                rollNumber,
                formCategory: 'Examform',
                formTitle: 'Examform',
                semester: 'Fifth Semester (5th Sem)',
                collegeLabel: '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY',
                programName:
                  '(001) Bachelor of Technology in Computer Science & Engineering',
                status: 'In progress',
                paymentStatus: 'Pending',
                feeAmount: 1400,
                actionLabel: 'Closed',
                notes: 'Regular 5th Semester Theory & Sessional Examination Registration',
              },
              {
                appRef: `APP-${rollNumber}-02`,
                rollNumber,
                formCategory: 'Backlog Form',
                formTitle: 'Backlog Form',
                semester: 'Third Semester (3rd Sem)',
                collegeLabel: '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY',
                programName:
                  '(001) Bachelor of Technology in Computer Science & Engineering',
                status: 'Completed',
                paymentStatus: 'Paid',
                feeAmount: 1000,
                actionLabel: 'View',
                notes: 'Verified by Departmental Examination Cell',
              },
              {
                appRef: `APP-${rollNumber}-03`,
                rollNumber,
                formCategory: 'Backlog Enrollment Form',
                formTitle: 'Backlog Enrollment Form',
                semester: 'Third Semester (3rd Sem)',
                collegeLabel: '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY',
                programName:
                  '(001) Bachelor of Technology in Computer Science & Engineering',
                status: 'Completed',
                paymentStatus: 'Unpaid',
                feeAmount: 1200,
                actionLabel: 'View',
                notes: 'Pending backlog examination fee payment confirmation',
              },
              {
                appRef: `APP-${rollNumber}-04`,
                rollNumber,
                formCategory: 'Enrollmentform',
                formTitle: 'Enrollmentform',
                semester: 'Fifth Semester (5th Sem)',
                collegeLabel: '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY',
                programName:
                  '(001) Bachelor of Technology in Computer Science & Engineering',
                status: 'Completed',
                paymentStatus: 'Paid',
                feeAmount: 1200,
                actionLabel: 'Closed',
                notes: 'Session 2026-27 Odd Semester Enrollment Approved',
              },
            ])
            .onConflictDoNothing()
            .returning();

          const existingTx = await db
            .select()
            .from(transactions)
            .where(eq(transactions.rollNumber, rollNumber));

          if (existingTx.length === 0) {
            const refAppId = seededApps[1]?.id ?? null;
            await db
              .insert(transactions)
              .values([
                {
                  txRef: `TXN-${rollNumber}-801`,
                  rollNumber,
                  applicationId: refAppId,
                  formTitle: 'Enrollmentform (5th Sem · 2026-27)',
                  amount: 1200,
                  paymentMethod: 'UPI',
                  status: 'Success',
                },
                {
                  txRef: `TXN-${rollNumber}-802`,
                  rollNumber,
                  applicationId: refAppId,
                  formTitle: 'Backlog Form (3rd Sem)',
                  amount: 1000,
                  paymentMethod: 'NetBanking',
                  status: 'Success',
                },
                {
                  txRef: `TXN-${rollNumber}-803`,
                  rollNumber,
                  applicationId: refAppId,
                  formTitle: 'Examform (4th Sem · Regular)',
                  amount: 1200,
                  paymentMethod: 'UPI',
                  status: 'Success',
                },
                {
                  txRef: `TXN-${rollNumber}-804`,
                  rollNumber,
                  applicationId: refAppId,
                  formTitle: 'Enrollmentform (4th Sem)',
                  amount: 1000,
                  paymentMethod: 'Debit Card',
                  status: 'Success',
                },
                {
                  txRef: `TXN-${rollNumber}-805`,
                  rollNumber,
                  applicationId: refAppId,
                  formTitle: 'MAR & MOOCs For Honors Verification',
                  amount: 500,
                  paymentMethod: 'UPI',
                  status: 'Success',
                },
                {
                  txRef: `TXN-${rollNumber}-806`,
                  rollNumber,
                  applicationId: refAppId,
                  formTitle: 'Examform (3rd Sem · Regular)',
                  amount: 1200,
                  paymentMethod: 'NetBanking',
                  status: 'Success',
                },
                {
                  txRef: `TXN-${rollNumber}-807`,
                  rollNumber,
                  applicationId: refAppId,
                  formTitle: 'Enrollmentform (3rd Sem)',
                  amount: 1000,
                  paymentMethod: 'UPI',
                  status: 'Success',
                },
                {
                  txRef: `TXN-${rollNumber}-808`,
                  rollNumber,
                  applicationId: refAppId,
                  formTitle: 'University Registration & Admit Card',
                  amount: 600,
                  paymentMethod: 'Debit Card',
                  status: 'Success',
                },
              ])
              .onConflictDoNothing();
          }
        }
      } catch (error) {
        console.error('Failed to seed university portal data:', error);
        throw new Error('Database initialization failed. Please try again later.', {
          cause: error,
        });
      }
    },
    () => memEnsureUniversitySeeded(rollNumber)
  );
}

function mapExamAppRow(row: typeof examApplications.$inferSelect) {
  return {
    ...row,
    submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
  };
}

function mapTransactionRow(row: typeof transactions.$inferSelect) {
  return {
    ...row,
    paidAt: row.paidAt ? row.paidAt.toISOString() : null,
  };
}

function mapChangeRequestRow(row: typeof changeRequests.$inferSelect) {
  return {
    ...row,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  };
}

export async function getUniversityPortalData(rollNumber: string) {
  return runWithSupabaseFallback(
    'exam_applications',
    () => sbGetUniversityPortalData(rollNumber),
    async () => {
      try {
        await ensureUniversityPortalSeeded(rollNumber);
        const [apps, txs, reqs] = await Promise.all([
          db
            .select()
            .from(examApplications)
            .where(eq(examApplications.rollNumber, rollNumber))
            .orderBy(desc(examApplications.id)),
          db
            .select()
            .from(transactions)
            .where(eq(transactions.rollNumber, rollNumber))
            .orderBy(desc(transactions.id)),
          db
            .select()
            .from(changeRequests)
            .where(eq(changeRequests.rollNumber, rollNumber))
            .orderBy(desc(changeRequests.id)),
        ]);

        return {
          applications: apps.map(mapExamAppRow),
          transactions: txs.map(mapTransactionRow),
          changeRequests: reqs.map(mapChangeRequestRow),
        };
      } catch (error) {
        console.error('Failed to fetch university portal data:', error);
        throw new Error('Database query failed. Please try again later.', {
          cause: error,
        });
      }
    },
    () => memGetUniversityData(rollNumber)
  );
}

export async function createExamApplication(input: {
  rollNumber: string;
  formCategory: string;
  formTitle: string;
  semester: string;
  collegeLabel: string;
  programName: string;
  feeAmount: number;
  notes?: string;
}) {
  return runWithSupabaseFallback(
    'exam_applications',
    () => sbCreateExamApplication(input),
    async () => {
      try {
        const appRef = `APP-${input.rollNumber}-${Date.now().toString(36).toUpperCase()}`;
        const inserted = await db
          .insert(examApplications)
          .values({
            appRef,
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
          })
          .returning();
        return mapExamAppRow(inserted[0]);
      } catch (error) {
        console.error('Failed to create exam application:', error);
        throw new Error('Failed to submit application form.', { cause: error });
      }
    },
    () => memCreateExamApplication(input)
  );
}

export async function payExamApplicationFee(input: {
  applicationId: number;
  rollNumber: string;
  paymentMethod: string;
}) {
  return runWithSupabaseFallback(
    'exam_applications',
    () => sbPayExamApplicationFee(input),
    async () => {
      try {
        const existing = await db
          .select()
          .from(examApplications)
          .where(eq(examApplications.id, input.applicationId));

        const appRow = existing[0];
        if (!appRow || appRow.rollNumber !== input.rollNumber) {
          return null;
        }

        const updated = await db
          .update(examApplications)
          .set({
            paymentStatus: 'Paid',
            status: 'Completed',
          })
          .where(eq(examApplications.id, input.applicationId))
          .returning();

        const txRef = `TXN-${Date.now().toString(36).toUpperCase()}`;
        const amount = appRow.feeAmount > 0 ? appRow.feeAmount : 1200;

        const tx = await db
          .insert(transactions)
          .values({
            txRef,
            rollNumber: input.rollNumber,
            applicationId: appRow.id,
            formTitle: `${appRow.formTitle} (${appRow.semester})`,
            amount,
            paymentMethod: input.paymentMethod,
            status: 'Success',
          })
          .returning();

        return {
          application: mapExamAppRow(updated[0]),
          transaction: mapTransactionRow(tx[0]),
        };
      } catch (error) {
        console.error('Failed to settle application fee:', error);
        throw new Error('Payment recording failed. Please try again later.', {
          cause: error,
        });
      }
    },
    () => memPayExamApplicationFee(input)
  );
}

export async function createChangeRequest(input: {
  rollNumber: string;
  category: string;
  details: string;
}) {
  return runWithSupabaseFallback(
    'change_requests',
    () => sbCreateChangeRequest(input),
    async () => {
      try {
        const reqRef = `CRQ-${Date.now().toString(36).toUpperCase()}`;
        const inserted = await db
          .insert(changeRequests)
          .values({
            reqRef,
            rollNumber: input.rollNumber,
            category: input.category,
            details: input.details,
            status: 'Submitted',
          })
          .returning();
        return mapChangeRequestRow(inserted[0]);
      } catch (error) {
        console.error('Failed to create change request:', error);
        throw new Error('Failed to submit change request.', { cause: error });
      }
    },
    () => memCreateChangeRequest(input)
  );
}

export async function loadInstitutionalSnapshotFromDb(): Promise<InstitutionalSnapshot | null> {
  if (isPostgresConfigured()) {
    try {
      const rows = await db
        .select()
        .from(institutionalSnapshots)
        .where(eq(institutionalSnapshots.key, 'primary'))
        .limit(1);
      if (!rows[0] || !rows[0].payload) return null;
      return rows[0].payload as InstitutionalSnapshot;
    } catch (error) {
      console.error('Failed to load institutional snapshot:', error);
      return null;
    }
  }
  if (isSupabaseApiConfigured()) {
    try {
      return await sbLoadInstitutionalSnapshot();
    } catch (error) {
      console.error('Failed to load institutional snapshot from Supabase:', error);
      return null;
    }
  }
  return null;
}

export async function saveInstitutionalSnapshotToDb(
  snapshot: InstitutionalSnapshot
): Promise<void> {
  if (isPostgresConfigured()) {
    try {
      await db
        .insert(institutionalSnapshots)
        .values({
          key: 'primary',
          payload: snapshot,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: institutionalSnapshots.key,
          set: {
            payload: snapshot,
            updatedAt: new Date(),
          },
        });
    } catch (error) {
      console.error('Failed to persist institutional snapshot:', error);
    }
    return;
  }
  if (isSupabaseApiConfigured()) {
    try {
      await sbSaveInstitutionalSnapshot(snapshot);
    } catch (error) {
      console.error('Failed to persist institutional snapshot to Supabase:', error);
    }
  }
}


