import test from 'node:test';
import assert from 'node:assert/strict';
import { safeParseJsonResponse } from './safeFetch.ts';

test('safeParseJsonResponse handles plain-text 404/502 proxy errors without throwing SyntaxError', async () => {
  const res = new Response('The page could not be found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain' },
  });
  const parsed = await safeParseJsonResponse(res);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.status, 404);
  assert.equal(parsed.data, null);
  assert.ok(parsed.error && parsed.error.includes('404'));
});

test('safeParseJsonResponse parses valid JSON payloads cleanly', async () => {
  const res = new Response(
    JSON.stringify({ ok: true, session: { role: 'admin', actorId: 'mayank' } }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
  const parsed = await safeParseJsonResponse<{ ok: boolean; session: { role: string } }>(res);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data?.ok, true);
  assert.equal(parsed.data?.session.role, 'admin');
  assert.equal(parsed.error, undefined);
});

test('safeParseJsonResponse surfaces JSON error message when status is non-2xx', async () => {
  const res = new Response(JSON.stringify({ error: 'Invalid credentials.' }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  });
  const parsed = await safeParseJsonResponse(res);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.status, 401);
  assert.equal(parsed.error, 'Invalid credentials.');
});
