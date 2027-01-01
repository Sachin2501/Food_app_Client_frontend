import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Mail,
  ShieldAlert,
  Store,
  User as UserIcon,
} from 'lucide-react';
import TopBar from '../components/TopBar';
import Footer from '../../components/Footer';
import PageTransition from '../../components/PageTransition';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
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

const AccountPage = () => {
  const { user, isVendor, logout, changePassword } = useAuth();
  const toast = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const { secondsLeft, isCoolingDown, startCountdown } = useRetryCountdown();

  const passwordAssessment = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);

  const validate = () => {
    const nextErrors = {};
    if (!currentPassword) {
      nextErrors.currentPassword = 'Please enter your current password.';
    }
    if (!passwordAssessment.valid) {
      nextErrors.newPassword = passwordAssessment.error;
    } else if (currentPassword && newPassword === currentPassword) {
      nextErrors.newPassword = 'New password must be different from your current password.';
    }
    if (!confirmPassword) {
      nextErrors.confirmPassword = 'Please confirm your new password.';
    } else if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current || submitting || isCoolingDown) return;
    if (!validate()) return;

    submitLockRef.current = true;
    setSubmitting(true);
    setServerError('');

    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
      setErrors({});
      toast.success('Your password has been updated.');
    } catch (err) {
      const status = err?.response?.status;
      if (status === 429) {
        const retrySeconds = extractRetryAfterSeconds(err);
        if (retrySeconds > 0) startCountdown(retrySeconds);
        setServerError(
          extractErrorMessage(err, 'Too many attempts. Please wait before trying again.')
        );
      } else {
        const message = extractErrorMessage(err, 'Could not update your password. Please try again.');
        const isCurrentPwdError =
          status === 401 ||
          status === 403 ||
          /current|old|incorrect|wrong/i.test(message);

        if (isCurrentPwdError) {
          setErrors((prev) => ({
            ...prev,
            currentPassword: message || 'Current password is incorrect.',
          }));
        } else {
          setServerError(message);
        }
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 dark:bg-stone-950">
      <TopBar />

      <PageTransition className="flex-1">
        <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
          <Link
            to="/dashboard"
            className="mb-4 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-stone-600 transition-colors hover:text-orange-700 dark:text-stone-400 dark:hover:text-orange-400"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to dashboard
          </Link>

          <div className="space-y-6">
            {/* Profile Section (Read-only) */}
            <section
              aria-labelledby="profile-heading"
              className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 dark:border-stone-700 dark:bg-stone-900"
            >
              <div className="flex flex-col justify-between gap-4 border-b border-stone-200 pb-5 sm:flex-row sm:items-center dark:border-stone-800">
                <div>
                  <h1
                    id="profile-heading"
                    className="font-[var(--font-display)] text-2xl font-bold text-stone-900 dark:text-stone-100"
                  >
                    Profile
                  </h1>
                  <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                    Your account details are read-only.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isVendor && (
                    <Link
                      to="/vendor"
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-orange-700 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
                    >
                      <Store className="h-4 w-4" aria-hidden="true" />
                      Switch to Restaurant Dashboard
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => logout('/')}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-red-200 px-4 py-2.5 text-sm font-bold text-red-700 transition-colors hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Log out
                  </button>
                </div>
              </div>

              <dl className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2">
                <div>
                  <dt className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
                    <UserIcon className="h-4 w-4" aria-hidden="true" />
                    Full Name
                  </dt>
                  <dd className="mt-1.5 text-base font-bold text-stone-900 dark:text-stone-100">
                    {user?.username || '—'}
                  </dd>
                </div>

                <div className="min-w-0">
                  <dt className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
                    <Mail className="h-4 w-4" aria-hidden="true" />
                    Email Address
                  </dt>
                  <dd className="mt-1.5 truncate text-base font-bold text-stone-900 dark:text-stone-100">
                    {user?.email || '—'}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Change Password Section */}
            <section
              aria-labelledby="change-password-heading"
              className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 dark:border-stone-700 dark:bg-stone-900"
            >
              <h2
                id="change-password-heading"
                className="font-[var(--font-display)] text-xl font-bold text-stone-900 dark:text-stone-100"
              >
                Change Password
              </h2>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                Update your password without signing out of this session.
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

              <form onSubmit={handleSubmit} noValidate className="mt-6 max-w-md space-y-4">
                <div>
                  <label
                    htmlFor="account-current-password"
                    className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
                  >
                    Current password
                  </label>
                  <div className="relative">
                    <input
                      id="account-current-password"
                      type={showCurrent ? 'text' : 'password'}
                      name="currentPassword"
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => {
                        setCurrentPassword(e.target.value);
                        if (errors.currentPassword) {
                          setErrors((prev) => ({ ...prev, currentPassword: '' }));
                        }
                        if (serverError && !isCoolingDown) setServerError('');
                      }}
                      aria-invalid={Boolean(errors.currentPassword)}
                      aria-describedby={
                        errors.currentPassword ? 'account-current-password-error' : undefined
                      }
                      placeholder="Enter your current password"
                      className={`${INPUT_BASE} pr-12 ${
                        errors.currentPassword
                          ? 'border-red-600 focus:border-red-600 dark:border-red-500 dark:focus:border-red-400'
                          : 'border-stone-300 focus:border-orange-700 dark:border-stone-700 dark:focus:border-orange-400'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrent((prev) => !prev)}
                      aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                      className="absolute right-0.5 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-stone-500 transition-colors hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                    >
                      {showCurrent ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {errors.currentPassword && (
                    <p
                      id="account-current-password-error"
                      role="alert"
                      className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400"
                    >
                      {errors.currentPassword}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="account-new-password"
                    className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
                  >
                    New password
                  </label>
                  <div className="relative">
                    <input
                      id="account-new-password"
                      type={showNew ? 'text' : 'password'}
                      name="newPassword"
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (errors.newPassword) {
                          setErrors((prev) => ({ ...prev, newPassword: '' }));
                        }
                        if (serverError && !isCoolingDown) setServerError('');
                      }}
                      aria-invalid={Boolean(errors.newPassword)}
                      aria-describedby={
                        errors.newPassword
                          ? 'account-new-password-error account-new-password-hint'
                          : 'account-new-password-hint'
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
                      onClick={() => setShowNew((prev) => !prev)}
                      aria-label={showNew ? 'Hide new password' : 'Show new password'}
                      className="absolute right-0.5 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-stone-500 transition-colors hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                    >
                      {showNew ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {errors.newPassword && (
                    <p
                      id="account-new-password-error"
                      role="alert"
                      className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-400"
                    >
                      {errors.newPassword}
                    </p>
                  )}

                  {/* Live Password Strength Hint */}
                  <div id="account-new-password-hint" className="mt-2.5 space-y-2">
                    {newPassword.length > 0 && (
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
                            newPassword.length > 0 && passwordAssessment.checks.notCommon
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
                    htmlFor="account-confirm-password"
                    className="mb-1.5 block text-sm font-bold text-stone-800 dark:text-stone-200"
                  >
                    Confirm new password
                  </label>
                  <div className="relative">
                    <input
                      id="account-confirm-password"
                      type={showConfirm ? 'text' : 'password'}
                      name="confirmPassword"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (errors.confirmPassword) {
                          setErrors((prev) => ({ ...prev, confirmPassword: '' }));
                        }
                      }}
                      aria-invalid={Boolean(errors.confirmPassword)}
                      aria-describedby={
                        errors.confirmPassword ? 'account-confirm-password-error' : undefined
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
                      id="account-confirm-password-error"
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
                  className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-orange-700 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto sm:px-6 dark:bg-orange-600 dark:hover:bg-orange-500"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {isCoolingDown
                    ? `Try again in ${secondsLeft}s`
                    : submitting
                      ? 'Updating password...'
                      : 'Update password'}
                </button>
              </form>
            </section>
          </div>
        </main>
      </PageTransition>

      <Footer />
    </div>
  );
};

export default AccountPage;
