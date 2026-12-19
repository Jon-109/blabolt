export function normalizeRedirectTarget(target: string | null): string {
  if (!target) {
    return '/loan-packaging';
  }

  try {
    return decodeURIComponent(target);
  } catch {
    return target;
  }
}

export function getSafeRedirectPath(target: string | null, fallback = '/loan-packaging'): string {
  const normalized = normalizeRedirectTarget(target);
  const hasBackslash = normalized.includes('\\');
  const hasControlCharacter = Array.from(normalized).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });

  if (!normalized.startsWith('/') || normalized.startsWith('//') || hasBackslash || hasControlCharacter) {
    return fallback;
  }

  return normalized;
}
