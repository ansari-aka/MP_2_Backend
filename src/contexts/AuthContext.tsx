import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api, getAuthToken, setAuthToken, setUnauthorizedHandler } from "../lib/api";
import type { AuthUser, SetupStatus } from "../types";

interface AuthContextValue {
  user: AuthUser | null;
  setupStatus: SetupStatus | null;
  checking: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshSetupStatus: () => Promise<void>;
  reconnectDatabase: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null);
  const [checking, setChecking] = useState(true);

  const logout = useCallback(() => {
    setAuthToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const refreshSetupStatus = useCallback(async () => {
    try {
      const status = await api.getSetupStatus();
      setSetupStatus(status);
    } catch (err) {
      setSetupStatus({
        mongoConfigured: false,
        mongoConnected: false,
        dbError: err instanceof Error ? err.message : "Unable to reach backend server.",
        hasAdmin: false,
        userCount: 0,
      });
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const initAuth = async () => {
      try {
        const token = getAuthToken();
        const [status, me] = await Promise.all([
          api.getSetupStatus().catch((err) => ({
            mongoConfigured: false,
            mongoConnected: false,
            dbError:
              err instanceof Error
                ? err.message
                : "Unable to reach backend server.",
            hasAdmin: false,
            userCount: 0,
          })),
          token
            ? api.getMe().catch(() => {
                setAuthToken(null);
                return null;
              })
            : Promise.resolve(null),
        ]);
        if (!active) return;
        setSetupStatus(status);
        if (me?.user) {
          setUser(me.user);
        }
      } finally {
        if (active) setChecking(false);
      }
    };
    initAuth();
    return () => {
      active = false;
    };
  }, []);

  const reconnectDatabase = useCallback(async () => {
    setChecking(true);
    try {
      await api.reconnectDb().catch(() => null);
      await refreshSetupStatus();
    } finally {
      setChecking(false);
    }
  }, [refreshSetupStatus]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login({ email, password });
    setAuthToken(res.token);
    setUser(res.user);
  }, []);

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const res = await api.register({ name, email, password });
      setAuthToken(res.token);
      setUser(res.user);
      const status = await api.getSetupStatus().catch(() => null);
      if (status) setSetupStatus(status);
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        setupStatus,
        checking,
        login,
        register,
        logout,
        refreshSetupStatus,
        reconnectDatabase,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
