export function validateFullName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < 2) return 'Full name must be at least 2 characters.';
  if (trimmed.length > 100) return 'Full name must be under 100 characters.';
  if (!/^[a-zA-Z\s.'-]+$/.test(trimmed)) return 'Only letters, spaces, dots, and hyphens allowed.';
  return null;
}

export function validateEmail(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'Email address is required.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return 'Enter a valid email address.';
  return null;
}

export function validatePhone(value: string): string | null {
  const cleaned = value.trim().replace(/[\s-]/g, '');
  if (!cleaned) return 'Mobile number is required.';
  if (!/^\+?[0-9]{10,15}$/.test(cleaned)) return 'Enter a valid 10–15 digit mobile number.';
  return null;
}

export function validateBookingReference(value: string): string | null {
  const trimmed = value.trim().toUpperCase();
  if (!/^MF-\d{4}-[A-Z0-9]{4,12}$/.test(trimmed)) {
    return 'Enter a valid booking reference (e.g. MF-2026-A1B2C3).';
  }
  return null;
}

export function validateUserId(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < 3 || trimmed.length > 30) return 'User ID must be 3–30 characters.';
  if (!/^[A-Za-z0-9_-]+$/.test(trimmed)) return 'Only letters, numbers, - and _ are allowed.';
  return null;
}

export function validatePassword(value: string, minLength = 8): string | null {
  if (value.length < minLength) return `Password must be at least ${minLength} characters.`;
  return null;
}
