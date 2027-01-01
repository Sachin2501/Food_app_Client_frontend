import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, ArrowLeft, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../api/adapters';
import { extractRetryAfterSeconds } from '../../utils/security';
import { useRetryCountdown } from '../../hooks/useRetryCountdown';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const INPUT_BASE =
  'min-h-[44px] w-full rounded-lg border bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-500 caret-orange-700 transition-colors focus:bg-stone-100 dark:bg-stone-950 dark:text-stone-100 dark:placeholder:text-stone-400 dark:caret-orange-400 dark:focus:bg-stone-800';

const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();
  const toast = useToast();

  const prefilledEmail =
    typeof location.state?.email === 'string'
      ? location.state.email.trim().slice(0, 254)
      : '';

  const [formData, setFormData] = useState({ email: prefilledEmail, password: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const { secondsLeft, isCoolingDown, startCountdown } = useRetryCountdown();

  const validate = () => {
    const nextErrors = {};
    if (!formData.email.trim()) {
      nextErrors.email = 'Please enter your email address.';
    } else if (!EMAIL_REGEX.test(formData.email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (!formData.password) {
      nextErrors.password = 'Please enter your password.';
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
      const { user } = await login(formData);
      toast.success(`Welcome back, ${user.username || 'friend'}!`);
      const fromPath = location.state?.from?.pathname || '';
      if (user.role === 'vendor') {
        const nextPath = fromPath.startsWith('/vendor') ? fromPath : '/vendor';
        navigate(nextPath, { replace: true });
      } else if (user.role === 'admin') {
        navigate('/', { replace: true });
      } else {
        const nextPath = fromPath && !fromPath.startsWith('/vendor') ? fromPath : '/dashboard';
        navigate(nextPath, { replace: true });
      }
    } catch (err) {
      const retrySeconds = extractRetryAfterSeconds(err);
      if (retrySeconds > 0) {
        startCountdown(retrySeconds);
      }

      const fallbackMessage =
        retrySeconds > 0
          ? 'Too many sign-in attempts. Please wait before trying again.'
          : 'Invalid email or password.';
      const message = extractErrorMessage(err, fallbackMessage);
      setServerError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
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
            Sign in to CraveLocal
          </h1>
          <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
            Sign in to view past orders, track deliveries, and check out faster.
          </p>

          {(serverError || isCoolingDown) && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p>{serverError || 'Too many sign-in attempts. Please wait before trying again.'}</p>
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
                htmlFor="login-email"
                className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
              >
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                name="email"
                autoComplete="email"
                value={formData.email}
                onChange={handleChange}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'login-email-error' : undefined}
                placeholder="you@example.com"
                className={`${INPUT_BASE} ${
                  errors.email
                    ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                    : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
                }`}
              />
              {errors.email && (
                <p id="login-email-error" role="alert" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
                  {errors.email}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  value={formData.password}
                  onChange={handleChange}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'login-password-error' : undefined}
                  placeholder="Enter your password"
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
                <p id="login-password-error" role="alert" className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400">
                  {errors.password}
                </p>
              )}
              <div className="mt-1 flex justify-end">
                <Link
                  to="/forgot-password"
                  className="inline-flex min-h-[44px] items-center text-sm font-bold text-orange-700 hover:text-orange-800 dark:text-orange-400 dark:hover:text-orange-300"
                >
                  Forgot password?
                </Link>
              </div>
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
                  ? 'Signing in...'
                  : 'Sign in'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-stone-600 dark:text-stone-400">
            New to CraveLocal?{' '}
            <Link
              to="/register"
              className="inline-flex min-h-[44px] items-center font-bold text-orange-700 hover:underline dark:text-orange-400"
            >
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Login;
