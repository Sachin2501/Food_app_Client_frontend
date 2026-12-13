export const MIN_PASSWORD_LENGTH = 8;

const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  'password12',
  'password123',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'qwertyui',
  'abc12345',
  'abcd1234',
  'iloveyou',
  'admin123',
  'welcome1',
  'welcome123',
  'letmein1',
  'monkey123',
  'dragon12',
  'sunshine',
  'princess',
  'football',
  'baseball',
  '11111111',
  '00000000',
  'passw0rd',
]);

/**
 * Strips HTML tags and non-printable control characters from untrusted API text
 * so every value rendered in JSX is clean plain text.
 */
function stripControlChars(str) {
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)) {
      out += str[i];
    }
  }
  return out;
}

export function sanitizeText(value, fallback = '') {
  if (value === null || value === undefined) return fallback;
  const raw = String(value);
  // Strip script/style/iframe blocks completely, then any remaining HTML tags and control characters
  const withoutTags = raw
    .replace(/<(script|style|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]*>/g, '');
  const cleaned = stripControlChars(withoutTags).trim();
  return cleaned || fallback;
}

/**
 * Validates image/media URLs from API payloads, blocking javascript:, vbscript:,
 * and unsafe data: schemes while allowing http(s) and local relative asset paths.
 */
export function sanitizeUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/^(javascript|vbscript|data):/i.test(trimmed)) {
    return '';
  }
  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/uploads/') ||
    /^[a-zA-Z0-9._/-]+$/.test(trimmed)
  ) {
    return trimmed;
  }
  return '';
}

/**
 * Evaluates registration password rules and strength hint:
 * - Minimum 8 characters
 * - Mix of letters and numbers
 * - Must not be a common weak password
 */
export function evaluatePasswordStrength(password = '') {
  const value = String(password || '');
  const minLength = value.length >= MIN_PASSWORD_LENGTH;
  const hasLettersAndNumbers = /[a-zA-Z]/.test(value) && /\d/.test(value);
  const notCommon = value.length === 0 ? true : !COMMON_PASSWORDS.has(value.toLowerCase().trim());

  const checks = { minLength, hasLettersAndNumbers, notCommon };

  let error = '';
  if (!value) {
    error = 'Please create a password.';
  } else if (!minLength) {
    error = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  } else if (!notCommon) {
    error = 'This password is too common. Please choose a more unique password.';
  } else if (!hasLettersAndNumbers) {
    error = 'Password must include both letters and numbers.';
  }

  let score = 0;
  if (minLength) score += 1;
  if (hasLettersAndNumbers) score += 1;
  if (minLength && notCommon && value.length >= 12) score += 1;
  if (minLength && notCommon && /[^a-zA-Z0-9]/.test(value)) score += 1;

  const valid = minLength && hasLettersAndNumbers && notCommon;
  let label = 'Too weak';
  if (valid && score >= 3) {
    label = 'Strong';
  } else if (valid) {
    label = 'Good';
  } else if (value.length > 0 && (minLength || hasLettersAndNumbers) && notCommon) {
    label = 'Fair';
  }

  return {
    valid,
    score: valid ? Math.min(4, Math.max(2, score)) : Math.min(1, score),
    label,
    checks,
    error,
  };
}

/**
 * Extracts Retry-After delay in seconds from a 429 Axios error response.
 * Supports numeric delta-seconds headers, HTTP-date headers, and JSON retryAfter fallback.
 */
export function extractRetryAfterSeconds(error) {
  if (error?.response?.status !== 429) {
    return 0;
  }

  const headers = error.response?.headers;
  let rawHeader = '';
  if (headers) {
    if (typeof headers.get === 'function') {
      rawHeader = headers.get('retry-after') || headers.get('Retry-After') || '';
    } else {
      rawHeader = headers['retry-after'] || headers['Retry-After'] || '';
    }
  }

  if (rawHeader !== '' && rawHeader !== null && rawHeader !== undefined) {
    const asNumber = Number(String(rawHeader).trim());
    if (Number.isFinite(asNumber) && asNumber > 0) {
      return Math.ceil(asNumber);
    }
    const asDate = Date.parse(String(rawHeader));
    if (Number.isFinite(asDate)) {
      const diffSec = Math.ceil((asDate - Date.now()) / 1000);
      if (diffSec > 0) return diffSec;
    }
  }

  const bodyRetry = Number(error.response?.data?.retryAfter);
  if (Number.isFinite(bodyRetry) && bodyRetry > 0) {
    return Math.ceil(bodyRetry);
  }

  return 60;
}
