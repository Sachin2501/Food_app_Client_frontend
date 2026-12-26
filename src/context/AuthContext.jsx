import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import apiClient, {
  AUTH_USER_KEY,
  getStoredToken,
  setStoredToken,
} from '../api/client';
import { cachedGet, clearDataCache, invalidateCache } from '../api/dataCache';
import { ENDPOINTS } from '../api/endpoints';
import { unwrapApiResponse, extractErrorMessage } from '../api/adapters';
import { poller } from '../realtime/poller';
import { socketClient } from '../realtime/socketClient';
import { useToast } from './ToastContext';

const AuthContext = createContext(null);

function readStoredUser() {
  try {
    // Support migration from legacy "user" key if present
    const raw = localStorage.getItem(AUTH_USER_KEY) || localStorage.getItem('user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && (parsed.email || parsed.username)) {
      return parsed;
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
      const responseData = await cachedGet(ENDPOINTS.AUTH.ME);
      const data = unwrapApiResponse(responseData);
      const fetchedUser = data.user || (data.email ? data : null);
      if (fetchedUser) {
        writeStoredUser(fetchedUser);
        setUser(fetchedUser);
        setToken(existingToken);
        return fetchedUser;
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
    const nextUser =
      data.user ||
      (data.username
        ? { id: data.id || data._id, username: data.username, email: email.trim(), role: data.role || 'customer' }
        : null);

    if (!nextToken || !nextUser) {
      throw new Error(response.data?.message || 'Unexpected login response from server.');
    }

    invalidateCache(ENDPOINTS.AUTH.ME);
    invalidateCache(ENDPOINTS.ORDERS.MY_ORDERS);
    setStoredToken(nextToken);
    writeStoredUser(nextUser);
    setToken(nextToken);
    setUser(nextUser);
    return { token: nextToken, user: nextUser };
  }, []);

  const register = useCallback(
    async ({ username, email, password, hp = '', formTs, turnstileToken }) => {
      const payload = {
        username: username.trim(),
        email: email.trim(),
        password,
        hp: String(hp ?? ''),
        formTs: Number.isFinite(Number(formTs)) ? Number(formTs) : Date.now(),
        ...(turnstileToken ? { turnstileToken } : {}),
      };

      const response = await apiClient.post(ENDPOINTS.AUTH.REGISTER, payload);
      const data = unwrapApiResponse(response.data);
      const nextToken = data.token || response.data?.token;
      const nextUser = data.user || null;

      if (nextToken && nextUser) {
        invalidateCache(ENDPOINTS.AUTH.ME);
        invalidateCache(ENDPOINTS.ORDERS.MY_ORDERS);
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

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(token && user),
      authLoading,
      login,
      register,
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
      authLoading,
      login,
      register,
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
