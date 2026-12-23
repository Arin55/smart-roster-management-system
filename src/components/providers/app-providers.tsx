"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import type { AuthSession } from "@/types/domain";

interface ToastItem {
  id: string;
  type: "success" | "error" | "info";
  title: string;
  description?: string;
}

interface ToastContextValue {
  toast: (t: Omit<ToastItem, "id">) => void;
}

const ToastContext = React.createContext<ToastContextValue>({ toast: () => {} });

export function useToast() {
  return React.useContext(ToastContext);
}

interface AuthContextValue {
  user: AuthSession | null;
  databaseMode: "supabase" | "local";
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue>({
  user: null,
  databaseMode: "local",
  loading: true,
  refresh: async () => {},
  logout: async () => {},
});

export function useAuth() {
  return React.useContext(AuthContext);
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const [user, setUser] = React.useState<AuthSession | null>(null);
  const [databaseMode, setDatabaseMode] = React.useState<"supabase" | "local">("local");
  const [loading, setLoading] = React.useState(true);

  const toast = React.useCallback((t: Omit<ToastItem, "id">) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { ...t, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const refresh = React.useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user ?? null);
        if (data.databaseMode) setDatabaseMode(data.databaseMode);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = React.useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    window.location.href = "/login";
  }, []);

  React.useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <NextThemesProvider attribute="class" defaultTheme="light" enableSystem>
      <ToastContext.Provider value={{ toast }}>
        <AuthContext.Provider value={{ user, databaseMode, loading, refresh, logout }}>
          {children}
          {/* Toast Container */}
          <div className="fixed bottom-4 right-4 z-[100] flex max-w-sm flex-col gap-2 no-print">
            {toasts.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-2.5 rounded-lg border border-border bg-card px-4 py-3 text-sm shadow-lg"
              >
                {item.type === "success" && (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                )}
                {item.type === "error" && (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                )}
                {item.type === "info" && (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" />
                )}
                <div className="flex-1">
                  <p className="text-xs font-semibold text-foreground">{item.title}</p>
                  {item.description && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {item.description}
                    </p>
                  )}
                </div>
                <button
                  onClick={() =>
                    setToasts((prev) => prev.filter((x) => x.id !== item.id))
                  }
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </AuthContext.Provider>
      </ToastContext.Provider>
    </NextThemesProvider>
  );
}
