export async function submissionRequest<T>(path: string, options: RequestInit): Promise<T> {
  const response = await fetch(path, { ...options, cache: 'no-store' });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) {
    throw new Error(body?.error ?? 'Could not reach the submission service. Try again.');
  }
  return body as T;
}
