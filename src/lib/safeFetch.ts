export async function safeParseJsonResponse<T = Record<string, unknown>>(
  res: Response
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: `Unable to read server response (HTTP ${res.status}).`,
    };
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      ok: res.ok,
      status: res.status,
      data: null,
      error: res.ok
        ? undefined
        : `Server returned an empty error response (HTTP ${res.status}).`,
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T & { error?: string };
    return {
      ok: res.ok,
      status: res.status,
      data: parsed,
      error:
        !res.ok && typeof parsed?.error === 'string' ? parsed.error : undefined,
    };
  } catch {
    const snippet = trimmed.replace(/\s+/g, ' ').slice(0, 120);
    return {
      ok: false,
      status: res.status,
      data: null,
      error:
        res.status === 404 || res.status === 502 || res.status === 503
          ? `Authentication service is temporarily unreachable (HTTP ${res.status}). Please refresh or check that the backend server is running.`
          : `Unexpected server response (HTTP ${res.status}): ${snippet}`,
    };
  }
}
