import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, ArrowLeft, Check, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../api/adapters';
import {
  evaluatePasswordStrength,
  extractRetryAfterSeconds,
  MIN_PASSWORD_LENGTH,
} from '../../utils/security';
import { getTurnstileSiteKey, loadTurnstileScript } from '../../utils/turnstile';
import { useRetryCountdown } from '../../hooks/useRetryCountdown';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const INPUT_BASE =
  'min-h-[44px] w-full rounded-lg border bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-500 caret-orange-700 transition-colors focus:bg-stone-100 dark:bg-stone-950 dark:text-stone-100 dark:placeholder:text-stone-400 dark:caret-orange-400 dark:focus:bg-stone-800';

const Register = () => {
  const navigate = useNavigate();
  const { register } = useAuth();
  const toast = useToast();

  // Capture mount timestamp for anti-bot formTs verification
  const formTsRef = useRef(Date.now());
  const turnstileContainerRef = useRef(null);
  const turnstileWidgetIdRef = useRef(null);
  const turnstileSiteKey = getTurnstileSiteKey();

  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    hp: '',
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileError, setTurnstileError] = useState('');

  const { secondsLeft, isCoolingDown, startCountdown } = useRetryCountdown();

  const passwordAssessment = useMemo(
    () => evaluatePasswordStrength(formData.password),
    [formData.password]
  );

  // Lazy-load Cloudflare Turnstile ONLY on /register and ONLY when VITE_TURNSTILE_SITE_KEY is set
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

  const validate = () => {
    const nextErrors = {};
    if (!formData.username.trim()) {
      nextErrors.username = 'Please enter your full name.';
    } else if (formData.username.trim().length < 2) {
      nextErrors.username = 'Name must be at least 2 characters.';
    }

    if (!formData.email.trim()) {
      nextErrors.email = 'Please enter your email address.';
    } else if (!EMAIL_REGEX.test(formData.email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }

    if (!passwordAssessment.valid) {
      nextErrors.password = passwordAssessment.error;
    }

    if (turnstileSiteKey && !turnstileToken) {
      setTurnstileError('Please complete the verification check before continuing.');
      setErrors(nextErrors);
      return false;
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (serverError && !isCoolingDown) {
      setServerError('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || isCoolingDown) return;
    if (!validate()) return;

    setSubmitting(true);
    setServerError('');
    try {
      const result = await register({
        username: formData.username,
        email: formData.email,
        password: formData.password,
        hp: formData.hp,
        formTs: formTsRef.current,
        ...(turnstileSiteKey && turnstileToken ? { turnstileToken } : {}),
      });
      toast.success(result.message || 'Account created');
      if (result.token && result.user) {
        navigate('/dashboard', { replace: true });
      } else {
        navigate('/login', { replace: true });
      }
    } catch (err) {
      const retrySeconds = extractRetryAfterSeconds(err);
      if (retrySeconds > 0) {
        startCountdown(retrySeconds);
      }

      // Reset Turnstile widget so user can re-verify after an error
      if (turnstileWidgetIdRef.current !== null && window.turnstile?.reset) {
        try {
          window.turnstile.reset(turnstileWidgetIdRef.current);
          setTurnstileToken('');
        } catch {
          // Ignore widget reset errors
        }
      }

      const fallbackMessage =
        retrySeconds > 0
          ? 'Too many attempts. Please wait before trying again.'
          : 'Could not complete registration. Please check your details and try again.';
      const message = extractErrorMessage(err, fallbackMessage);
      setServerError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const strengthBarColors = {
    'Too weak': 'bg-red-600 dark:bg-red-500',
    Fair: 'bg-amber-600 dark:bg-amber-500',
    Good: 'bg-emerald-600 dark:bg-emerald-500',
    Strong: 'bg-emerald-700 dark:bg-emerald-400',
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-stone-50 px-4 py-10 dark:bg-stone-950">
      <div className="w-full max-w-md">
        <Link
          to="/"
          className="mb-4 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-stone-600 transition-colors hover:text-orange-700 dark:text-stone-400 dark:hover:text-orange-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to home
        </Link>

        <div className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8 dark:border-stone-800 dark:bg-stone-900">
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-stone-900 dark:text-stone-100">
            Create your account
          </h1>
          <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
            Save your delivery address, place orders, and follow live order updates.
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
            {/* Hidden honeypot field for automated bot detection */}
            <div
              aria-hidden="true"
              className="pointer-events-none fixed -left-[9999px] top-0 h-0 w-0 overflow-hidden opacity-0"
            >
              <label htmlFor="register-hp">Website</label>
              <input
                id="register-hp"
                type="text"
                name="hp"
                value={formData.hp}
                onChange={handleChange}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
              />
            </div>

            <div>
              <label
                htmlFor="register-username"
                className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
              >
                Full name
              </label>
              <input
                id="register-username"
                type="text"
                name="username"
                autoComplete="name"
                value={formData.username}
                onChange={handleChange}
                aria-invalid={Boolean(errors.username)}
                aria-describedby={errors.username ? 'register-username-error' : undefined}
                placeholder="Rahul Sharma"
                className={`${INPUT_BASE} ${
                  errors.username
                    ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                    : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
                }`}
              />
              {errors.username && (
                <p id="register-username-error" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
                  {errors.username}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="register-email"
                className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
              >
                Email address
              </label>
              <input
                id="register-email"
                type="email"
                name="email"
                autoComplete="email"
                value={formData.email}
                onChange={handleChange}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'register-email-error' : undefined}
                placeholder="you@example.com"
                className={`${INPUT_BASE} ${
                  errors.email
                    ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                    : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
                }`}
              />
              {errors.email && (
                <p id="register-email-error" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
                  {errors.email}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="register-password"
                className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="register-password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="new-password"
                  value={formData.password}
                  onChange={handleChange}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={
                    errors.password
                      ? 'register-password-error register-password-hint'
                      : 'register-password-hint'
                  }
                  placeholder={`At least ${MIN_PASSWORD_LENGTH} characters (letters & numbers)`}
                  className={`${INPUT_BASE} pr-12 ${
                    errors.password
                      ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                      : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-0.5 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-stone-500 transition-colors hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
              {errors.password && (
                <p id="register-password-error" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
                  {errors.password}
                </p>
              )}

              {/* Live Password Strength Hint */}
              <div id="register-password-hint" className="mt-2.5 space-y-2">
                {formData.password.length > 0 && (
                  <div className="flex items-center gap-2">
                    <div className="grid flex-1 grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((segment) => (
                        <span
                          key={segment}
                          className={`h-1.5 rounded-lg transition-colors ${
                            passwordAssessment.score >= segment
                              ? strengthBarColors[passwordAssessment.label]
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
                          : 'text-stone-400 dark:text-stone-500'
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
                          : 'text-stone-400 dark:text-stone-500'
                      }`}
                      aria-hidden="true"
                    />
                    Mix of letters and numbers
                  </li>
                  <li className="flex items-center gap-1.5">
                    <Check
                      className={`h-3.5 w-3.5 shrink-0 ${
                        formData.password.length > 0 && passwordAssessment.checks.notCommon
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-stone-400 dark:text-stone-500'
                      }`}
                      aria-hidden="true"
                    />
                    Not a common password
                  </li>
                </ul>
              </div>
            </div>

            {/* Optional Cloudflare Turnstile widget (loaded only when VITE_TURNSTILE_SITE_KEY is set) */}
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

            <button
              type="submit"
              disabled={submitting || isCoolingDown}
              className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-orange-700 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-orange-600 dark:hover:bg-orange-500"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {isCoolingDown
                ? `Try again in ${secondsLeft}s`
                : submitting
                  ? 'Creating account...'
                  : 'Create account'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-stone-600 dark:text-stone-400">
            Already have an account?{' '}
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

export default Register;
