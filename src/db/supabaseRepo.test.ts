import assert from 'node:assert/strict';
import test from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  isSupabaseSchemaError,
  sbAuthenticateAdmin,
  sbAuthenticatePortalRoleAccount,
  sbAuthenticateStudent,
  sbCreateChangeRequest,
  sbCreateExamApplication,
  sbCreateStudent,
  sbDeleteStudent,
  sbEnsureDefaultAdminSeeded,
  sbEnsurePortalAccountsSeeded,
  sbEnsureStudentsSeeded,
  sbFindAdminByIdentifier,
  sbFindPortalRoleAccount,
  sbFindStudentByIdentifier,
  sbGetUniversityPortalData,
  sbListStudents,
  sbPayExamApplicationFee,
  sbResetAdminPassword,
  sbResetPortalRolePassword,
  sbResetStudentPassword,
  sbUpdateAdminCredentials,
  sbUpdateStudent,
  SupabaseSchemaError,
} from './supabaseRepo.ts';

type Row = Record<string, unknown>;

function createFakeSupabaseClient(): SupabaseClient {
  const tables: Record<string, Row[]> = {
    admin_credentials: [],
    portal_credentials: [],
    students: [],
    users: [],
    exam_applications: [],
    transactions: [],
    change_requests: [],
  };
  const seq: Record<string, number> = {};

  function nextId(table: string): number {
    seq[table] = (seq[table] ?? 0) + 1;
    return seq[table];
  }

  function cloneRow(row: Row): Row {
    return structuredClone(row);
  }

  function makeQuery(table: string) {
    let op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
    let payload: Row | Row[] | null = null;
    let conflictCol: string | undefined;
    let ignoreDuplicates = false;
    let eqFilters: Array<[string, unknown]> = [];
    let orderCol: string | null = null;
    let orderAsc = true;
    let limitCount: number | null = null;
    let returnSelection = false;

    const execute = async (): Promise<{ data: Row[] | null; error: { message: string } | null }> => {
      const store = (tables[table] ??= []);

      if (op === 'insert') {
        const items = (Array.isArray(payload) ? payload : [payload!]).map((item) => ({
          id: nextId(table),
          ...cloneRow(item),
        }));
        store.push(...items);
        return { data: returnSelection ? items.map(cloneRow) : null, error: null };
      }

      if (op === 'upsert') {
        const items = Array.isArray(payload) ? payload : [payload!];
        const affected: Row[] = [];
        for (const item of items) {
          const existingIdx = conflictCol
            ? store.findIndex((r) => r[conflictCol!] === item[conflictCol!])
            : -1;
          if (existingIdx >= 0) {
            if (!ignoreDuplicates) {
              store[existingIdx] = { ...store[existingIdx], ...cloneRow(item) };
              affected.push(store[existingIdx]);
            }
          } else {
            const inserted = { id: nextId(table), ...cloneRow(item) };
            store.push(inserted);
            affected.push(inserted);
          }
        }
        return { data: returnSelection ? affected.map(cloneRow) : null, error: null };
      }

      const matchesFilters = (r: Row) =>
        eqFilters.every(([col, val]) => r[col] === val);

      if (op === 'update') {
        const updatedRows: Row[] = [];
        for (let i = 0; i < store.length; i++) {
          if (matchesFilters(store[i])) {
            store[i] = { ...store[i], ...cloneRow(payload as Row) };
            updatedRows.push(store[i]);
          }
        }
        return { data: returnSelection ? updatedRows.map(cloneRow) : null, error: null };
      }

      if (op === 'delete') {
        const remaining: Row[] = [];
        const deleted: Row[] = [];
        for (const row of store) {
          if (matchesFilters(row)) {
            deleted.push(row);
          } else {
            remaining.push(row);
          }
        }
        tables[table] = remaining;
        return { data: returnSelection ? deleted.map(cloneRow) : null, error: null };
      }

      let result = store.filter(matchesFilters).map(cloneRow);
      if (orderCol) {
        result.sort((a, b) => {
          const av = a[orderCol!];
          const bv = b[orderCol!];
          if (av === bv) return 0;
          const cmp = Number(av) < Number(bv) ? -1 : 1;
          return orderAsc ? cmp : -cmp;
        });
      }
      if (limitCount !== null) {
        result = result.slice(0, limitCount);
      }
      return { data: result, error: null };
    };

    const builder = {
      select(_cols?: string) {
        if (op === 'select') {
          op = 'select';
        }
        returnSelection = true;
        return builder;
      },
      insert(rows: Row | Row[]) {
        op = 'insert';
        payload = rows;
        return builder;
      },
      upsert(rows: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
        op = 'upsert';
        payload = rows;
        conflictCol = opts?.onConflict;
        ignoreDuplicates = Boolean(opts?.ignoreDuplicates);
        return builder;
      },
      update(patch: Row) {
        op = 'update';
        payload = patch;
        return builder;
      },
      delete() {
        op = 'delete';
        return builder;
      },
      eq(col: string, val: unknown) {
        eqFilters.push([col, val]);
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      then<TResult1 = Awaited<ReturnType<typeof execute>>, TResult2 = never>(
        onfulfilled?: ((value: Awaited<ReturnType<typeof execute>>) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
      ) {
        return execute().then(onfulfilled, onrejected);
      },
    };

    return builder;
  }

  return {
    from(table: string) {
      return makeQuery(table);
    },
  } as unknown as SupabaseClient;
}

test('Admin credentials auto-seed, login, self-service username/password update, and forgot password reset via Supabase API', async () => {
  const client = createFakeSupabaseClient();

  const seeded = await sbEnsureDefaultAdminSeeded(client);
  assert.equal(seeded.username, 'admin');

  const okLogin = await sbAuthenticateAdmin('admin', 'Admin@123', client);
  assert.equal(okLogin.authenticated, true);
  assert.equal(okLogin.account?.username, 'admin');

  const badLogin = await sbAuthenticateAdmin('admin', 'wrong-pass', client);
  assert.equal(badLogin.authenticated, false);

  const deniedUpdate = await sbUpdateAdminCredentials(
    {
      currentPassword: 'wrong',
      newUsername: 'admin_hod',
      newPassword: 'newpass@2026',
    },
    client
  );
  assert.equal(deniedUpdate.ok, false);

  const updated = await sbUpdateAdminCredentials(
    {
      currentPassword: 'Admin@123',
      newUsername: 'admin_hod',
      newPassword: 'newpass@2026',
    },
    client
  );
  assert.equal(updated.ok, true);
  if (updated.ok) {
    assert.equal(updated.account.username, 'admin_hod');
  }

  const oldPassLogin = await sbAuthenticateAdmin('admin_hod', 'Admin@123', client);
  assert.equal(oldPassLogin.authenticated, false);

  const newCredLogin = await sbAuthenticateAdmin('admin_hod', 'newpass@2026', client);
  assert.equal(newCredLogin.authenticated, true);

  const found = await sbFindAdminByIdentifier('admin_hod', client);
  assert.equal(found?.email, 'admin@campus.edu');

  await sbResetAdminPassword('resetpass@2026', client);
  const resetLogin = await sbAuthenticateAdmin('admin_hod', 'resetpass@2026', client);
  assert.equal(resetLogin.authenticated, true);
});

test('Faculty and College portal credentials persist and reset via Supabase API', async () => {
  const client = createFakeSupabaseClient();

  await sbEnsurePortalAccountsSeeded(client);

  const facOk = await sbAuthenticatePortalRoleAccount(
    'faculty',
    'FAC-101',
    'eduflow-faculty-2026',
    client
  );
  assert.equal(facOk.authenticated, true);
  assert.equal(facOk.account?.actorId, 'FAC-101');

  const colOk = await sbAuthenticatePortalRoleAccount(
    'college',
    'college@campus.edu',
    'eduflow-college-2026',
    client
  );
  assert.equal(colOk.authenticated, true);
  assert.equal(colOk.account?.actorId, 'COL-201');

  const lookup = await sbFindPortalRoleAccount('faculty', 'bidisha.roy@campus.edu', client);
  assert.equal(lookup?.actorId, 'FAC-101');

  await sbResetPortalRolePassword('college', 'COL-201', 'college-new-2026', client);
  const colOld = await sbAuthenticatePortalRoleAccount(
    'college',
    'COL-201',
    'eduflow-college-2026',
    client
  );
  assert.equal(colOld.authenticated, false);

  const colNew = await sbAuthenticatePortalRoleAccount(
    'college',
    'COL-201',
    'college-new-2026',
    client
  );
  assert.equal(colNew.authenticated, true);
});

test('Students seed, create, suspend/activate, password reset, and remove via Supabase API', async () => {
  const client = createFakeSupabaseClient();

  await sbEnsureStudentsSeeded(client);
  const initialList = await sbListStudents(client);
  assert.equal(initialList.length, 5);
  assert.ok(initialList.some((s) => s.name === 'Gyan'));
  assert.ok(initialList.some((s) => s.name === 'MAYANK ANAND'));

  const created = await sbCreateStudent(
    {
      name: 'Riya Sharma',
      rollNumber: '12500124099',
      email: 'riya@campus.edu',
      department: 'Computer Science',
      semester: 5,
      cgpa: 8.9,
      feeBalance: 1500,
      password: 'riya@2026',
    },
    client
  );
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const loginOk = await sbAuthenticateStudent('12500124099', 'riya@2026', client);
  assert.equal(loginOk.authenticated, true);

  const suspended = await sbUpdateStudent(
    created.student.id,
    { accountStatus: 'Suspended', feeBalance: 0 },
    client
  );
  assert.equal(suspended.ok, true);
  if (suspended.ok) {
    assert.equal(suspended.student.accountStatus, 'Suspended');
    assert.equal(suspended.student.feeStatus, 'Paid');
  }

  const blockedLogin = await sbAuthenticateStudent('riya@campus.edu', 'riya@2026', client);
  assert.equal(blockedLogin.authenticated, false);
  assert.equal(blockedLogin.suspended, true);

  await sbUpdateStudent(created.student.id, { accountStatus: 'Active' }, client);
  await sbResetStudentPassword('12500124099', 'riya-reset-2026', client);
  const resetAuth = await sbAuthenticateStudent('riya@campus.edu', 'riya-reset-2026', client);
  assert.equal(resetAuth.authenticated, true);

  const found = await sbFindStudentByIdentifier('12500124099', client);
  assert.equal(found?.name, 'Riya Sharma');

  const removed = await sbDeleteStudent(created.student.id, client);
  assert.equal(removed?.id, created.student.id);
  const afterList = await sbListStudents(client);
  assert.equal(afterList.length, 5);
});

test('University portal applications, fee payments, and change requests persist via Supabase API', async () => {
  const client = createFakeSupabaseClient();
  const roll = '12500124042';

  const initialPortal = await sbGetUniversityPortalData(roll, client);
  assert.equal(initialPortal.applications.length, 4);
  assert.equal(initialPortal.transactions.length, 8);

  const newApp = await sbCreateExamApplication(
    {
      rollNumber: roll,
      formCategory: 'CA Marks',
      formTitle: 'CA4 Internal Verification',
      semester: 'Fifth Semester (5th Sem)',
      collegeLabel: '125 - BENGAL COLLEGE OF ENGINEERING & TECHNOLOGY',
      programName: '(001) Bachelor of Technology in Computer Science & Engineering',
      feeAmount: 350,
      notes: 'CA4 marks re-check',
    },
    client
  );
  assert.equal(newApp.paymentStatus, 'Unpaid');

  const paid = await sbPayExamApplicationFee(
    {
      applicationId: newApp.id,
      rollNumber: roll,
      paymentMethod: 'UPI',
    },
    client
  );
  assert.ok(paid);
  assert.equal(paid?.application.paymentStatus, 'Paid');
  assert.equal(paid?.transaction.amount, 350);

  const req = await sbCreateChangeRequest(
    {
      rollNumber: roll,
      category: 'Subject Correction',
      details: 'Update elective code CS603.',
    },
    client
  );
  assert.equal(req.status, 'Submitted');

  const updatedPortal = await sbGetUniversityPortalData(roll, client);
  assert.equal(updatedPortal.applications.length, 5);
  assert.equal(updatedPortal.transactions.length, 9);
  assert.equal(updatedPortal.changeRequests.length, 1);
});

test('Missing Supabase table error throws SupabaseSchemaError for clean PostgreSQL fallback', async () => {
  const missingTableClient = {
    from() {
      const builder = {
        select() {
          return builder;
        },
        limit() {
          return builder;
        },
        then<TResult1 = unknown>(
          onfulfilled?: ((value: { data: null; error: { code: string; message: string } }) => TResult1) | null
        ) {
          return Promise.resolve({
            data: null,
            error: {
              code: 'PGRST205',
              message: "Could not find the table 'public.portal_credentials' in the schema cache",
            },
          }).then(onfulfilled ?? undefined);
        },
      };
      return builder;
    },
  } as unknown as SupabaseClient;

  await assert.rejects(
    () => sbEnsurePortalAccountsSeeded(missingTableClient),
    (err: unknown) => err instanceof SupabaseSchemaError && isSupabaseSchemaError(err)
  );
});

test('Legacy mayank admin row migrates to admin/Admin@123 and env admin credentials also authenticate', async () => {
  const { hashPassword } = await import('../lib/serverAuth.ts');
  const client = createFakeSupabaseClient();
  const oldCred = hashPassword('old-template-pass');
  await client.from('admin_credentials').insert({
    username: 'mayank',
    display_name: 'Legacy Admin',
    email: 'mayank@campus.edu',
    password_salt: oldCred.salt,
    password_hash: oldCred.hash,
  });

  const adminLogin = await sbAuthenticateAdmin('admin', 'Admin@123', client);
  assert.equal(adminLogin.authenticated, true);
  assert.equal(adminLogin.account?.username, 'admin');

  const prevUser = process.env.ADMIN_PORTAL_USERNAME;
  const prevPass = process.env.ADMIN_PORTAL_PASSCODE;
  process.env.ADMIN_PORTAL_USERNAME = 'mayank';
  process.env.ADMIN_PORTAL_PASSCODE = 'Myank@123';
  try {
    const envLogin = await sbAuthenticateAdmin('mayank', 'Myank@123', client);
    assert.equal(envLogin.authenticated, true);
    assert.equal(envLogin.account?.username, 'mayank');
  } finally {
    if (prevUser === undefined) delete process.env.ADMIN_PORTAL_USERNAME;
    else process.env.ADMIN_PORTAL_USERNAME = prevUser;
    if (prevPass === undefined) delete process.env.ADMIN_PORTAL_PASSCODE;
    else process.env.ADMIN_PORTAL_PASSCODE = prevPass;
  }
});


