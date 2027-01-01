import { useState, type FormEvent } from "react";
import { Database, Eye, EyeOff, Moon, RefreshCw, Sun } from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../contexts/ThemeContext";
import { FieldError } from "../components/FieldError";
import { EMAIL_REGEX, inputStateClass } from "../lib/validation";

type AuthFormErrors = Partial<Record<"name" | "email" | "password" | "form", string>>;

export function AuthPage() {
  const { setupStatus, login, register, reconnectDatabase, checking } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const isFirstAdmin = Boolean(setupStatus?.mongoConnected && !setupStatus?.hasAdmin);
  const [mode, setMode] = useState<"login" | "register">(
    isFirstAdmin ? "register" : "login"
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<AuthFormErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const effectiveMode = isFirstAdmin ? "register" : mode;

  const clearError = (field: keyof AuthFormErrors) => {
    setErrors((prev) => {
      if (!prev[field] && !prev.form) return prev;
      const next = { ...prev };
      delete next[field];
      delete next.form;
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: AuthFormErrors = {};

    if (effectiveMode === "register" && name.trim().length < 2) {
      nextErrors.name = name.trim()
        ? "Full name must be at least 2 characters."
        : "Full name is required.";
    }
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      nextErrors.email = "Email address is required.";
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (!password) {
      nextErrors.password = "Password is required.";
    } else if (effectiveMode === "register" && password.length < 8) {
      nextErrors.password = "Password must be at least 8 characters.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      const firstId = nextErrors.name
        ? "auth-name"
        : nextErrors.email
        ? "auth-email"
        : "auth-password";
      document.getElementById(firstId)?.focus();
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      if (effectiveMode === "register") {
        await register(name.trim(), trimmedEmail, password);
        toast.success(
          isFirstAdmin
            ? "Admin workspace account created"
            : "Sales Agent account created"
        );
      } else {
        await login(trimmedEmail, password);
        toast.success("Signed in");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Authentication failed";
      setErrors({ form: msg });
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="h-16 px-6 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Anvaya CRM
        </span>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
        >
          {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-6">
          {!setupStatus?.mongoConnected ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-7 space-y-5">
              <div className="w-10 h-10 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 flex items-center justify-center text-amber-700 dark:text-amber-400">
                <Database className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  Connect MongoDB Atlas
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Local demo fallback data has been removed. Add your MongoDB Atlas connection string as{" "}
                  <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                    MONGODB
                  </code>{" "}
                  in your server environment (<code className="font-mono text-xs">.env</code>), then reconnect below.
                </p>
              </div>
              {setupStatus?.dbError && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-600 dark:text-slate-300 break-words">
                  {setupStatus.dbError}
                </div>
              )}
              <button
                type="button"
                disabled={checking}
                onClick={reconnectDatabase}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${checking ? "animate-spin" : ""}`} />
                <span>{checking ? "Checking connection..." : "Retry Connection"}</span>
              </button>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-7 space-y-6">
              <div className="space-y-1.5">
                <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  {isFirstAdmin
                    ? "Create Admin Account"
                    : effectiveMode === "register"
                    ? "Create Sales Agent Account"
                    : "Sign in to Anvaya CRM"}
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {isFirstAdmin
                    ? "No admin account exists yet in your MongoDB database. Claim the first Admin account to get started."
                    : effectiveMode === "register"
                    ? "New accounts start with the Sales Agent role. Admins can manage team members and roles."
                    : "Sign in with your workspace email and password to manage leads."}
                </p>
              </div>

              {!isFirstAdmin && (
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("login");
                      setErrors({});
                    }}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      effectiveMode === "login"
                        ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("register");
                      setErrors({});
                    }}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      effectiveMode === "register"
                        ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                    }`}
                  >
                    Register
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {errors.form && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300"
                  >
                    {errors.form}
                  </div>
                )}

                {effectiveMode === "register" && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      maxLength={80}
                      autoComplete="name"
                      value={name}
                      aria-invalid={Boolean(errors.name)}
                      aria-describedby={errors.name ? "auth-name-error" : undefined}
                      onChange={(e) => {
                        setName(e.target.value);
                        clearError("name");
                      }}
                      placeholder="Your full name"
                      className={`w-full px-3.5 py-2.5 text-sm border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors ${inputStateClass(Boolean(errors.name))}`}
                    />
                    <FieldError id="auth-name-error" message={errors.name} />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Email Address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    inputMode="email"
                    maxLength={120}
                    autoComplete="email"
                    value={email}
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={errors.email ? "auth-email-error" : undefined}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearError("email");
                    }}
                    placeholder="you@company.com"
                    className={`w-full px-3.5 py-2.5 text-sm border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors ${inputStateClass(Boolean(errors.email))}`}
                  />
                  <FieldError id="auth-email-error" message={errors.email} />
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? "text" : "password"}
                      maxLength={128}
                      autoComplete={
                        effectiveMode === "register" ? "new-password" : "current-password"
                      }
                      value={password}
                      aria-invalid={Boolean(errors.password)}
                      aria-describedby={errors.password ? "auth-password-error" : undefined}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        clearError("password");
                      }}
                      placeholder={
                        effectiveMode === "register"
                          ? "Minimum 8 characters"
                          : "Enter your password"
                      }
                      className={`w-full pl-3.5 pr-10 py-2.5 text-sm border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors ${inputStateClass(Boolean(errors.password))}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <FieldError id="auth-password-error" message={errors.password} />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? "Please wait..."
                    : isFirstAdmin
                    ? "Claim Admin Account"
                    : effectiveMode === "register"
                    ? "Create Account"
                    : "Sign In"}
                </button>
              </form>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
