'use client';

import { supabase } from '@/supabase/helpers/client';

export async function partnerAuthedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('Your session has expired. Please sign in again.');
  }

  return fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });
}

export async function readApiError(response: Response, fallback: string): Promise<Error> {
  const json = await response.json().catch(() => ({}));
  return new Error(typeof json.error === 'string' ? json.error : fallback);
}
