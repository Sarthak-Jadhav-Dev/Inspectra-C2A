"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api, getStoredToken, setStoredToken } from "./api";
import type { User } from "./types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  completeOAuth: (token: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const { user: fetched } = await api.auth.me();
      setUser(fetched);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (getStoredToken()) {
      void refreshUser();
    } else {
      // Still attempt cookie-based session silently
      api.auth
        .me()
        .then(({ user: fetched }) => setUser(fetched))
        .catch(() => setUser(null))
        .finally(() => setLoading(false));
    }
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const { token, user: loggedIn } = await api.auth.login({ email, password });
    setStoredToken(token);
    setUser(loggedIn);
  }, []);

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const { token, user: created } = await api.auth.register({
        name,
        email,
        password,
      });
      setStoredToken(token);
      setUser(created);
    },
    [],
  );

  const completeOAuth = useCallback(async (token: string) => {
    setStoredToken(token);
    const { user: fetched } = await api.auth.me();
    setUser(fetched);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // Ignore network errors on logout
    }
    setStoredToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, login, register, completeOAuth, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
