import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import apiClient, {
  AUTH_USER_KEY,
  getStoredToken,
  setStoredToken,
} from '../api/client';
import { cachedGet, clearDataCache } from '../api/dataCache';
import { ENDPOINTS } from '../api/endpoints';
import { unwrapApiResponse, extractErrorMessage } from '../api/adapters';
import { poller } from '../realtime/poller';
import { socketClient } from '../realtime/socketClient';
import { clearPendingPaymentContext } from '../utils/paymentRecovery';
import { useToast } from './ToastContext';

const AuthContext = createContext(null);

export function normalizeRole(rawRole) {
  const value = String(rawRole || '').trim().toLowerCase();
  if (value === 'vendor' || value === 'admin') return value;
  return 'user';
}

function withNormalizedRole(rawUser) {
  if (!rawUser || typeof rawUser !== 'object') return rawUser;
  return {
    ...rawUser,
    role: normalizeRole(rawUser.role),
  };
}

function readStoredUser() {
  try {
    // Support migration from legacy "user" key if present
    const raw = localStorage.getItem(AUTH_USER_KEY) || localStorage.getItem('user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && (parsed.email || parsed.username)) {
      return withNormalizedRole(parsed);
    }
    return null;
  } catch {
    try {
      localStorage.removeItem(AUTH_USER_KEY);
      localStorage.removeItem('user');
    } catch {
      // Ignore storage errors
    }
    return null;
  }
}

function writeStoredUser(user) {
  try {
    if (user) {
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
      localStorage.removeItem('user');
    } else {
      localStorage.removeItem(AUTH_USER_KEY);
      localStorage.removeItem('user');
    }
  } catch {
    // Ignore storage errors
  }
}

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const toast = useToast();

  const [token, setToken] = useState(() => getStoredToken());
  const [user, setUser] = useState(() => (getStoredToken() ? readStoredUser() : null));
  const [authLoading, setAuthLoading] = useState(() => Boolean(getStoredToken()));

  const clearSession = useCallback(() => {
    setStoredToken('');
    writeStoredUser(null);
    clearPendingPaymentContext();
    setToken('');
    setUser(null);
    clearDataCache();
    poller.stopAll();
    socketClient.disconnect();
  }, []);

  const refreshUser = useCallback(async () => {
    const existingToken = getStoredToken();
    if (!existingToken) {
      clearSession();
      setAuthLoading(false);
      return null;
    }

    try {
      const responseData = await cachedGet(ENDPOINTS.AUTH.ME, { force: true });
      const data = unwrapApiResponse(responseData);
      const fetchedUser = data.user || (data.email ? data : null);
      if (fetchedUser) {
        const normalizedUser = withNormalizedRole(fetchedUser);
        writeStoredUser(normalizedUser);
        setUser(normalizedUser);
        setToken(existingToken);
        return normalizedUser;
      }
      return null;
    } catch (error) {
      // If token was explicitly rejected (401/403), clear the session.
      // If backend is simply offline locally, preserve cached user so UI stays inspectable.
      const status = error.response?.status;
      if (status === 401 || status === 403) {
        clearSession();
      }
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    if (getStoredToken()) {
      refreshUser();
    } else {
      setAuthLoading(false);
    }
  }, [refreshUser]);

  // Listen for 401 session expiry from Axios interceptor
  useEffect(() => {
    const handleAuthExpired = (event) => {
      clearSession();
      toast.warning(event.detail?.message || 'Your session expired. Please sign in again.');
      navigate('/login', { replace: true });
    };

    window.addEventListener('auth:expired', handleAuthExpired);
    return () => window.removeEventListener('auth:expired', handleAuthExpired);
  }, [clearSession, navigate, toast]);

  const login = useCallback(async ({ email, password }) => {
    const response = await apiClient.post(ENDPOINTS.AUTH.LOGIN, {
      email: email.trim(),
      password,
    });
    const data = unwrapApiResponse(response.data);
    const nextToken = data.token || response.data?.token;
    const rawUser =
      data.user ||
      (data.username
        ? { id: data.id || data._id, username: data.username, email: email.trim(), role: data.role || 'user' }
        : null);
    const hasExplicitRole =
      typeof rawUser?.role === 'string' && rawUser.role.trim().length > 0;
    let resolvedUser = rawUser ? withNormalizedRole(rawUser) : null;

    if (!nextToken || !resolvedUser) {
      throw new Error(response.data?.message || 'Unexpected login response from server.');
    }

    clearDataCache();
    clearPendingPaymentContext();
    setStoredToken(nextToken);

    // If the login response omits user.role, verify the authoritative role via /api/auth/me.
    // Fails closed: if verification fails with network/5xx, keep normalized default 'user'.
    if (!hasExplicitRole) {
      try {
        const meResponse = await cachedGet(ENDPOINTS.AUTH.ME, { force: true });
        const meData = unwrapApiResponse(meResponse);
        const meUser = meData.user || (meData.email ? meData : null);
        if (meUser) {
          resolvedUser = withNormalizedRole(meUser);
        }
      } catch (meError) {
        const status = meError?.response?.status;
        if (status === 401 || status === 403) {
          clearSession();
          throw meError;
        }
      }
    }

    writeStoredUser(resolvedUser);
    setToken(nextToken);
    setUser(resolvedUser);
    return { token: nextToken, user: resolvedUser };
  }, [clearSession]);

  const register = useCallback(
    async ({ username, email, password, role, hp = '', formTs, turnstileToken }) => {
      const payload = {
        username: username.trim(),
        email: email.trim(),
        password,
        hp: String(hp ?? ''),
        formTs: Number.isFinite(Number(formTs)) ? Number(formTs) : Date.now(),
        ...(role === 'vendor' ? { role: 'vendor' } : {}),
        ...(turnstileToken ? { turnstileToken } : {}),
      };

      const response = await apiClient.post(ENDPOINTS.AUTH.REGISTER, payload);
      const data = unwrapApiResponse(response.data);
      const nextToken = data.token || response.data?.token;
      const rawUser = data.user || null;
      const nextUser = rawUser
        ? withNormalizedRole({ ...rawUser, role: rawUser.role || (role === 'vendor' ? 'vendor' : 'user') })
        : null;

      if (nextToken && nextUser) {
        clearDataCache();
        clearPendingPaymentContext();
        setStoredToken(nextToken);
        writeStoredUser(nextUser);
        setToken(nextToken);
        setUser(nextUser);
      }

      return {
        token: nextToken || null,
        user: nextUser,
        message: response.data?.message || 'Account created successfully!',
      };
    },
    []
  );

  const becomeVendor = useCallback(async () => {
    const existingToken = getStoredToken();
    if (!existingToken || !user) {
      throw new Error('Please sign in with your customer account to continue.');
    }

    const currentRole = normalizeRole(user.role);
    if (currentRole === 'vendor') {
      throw new Error('Your account is already registered as a restaurant owner.');
    }
    if (currentRole === 'admin') {
      throw new Error('Admin accounts cannot switch to a restaurant owner account here.');
    }

    const response = await apiClient.post(ENDPOINTS.AUTH.BECOME_VENDOR, {});
    const data = unwrapApiResponse(response.data);
    const nextToken =
      typeof data.token === 'string' && data.token.trim()
        ? data.token.trim()
        : typeof response.data?.token === 'string' && response.data.token.trim()
          ? response.data.token.trim()
          : '';

    let rawUser = null;
    if (data.user && typeof data.user === 'object') {
      rawUser = data.user;
    } else if (data.email || data.username || data.role) {
      rawUser = {
        ...user,
        ...(data.id || data._id ? { id: data.id || data._id } : {}),
        ...(data.username ? { username: data.username } : {}),
        ...(data.email ? { email: data.email } : {}),
        ...(data.role ? { role: data.role } : {}),
      };
    }

    const hasExplicitRole =
      typeof rawUser?.role === 'string' && rawUser.role.trim().length > 0;

    const activeToken = nextToken || existingToken;
    clearDataCache();
    if (nextToken) {
      setStoredToken(nextToken);
    }

    let resolvedUser = rawUser ? withNormalizedRole(rawUser) : null;

    if (!resolvedUser || !hasExplicitRole) {
      try {
        const meResponse = await cachedGet(ENDPOINTS.AUTH.ME, { force: true });
        const meData = unwrapApiResponse(meResponse);
        const meUser = meData.user || (meData.email ? meData : null);
        if (meUser) {
          resolvedUser = withNormalizedRole(meUser);
        }
      } catch (meError) {
        const status = meError?.response?.status;
        if (status === 401 || status === 403) {
          clearSession();
        }
        throw meError;
      }
    }

    if (!resolvedUser || resolvedUser.role !== 'vendor') {
      throw new Error(
        response.data?.message ||
          'Could not confirm your restaurant owner status. Please refresh or sign in again.'
      );
    }

    writeStoredUser(resolvedUser);
    setToken(activeToken);
    setUser(resolvedUser);

    return {
      token: activeToken,
      user: resolvedUser,
      restaurant: data.restaurant || null,
      message:
        response.data?.message ||
        'Your account now has restaurant owner access. Complete your restaurant profile to await admin approval.',
    };
  }, [user, clearSession]);

  const forgotPassword = useCallback(
    async (email, { hp = '', formTs, turnstileToken } = {}) => {
      const payload = {
        email: String(email || '').trim(),
        hp: String(hp ?? ''),
        formTs: Number.isFinite(Number(formTs)) ? Number(formTs) : Date.now(),
        ...(turnstileToken ? { turnstileToken } : {}),
      };
      const response = await apiClient.post(ENDPOINTS.AUTH.FORGOT_PASSWORD, payload);
      return response.data;
    },
    []
  );

  const resetPassword = useCallback(
    async (resetToken, newPassword) => {
      const response = await apiClient.post(ENDPOINTS.AUTH.RESET_PASSWORD, {
        token: resetToken,
        newPassword,
      });
      clearSession();
      return response.data;
    },
    [clearSession]
  );

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const response = await apiClient.post(ENDPOINTS.AUTH.CHANGE_PASSWORD, {
      currentPassword,
      newPassword,
    });
    const data = unwrapApiResponse(response.data);
    const nextToken = data.token || response.data?.data?.token || response.data?.token;
    if (nextToken) {
      setStoredToken(nextToken);
      setToken(nextToken);
    }
    return response.data;
  }, []);

  const logout = useCallback(
    (redirectTo = '/') => {
      clearSession();
      try {
        localStorage.removeItem('saved_delivery_address_v1');
      } catch {
        // Ignore storage errors
      }
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('auth:logout'));
      }
      toast.info('You have been signed out.');
      if (redirectTo) {
        navigate(redirectTo);
      }
    },
    [clearSession, navigate, toast]
  );

  const role = token && user ? normalizeRole(user.role) : null;
  const isVendor = Boolean(token && user && role === 'vendor');

  const value = useMemo(
    () => ({
      user,
      token,
      role,
      isVendor,
      isAuthenticated: Boolean(token && user),
      authLoading,
      login,
      register,
      becomeVendor,
      forgotPassword,
      resetPassword,
      changePassword,
      logout,
      refreshUser,
      extractErrorMessage,
    }),
    [
      user,
      token,
      role,
      isVendor,
      authLoading,
      login,
      register,
      becomeVendor,
      forgotPassword,
      resetPassword,
      changePassword,
      logout,
      refreshUser,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
