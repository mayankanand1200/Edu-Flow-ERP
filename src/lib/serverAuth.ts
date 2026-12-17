import crypto from 'crypto';
import type { UserRole } from '../core/types.ts';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const explicit = process.env.SESSION_SECRET?.trim();
  if (explicit) return explicit;

  const keyParts = [
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
    process.env.GEMINI_API_KEY?.trim(),
    process.env.SQL_PASSWORD?.trim(),
  ].filter((part): part is string => Boolean(part));

  if (keyParts.length > 0) {
    return crypto
      .createHash('sha256')
      .update(`eduflow-session-v1:${keyParts.join(':')}`)
      .digest('hex');
  }

  return EPHEMERAL_FALLBACK_SECRET;
}

export function hashPassword(
  plain: string,
  salt = crypto.randomBytes(16).toString('hex')
): { salt: string; hash: string } {
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return { salt, hash: derived };
}

export function verifyPassword(
  plain: string,
  salt: string,
  expectedHash: string
): boolean {
  if (!plain || !salt || !expectedHash) return false;
  const derived = crypto.scryptSync(plain, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export interface SignedSessionPayload {
  role: UserRole;
  actorId: string;
  exp: number;
}

export function issueSignedSessionToken(role: UserRole, actorId: string): string {
  const payload: SignedSessionPayload = {
    role,
    actorId,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifySignedSessionToken(token: string): SignedSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(body)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8')
    ) as SignedSessionPayload;
    if (!parsed?.role || !parsed?.actorId || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
