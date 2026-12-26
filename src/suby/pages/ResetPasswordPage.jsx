import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Check, CheckCircle2, Eye, EyeOff, Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { extractErrorMessage } from '../../api/adapters';
import {
  evaluatePasswordStrength,
  extractRetryAfterSeconds,
  MIN_PASSWORD_LENGTH,
} from '../../utils/security';
import { useRetryCountdown } from '../../hooks/useRetryCountdown';

const INPUT_BASE =
  'min-h-[44px] w-full rounded-lg border bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-500 caret-orange-700 transition-colors focus:bg-stone-100 dark:bg-stone-950 dark:text-stone-100 dark:placeholder:text-stone-400 dark:caret-orange-400 dark:focus:bg-stone-800';

const STRENGTH_BAR_COLORS = {
  'Too weak': 'bg-red-600 dark:bg-red-500',
  Fair: 'bg-amber-600 dark:bg-amber-500',
  Good: 'bg-emerald-600 dark:bg-emerald-500',
  Strong: 'bg-emerald-700 dark:bg-emerald-400',
};

const HEX_64_REGEX = /^[0-9a-f]{64}$/i;

function readResetToken(search = '', hash = '') {
  if (typeof window === 'undefined') return '';
  const searchParams = new URLSearchParams(search || window.location.search || '');
  const queryToken = searchParams.get('token');
  if (queryToken && queryToken.trim()) {
    return queryToken.trim();
  }
  const rawHash = hash || window.location.hash || '';
  if (rawHash && rawHash !== '#') {
    const hashParams = new URLSearchParams(rawHash.slice(1));
    const fragmentToken = hashParams.get('token');
    if (fragmentToken && fragmentToken.trim()) {
      return fragmentToken.trim();
    }
  }
  return '';
}

function extractFieldErrors(data) {
  const fieldErrors = {};
  if (!data || typeof data !== 'object') return fieldErrors;
  const raw = data.errors;
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const key = String(item?.field || item?.path || item?.param || '').toLowerCase();
      const msg = String(item?.message || item?.msg || '').trim();
      if (!msg) continue;
      if (key.includes('confirm')) fieldErrors.confirmPassword = msg;
      else if (key.includes('password')) fieldErrors.newPassword = msg;
      else if (key.includes('token')) fieldErrors.token = msg;
    }
  } else if (raw && typeof raw === 'object') {
    if (raw.password) fieldErrors.newPassword = String(raw.password);
    if (raw.newPassword) fieldErrors.newPassword = String(raw.newPassword);
    if (raw.confirmPassword) fieldErrors.confirmPassword = String(raw.confirmPassword);
    if (raw.token) fieldErrors.token = String(raw.token);
  }
  return fieldErrors;
}

const ResetPasswordPage = () => {
  const { resetPassword } = useAuth();
  const location = useLocation();

  // Capture query (?token=) or fragment (#token=) synchronously once so StrictMode never loses it
  const [token, setToken] = useState(() => readResetToken(location.search, location.hash));
  const isTokenFormatValid = Boolean(token) && HEX_64_REGEX.test(token);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [tokenInvalid, setTokenInvalid] = useState(() => Boolean(token) && !HEX_64_REGEX.test(token));
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const { secondsLeft, isCoolingDown, startCountdown } = useRetryCountdown();

  // Immediately strip query string and fragment from the URL bar/history (keep pathname only)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const incoming = readResetToken(location.search, location.hash);
    if (incoming && incoming !== token) {
      setToken(incoming);
      setTokenInvalid(!HEX_64_REGEX.test(incoming));
      setSuccess(false);
    }
    if (window.location.search || window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, [location.search, location.hash, token]);

  // Ensure no referrer leaks from this route; restore previous meta tag on unmount
  useEffect(() => {
    if (typeof document === 'undefined' || !document.head) return undefined;
    const head = document.head;
    const existing = head.querySelector('meta[name="referrer"]');
    const previousContent = existing ? existing.getAttribute('content') : null;
    const meta = existing || document.createElement('meta');

    if (!existing) {
      meta.setAttribute('name', 'referrer');
      head.appendChild(meta);
    }
    meta.setAttribute('content', 'no-referrer');

    return () => {
      if (existing) {
        if (previousContent === null) {
          existing.removeAttribute('content');
        } else {
          existing.setAttribute('content', previousContent);
        }
      } else {
        meta.remove();
      }
    };
  }, []);

  const passwordAssessment = useMemo(() => evaluatePasswordStrength(password), [password]);

  const validate = () => {
    const nextErrors = {};
    if (!passwordAssessment.valid) {
      nextErrors.newPassword = passwordAssessment.error;
    }
    if (!confirmPassword) {
      nextErrors.confirmPassword = 'Please confirm your new password.';
    } else if (confirmPassword !== password) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current || submitting || isCoolingDown || !isTokenFormatValid) return;
    if (!validate()) return;

    submitLockRef.current = true;
    setSubmitting(true);
    setServerError('');
    setTokenInvalid(false);

    try {
      await resetPassword(token, password);
      setSuccess(true);
      setPassword('');
      setConfirmPassword('');
      setErrors({});
    } catch (err) {
      const status = err?.response?.status;
      if (status === 429) {
        const retrySeconds = extractRetryAfterSeconds(err);
        if (retrySeconds > 0) startCountdown(retrySeconds);
        setServerError(
          extractErrorMessage(err, 'Too many attempts. Please wait before trying again.')
        );
      } else {
        const fieldErrors = extractFieldErrors(err?.response?.data);
        const message = extractErrorMessage(err, 'This password reset link is invalid or has expired.');
        const looksLikeTokenError =
          status === 401 ||
          status === 404 ||
          status === 410 ||
          Boolean(fieldErrors.token) ||
          /token|link|expired|invalid|already used|used/i.test(message);

        if ((status === 400 || status === 422) && (fieldErrors.newPassword || fieldErrors.confirmPassword)) {
          setErrors((prev) => ({
            ...prev,
            ...(fieldErrors.newPassword ? { newPassword: fieldErrors.newPassword } : {}),
            ...(fieldErrors.confirmPassword ? { confirmPassword: fieldErrors.confirmPassword } : {}),
          }));
          setServerError('');
        } else if ((status === 400 || status === 422) && /password/i.test(message) && !looksLikeTokenError) {
          setErrors((prev) => ({ ...prev, newPassword: message }));
          setServerError('');
        } else if (looksLikeTokenError || status === 400 || status === 422) {
          setTokenInvalid(true);
          setServerError(message || 'This password reset link is invalid or has expired.');
        } else {
          setServerError(
            extractErrorMessage(err, 'Could not reset your password. Please try again.')
          );
        }
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-stone-50 px-4 py-10 dark:bg-stone-950">
      <div className="w-full max-w-md">
        <Link
          to="/login"
          className="mb-4 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-stone-600 transition-colors hover:text-orange-700 dark:text-stone-400 dark:hover:text-orange-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to sign in
        </Link>

        <div className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8 dark:border-stone-800 dark:bg-stone-900">
          {!token ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
                <ShieldAlert className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="font-[var(--font-display)] text-2xl font-bold text-stone-900 dark:text-stone-100">
                Reset link missing
              </h1>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                This password reset link is missing or incomplete. Request a fresh link to set a new password.
              </p>
              <Link
                to="/forgot-password"
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-orange-700 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
              >
                Request a new link
              </Link>
            </div>
          ) : success ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-400">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="font-[var(--font-display)] text-2xl font-bold text-stone-900 dark:text-stone-100">
                Password updated
              </h1>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                Password updated. Please log in.
              </p>
              <Link
                to="/login"
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-orange-700 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
              >
                Log in
              </Link>
            </div>
          ) : tokenInvalid ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
                <ShieldAlert className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="font-[var(--font-display)] text-2xl font-bold text-stone-900 dark:text-stone-100">
                Link expired or invalid
              </h1>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                {serverError || 'This password reset link is invalid or has expired.'}
              </p>
              <Link
                to="/forgot-password"
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-orange-700 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
              >
                Request a new link
              </Link>
            </div>
          ) : (
            <>
              <h1 className="font-[var(--font-display)] text-2xl font-bold text-stone-900 dark:text-stone-100">
                Set a new password
              </h1>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
                Choose a strong password you haven&apos;t used elsewhere.
              </p>

              {(serverError || isCoolingDown) && (
                <div
                  role="alert"
                  className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
                >
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <p>{serverError || 'Too many attempts. Please wait before trying again.'}</p>
                    {isCoolingDown && (
                      <p className="mt-1 text-xs font-bold tabular-nums">
                        Please wait {secondsLeft}s before trying again.
                      </p>
                    )}
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="reset-password"
                    className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
                  >
                    New password
                  </label>
                  <div className="relative">
                    <input
                      id="reset-password"
                      type={showPassword ? 'text' : 'password'}
                      name="newPassword"
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errors.newPassword) setErrors((prev) => ({ ...prev, newPassword: '' }));
                        if (serverError && !isCoolingDown) setServerError('');
                      }}
                      aria-invalid={Boolean(errors.newPassword)}
                      aria-describedby={
                        errors.newPassword
                          ? 'reset-password-error reset-password-hint'
                          : 'reset-password-hint'
                      }
                      placeholder={`Min ${MIN_PASSWORD_LENGTH} chars, letters & numbers`}
                      className={`${INPUT_BASE} pr-12 ${
                        errors.newPassword
                          ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                          : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide new password' : 'Show new password'}
                      className="absolute right-0.5 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-stone-500 transition-colors hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {errors.newPassword && (
                    <p
                      id="reset-password-error"
                      role="alert"
                      className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400"
                    >
                      {errors.newPassword}
                    </p>
                  )}

                  {/* Live Password Strength Hint */}
                  <div id="reset-password-hint" className="mt-2.5 space-y-2">
                    {password.length > 0 && (
                      <div className="flex items-center gap-2">
                        <div className="grid flex-1 grid-cols-4 gap-1">
                          {[1, 2, 3, 4].map((segment) => (
                            <span
                              key={segment}
                              className={`h-1.5 rounded-lg transition-colors ${
                                passwordAssessment.score >= segment
                                  ? STRENGTH_BAR_COLORS[passwordAssessment.label]
                                  : 'bg-stone-200 dark:bg-stone-800'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-xs font-bold text-stone-700 dark:text-stone-200">
                          {passwordAssessment.label}
                        </span>
                      </div>
                    )}

                    <ul className="space-y-1 text-xs text-stone-600 dark:text-stone-300">
                      <li className="flex items-center gap-1.5">
                        <Check
                          className={`h-3.5 w-3.5 shrink-0 ${
                            passwordAssessment.checks.minLength
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-stone-500 dark:text-stone-400'
                          }`}
                          aria-hidden="true"
                        />
                        At least {MIN_PASSWORD_LENGTH} characters
                      </li>
                      <li className="flex items-center gap-1.5">
                        <Check
                          className={`h-3.5 w-3.5 shrink-0 ${
                            passwordAssessment.checks.hasLettersAndNumbers
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-stone-500 dark:text-stone-400'
                          }`}
                          aria-hidden="true"
                        />
                        Mix of letters and numbers
                      </li>
                      <li className="flex items-center gap-1.5">
                        <Check
                          className={`h-3.5 w-3.5 shrink-0 ${
                            password.length > 0 && passwordAssessment.checks.notCommon
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-stone-500 dark:text-stone-400'
                          }`}
                          aria-hidden="true"
                        />
                        Not a common password
                      </li>
                    </ul>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reset-confirm-password"
                    className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
                  >
                    Confirm new password
                  </label>
                  <div className="relative">
                    <input
                      id="reset-confirm-password"
                      type={showConfirm ? 'text' : 'password'}
                      name="confirmPassword"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (errors.confirmPassword) {
                          setErrors((prev) => ({ ...prev, confirmPassword: '' }));
                        }
                        if (serverError && !isCoolingDown) setServerError('');
                      }}
                      aria-invalid={Boolean(errors.confirmPassword)}
                      aria-describedby={
                        errors.confirmPassword ? 'reset-confirm-password-error' : undefined
                      }
                      placeholder="Re-enter your new password"
                      className={`${INPUT_BASE} pr-12 ${
                        errors.confirmPassword
                          ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                          : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((prev) => !prev)}
                      aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-0.5 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-stone-500 transition-colors hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                    >
                      {showConfirm ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {errors.confirmPassword && (
                    <p
                      id="reset-confirm-password-error"
                      role="alert"
                      className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400"
                    >
                      {errors.confirmPassword}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting || isCoolingDown}
                  className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-orange-700 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-orange-600 dark:hover:bg-orange-500"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {isCoolingDown
                    ? `Try again in ${secondsLeft}s`
                    : submitting
                      ? 'Updating password...'
                      : 'Update password'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ResetPasswordPage;
