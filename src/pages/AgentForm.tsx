import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import toast from "react-hot-toast";
import { Layout } from "../components/Layout";
import { FieldError } from "../components/FieldError";
import { useAuth } from "../contexts/AuthContext";
import { useLeadContext } from "../contexts/LeadContext";
import { api } from "../lib/api";
import { EMAIL_REGEX, inputStateClass } from "../lib/validation";

type AgentFormErrors = Partial<Record<"name" | "email", string>>;

export function AgentForm() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { refreshAgents } = useLeadContext();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<AgentFormErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const isAdmin = user?.role === "Admin";

  const clearError = (field: keyof AgentFormErrors) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: AgentFormErrors = {};
    if (name.trim().length < 2) {
      nextErrors.name = name.trim()
        ? "Name must be at least 2 characters."
        : "Full name is required.";
    }
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      nextErrors.email = "Work email is required.";
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      document.getElementById(nextErrors.name ? "agent-name" : "agent-email")?.focus();
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      await api.createAgent({
        name: name.trim(),
        email: trimmedEmail,
      });
      toast.success("Sales agent added");
      await refreshAgents();
      navigate("/salesAgent");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to add agent";
      if (msg.toLowerCase().includes("email")) {
        setErrors({ email: msg });
        document.getElementById("agent-email")?.focus();
      }
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout breadcrumb="Add Sales Agent" section="Team" action={null}>
      <div className="max-w-xl mx-auto space-y-6">
        <Link
          to="/salesAgent"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Sales Agents</span>
        </Link>

        {!isAdmin ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center space-y-2">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Admin access required
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Only workspace Admins can add or remove sales agents.
            </p>
          </div>
        ) : (
          <>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                Add Sales Agent
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Register a new sales team member to assign leads and log comments.
              </p>
            </div>

            <form
              onSubmit={handleSubmit}
              noValidate
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 sm:p-8 space-y-5"
            >
              <div>
                <label
                  htmlFor="agent-name"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="agent-name"
                  type="text"
                  maxLength={80}
                  autoComplete="name"
                  value={name}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? "agent-name-error" : undefined}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearError("name");
                  }}
                  placeholder="e.g. Priya Sharma"
                  className={`w-full px-3.5 py-2.5 text-sm border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors ${inputStateClass(Boolean(errors.name))}`}
                />
                <FieldError id="agent-name-error" message={errors.name} />
              </div>

              <div>
                <label
                  htmlFor="agent-email"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Work Email
                </label>
                <input
                  id="agent-email"
                  type="email"
                  inputMode="email"
                  maxLength={120}
                  autoComplete="email"
                  value={email}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "agent-email-error" : undefined}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearError("email");
                  }}
                  placeholder="priya.sharma@company.com"
                  className={`w-full px-3.5 py-2.5 text-sm border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors ${inputStateClass(Boolean(errors.email))}`}
                />
                <FieldError id="agent-email-error" message={errors.email} />
              </div>

              <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div>
                  {(name || email) && (
                    <button
                      type="button"
                      onClick={() => {
                        setName("");
                        setEmail("");
                        setErrors({});
                      }}
                      className="px-3 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <Link
                    to="/salesAgent"
                    className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                  >
                    Cancel
                  </Link>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? "Adding..." : "Add Agent"}
                  </button>
                </div>
              </div>
            </form>
          </>
        )}
      </div>
    </Layout>
  );
}
