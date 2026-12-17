import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedSupabaseClient: SupabaseClient | null = null;
let cachedConfigSignature = '';

function readSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL?.trim() || '';
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_KEY?.trim() ||
    '';

  if (!url || !key || !url.startsWith('http')) {
    return null;
  }
  return { url, key };
}

export function isSupabaseApiConfigured(): boolean {
  return readSupabaseConfig() !== null;
}

export function getSupabaseClient(): SupabaseClient {
  const cfg = readSupabaseConfig();
  if (!cfg) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not configured in server secrets.'
    );
  }
  const sig = `${cfg.url}::${cfg.key.slice(0, 8)}`;
  if (!cachedSupabaseClient || cachedConfigSignature !== sig) {
    cachedSupabaseClient = createClient(cfg.url, cfg.key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedConfigSignature = sig;
  }
  return cachedSupabaseClient;
}
