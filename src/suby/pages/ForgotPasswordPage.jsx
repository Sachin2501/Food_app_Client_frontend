import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { extractErrorMessage } from '../../api/adapters';
import { extractRetryAfterSeconds } from '../../utils/security';
import { getTurnstileSiteKey, loadTurnstileScript } from '../../utils/turnstile';
import { useRetryCountdown } from '../../hooks/useRetryCountdown';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_COOLDOWN_SECONDS = 60;
const SUCCESS_MESSAGE =
  'If an account exists for this email, a reset link has been sent. Check your inbox and spam folder.';

const INPUT_BASE =
  'min-h-[44px] w-full rounded-lg border bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-500 caret-orange-700 transition-colors focus:bg-stone-100 dark:bg-stone-950 dark:text-stone-100 dark:placeholder:text-stone-400 dark:caret-orange-400 dark:focus:bg-stone-800';

const ForgotPasswordPage = () => {
  const { forgotPassword } = useAuth();

  const formTsRef = useRef(Date.now());
  const submitLockRef = useRef(false);
  const turnstileContainerRef = useRef(null);
  const turnstileWidgetIdRef = useRef(null);
  const turnstileSiteKey = getTurnstileSiteKey();

  const [email, setEmail] = useState('');
  const [hp, setHp] = useState('');
  const [emailError, setEmailError] = useState('');
  const [serverError, setServerError] = useState('');
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileError, setTurnstileError] = useState('');

  const { secondsLeft, isCoolingDown, startCountdown } = useRetryCountdown();
  const {
    secondsLeft: resendSecondsLeft,
    isCoolingDown: isResendCoolingDown,
    startCountdown: startResendCountdown,
  } = useRetryCountdown();

  // Lazy-load Cloudflare Turnstile ONLY when VITE_TURNSTILE_SITE_KEY is set
  useEffect(() => {
    if (!turnstileSiteKey) return undefined;
    let active = true;

    loadTurnstileScript()
      .then((turnstile) => {
        if (!active || !turnstileContainerRef.current) return;
        turnstileWidgetIdRef.current = turnstile.render(turnstileContainerRef.current, {
          sitekey: turnstileSiteKey,
          callback: (token) => {
            if (!active) return;
            setTurnstileToken(token || '');
            setTurnstileError('');
          },
          'expired-callback': () => {
            if (!active) return;
            setTurnstileToken('');
          },
          'error-callback': () => {
            if (!active) return;
            setTurnstileToken('');
            setTurnstileError('Human verification failed. Please try again.');
          },
        });
      })
      .catch(() => {
        if (active) {
          setTurnstileError('Could not load verification widget. Please refresh and try again.');
        }
      });

    return () => {
      active = false;
      if (turnstileWidgetIdRef.current !== null && window.turnstile?.remove) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // Ignore cleanup errors
        }
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [turnstileSiteKey]);

  const resetTurnstile = () => {
    if (turnstileWidgetIdRef.current !== null && window.turnstile?.reset) {
      try {
        window.turnstile.reset(turnstileWidgetIdRef.current);
        setTurnstileToken('');
      } catch {
        // Ignore widget reset errors
      }
    }
  };

  const sendResetRequest = async (targetEmail) => {
    if (submitLockRef.current || submitting || isCoolingDown) return;

    const trimmed = String(targetEmail || '').trim();
    if (!trimmed) {
      setEmailError('Please enter your email address.');
      return;
    }
    if (!EMAIL_REGEX.test(trimmed)) {
      setEmailError('Please enter a valid email address.');
      return;
    }

    if (turnstileSiteKey && !turnstileToken) {
      setTurnstileError('Please complete the verification check before continuing.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setEmailError('');
    setServerError('');
    setTurnstileError('');

    try {
      await forgotPassword(trimmed, {
        hp,
        formTs: formTsRef.current,
        ...(turnstileSiteKey && turnstileToken ? { turnstileToken } : {}),
      });
      setSubmittedEmail(trimmed);
      startResendCountdown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      const status = err?.response?.status;
      if (status === 429) {
        const retrySeconds = extractRetryAfterSeconds(err);
        if (retrySeconds > 0) {
          startCountdown(retrySeconds);
        }
        setServerError(
          extractErrorMessage(err, 'Too many reset requests. Please wait before trying again.')
        );
      } else if (status === 404) {
        // Never reveal whether an email exists in the system
        setSubmittedEmail(trimmed);
        startResendCountdown(RESEND_COOLDOWN_SECONDS);
      } else {
        setServerError(
          extractErrorMessage(err, 'Could not process your request right now. Please try again.')
        );
      }
    } finally {
      submitLockRef.current = false;
      resetTurnstile();
      setSubmitting(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendResetRequest(email);
  };

  const handleResend = () => {
    if (isResendCoolingDown || isCoolingDown || submitting) return;
    sendResetRequest(submittedEmail || email);
  };

  const hasSucceeded = Boolean(submittedEmail);
  const resendBlocked = submitting || isCoolingDown || isResendCoolingDown;
  const effectiveWait = Math.max(secondsLeft, resendSecondsLeft);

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
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-stone-900 dark:text-stone-100">
            Forgot your password?
          </h1>
          <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
            Enter your email address and we&apos;ll send you a link to reset your password.
          </p>

          {(serverError || isCoolingDown) && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p>{serverError || 'Too many reset requests. Please wait before trying again.'}</p>
                {isCoolingDown && (
                  <p className="mt-1 text-xs font-bold tabular-nums">
                    Please wait {secondsLeft}s before trying again.
                  </p>
                )}
              </div>
            </div>
          )}

          {hasSucceeded && (
            <div
              role="status"
              aria-live="polite"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              <p>{SUCCESS_MESSAGE}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            {/* Hidden honeypot field for automated bot detection */}
            <div
              aria-hidden="true"
              className="pointer-events-none fixed -left-[9999px] top-0 h-0 w-0 overflow-hidden opacity-0"
            >
              <label htmlFor="forgot-hp">Website</label>
              <input
                id="forgot-hp"
                type="text"
                name="hp"
                value={hp}
                onChange={(e) => setHp(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
              />
            </div>

            <div>
              <label
                htmlFor="forgot-email"
                className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
              >
                Email address
              </label>
              <input
                id="forgot-email"
                type="email"
                name="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (emailError) setEmailError('');
                  if (serverError && !isCoolingDown) setServerError('');
                }}
                aria-invalid={Boolean(emailError)}
                aria-describedby={emailError ? 'forgot-email-error' : undefined}
                placeholder="you@example.com"
                className={`${INPUT_BASE} ${
                  emailError
                    ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                    : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
                }`}
              />
              {emailError && (
                <p id="forgot-email-error" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
                  {emailError}
                </p>
              )}
            </div>

            {/* Optional Cloudflare Turnstile widget */}
            {turnstileSiteKey && (
              <div className="pt-1">
                <div ref={turnstileContainerRef} className="min-h-[65px] overflow-x-auto" />
                {turnstileError && (
                  <p role="alert" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
                    {turnstileError}
                  </p>
                )}
              </div>
            )}

            {!hasSucceeded ? (
              <button
                type="submit"
                disabled={submitting || isCoolingDown}
                className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-orange-700 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-orange-600 dark:hover:bg-orange-500"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {isCoolingDown
                  ? `Try again in ${secondsLeft}s`
                  : submitting
                    ? 'Sending reset link...'
                    : 'Send reset link'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleResend}
                disabled={resendBlocked}
                className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-3 text-sm font-bold text-stone-800 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {effectiveWait > 0
                  ? `Resend link in ${effectiveWait}s`
                  : submitting
                    ? 'Sending...'
                    : 'Resend reset link'}
              </button>
            )}
          </form>

          <p className="mt-6 text-center text-sm text-stone-600 dark:text-stone-400">
            Remembered your password?{' '}
            <Link
              to="/login"
              className="inline-flex min-h-[44px] items-center font-bold text-orange-700 hover:underline dark:text-orange-400"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default ForgotPasswordPage;
