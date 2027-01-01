import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import { Layout } from "../components/Layout";
import { AgentAvatar } from "../components/AgentAvatar";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { FieldError } from "../components/FieldError";
import { useAuth } from "../contexts/AuthContext";
import { useLeadContext } from "../contexts/LeadContext";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";
import { EMAIL_REGEX, inputStateClass } from "../lib/validation";
import type { AuthUser, UserRole } from "../types";

type CreateUserErrors = Partial<
  Record<"name" | "email" | "password" | "form", string>
>;

export function UsersManagement() {
  const { user: currentUser } = useAuth();
  const { refreshAgents } = useLeadContext();
  const isAdmin = currentUser?.role === "Admin";

  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AuthUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("Sales Agent");
  const [showPassword, setShowPassword] = useState(false);
  const [formErrors, setFormErrors] = useState<CreateUserErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await api.getUsers();
      setUsers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load user accounts");
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const adminCount = users.filter((u) => u.role === "Admin").length;

  const openModal = () => {
    setName("");
    setEmail("");
    setPassword("");
    setRole("Sales Agent");
    setShowPassword(false);
    setFormErrors({});
    setModalOpen(true);
  };

  const clearFieldError = (field: keyof CreateUserErrors) => {
    setFormErrors((prev) => {
      if (!prev[field] && !prev.form) return prev;
      const next = { ...prev };
      delete next[field];
      delete next.form;
      return next;
    });
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: CreateUserErrors = {};
    if (name.trim().length < 2) {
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
      nextErrors.password = "Temporary password is required.";
    } else if (password.length < 8) {
      nextErrors.password = "Password must be at least 8 characters.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      const firstId = nextErrors.name
        ? "new-user-name"
        : nextErrors.email
        ? "new-user-email"
        : "new-user-password";
      document.getElementById(firstId)?.focus();
      return;
    }

    setSubmitting(true);
    setFormErrors({});
    try {
      const created = await api.createUser({
        name: name.trim(),
        email: trimmedEmail,
        password,
        role,
      });
      setUsers((prev) => [created, ...prev]);
      await refreshAgents();
      setModalOpen(false);
      toast.success(`Created ${role} account for ${created.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create account";
      setFormErrors({ form: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (target: AuthUser, nextRole: UserRole) => {
    if (target.role === nextRole) return;
    setUpdatingId(target._id);
    try {
      const updated = await api.updateUserRole(target._id, nextRole);
      setUsers((prev) => prev.map((u) => (u._id === updated._id ? updated : u)));
      toast.success(`${updated.name} is now ${updated.role}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update role");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteUser(deleteTarget._id);
      setUsers((prev) => prev.filter((u) => u._id !== deleteTarget._id));
      toast.success(`Removed account for ${deleteTarget.name}`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove account");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Layout
      breadcrumb="Users & Roles"
      section="Team"
      action={
        isAdmin ? (
          <button
            type="button"
            onClick={openModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add User</span>
          </button>
        ) : null
      }
    >
      {!isAdmin ? (
        <div className="max-w-lg mx-auto py-16 text-center space-y-3">
          <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Admin access required
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Only workspace Admins can view user accounts, manage roles, or invite new team members.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                Users & Roles
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Manage sign-in accounts, promote or demote roles, and automatically provision linked sales agent profiles.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
              <span>
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  {users.length}
                </strong>{" "}
                total
              </span>
              <span>
                <strong className="font-mono text-blue-700 dark:text-blue-400">
                  {adminCount}
                </strong>{" "}
                {adminCount === 1 ? "admin" : "admins"}
              </span>
              <span>
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  {users.length - adminCount}
                </strong>{" "}
                agents
              </span>
            </div>
          </div>

          {error ? (
            <div className="p-5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          ) : loading ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="p-4 h-16 animate-pulse flex items-center gap-4">
                  <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800" />
                  <div className="h-3.5 w-60 bg-slate-100 dark:bg-slate-800 rounded" />
                </div>
              ))}
            </div>
          ) : users.length === 0 ? (
            <EmptyState
              title="No user accounts found"
              description="Add a user to grant Admin or Sales Agent access to the CRM."
            />
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[680px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 font-medium">User</th>
                      <th className="py-3 px-4 font-medium">Email</th>
                      <th className="py-3 px-4 font-medium">Role</th>
                      <th className="py-3 px-4 font-medium">Agent Profile</th>
                      <th className="py-3 px-4 font-medium text-right">Joined</th>
                      <th className="py-3 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    {users.map((u) => {
                      const isSelf = u._id === currentUser?._id;
                      const isLastAdmin = u.role === "Admin" && adminCount <= 1;
                      const disableRoleChange =
                        updatingId === u._id || isSelf || isLastAdmin;
                      return (
                        <tr
                          key={u._id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <AgentAvatar
                                agent={{ name: u.name, email: u.email }}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                  {u.name}
                                  {isSelf && (
                                    <span className="ml-2 text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                      (You)
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {u.email}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <select
                              aria-label={`Role for ${u.name}`}
                              value={u.role}
                              disabled={disableRoleChange}
                              onChange={(e) =>
                                void handleRoleChange(u, e.target.value as UserRole)
                              }
                              title={
                                isSelf
                                  ? "You cannot change your own role"
                                  : isLastAdmin
                                  ? "At least one Admin is required"
                                  : "Change user role"
                              }
                              className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <option value="Admin">Admin</option>
                              <option value="Sales Agent">Sales Agent</option>
                            </select>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {u.salesAgent ? "Linked" : "Unlinked"}
                          </td>
                          <td className="py-3 px-4 text-right text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {formatDate(u.createdAt)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={isSelf || isLastAdmin}
                              aria-label={`Remove ${u.name}`}
                              title={
                                isSelf
                                  ? "You cannot delete your own account"
                                  : isLastAdmin
                                  ? "Cannot remove the last Admin"
                                  : `Remove ${u.name}`
                              }
                              onClick={() => setDeleteTarget(u)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create User Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-user-modal-title"
          onClick={() => !submitting && setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="add-user-modal-title"
                  className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  Create User Account
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Creates sign-in credentials and links a matching sales agent profile automatically.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => !submitting && setModalOpen(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreateUser}
              noValidate
              className="mt-5 space-y-4"
            >
              {formErrors.form && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300"
                >
                  {formErrors.form}
                </div>
              )}

              <div>
                <label
                  htmlFor="new-user-name"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Full Name
                </label>
                <input
                  id="new-user-name"
                  type="text"
                  maxLength={80}
                  autoComplete="off"
                  value={name}
                  aria-invalid={Boolean(formErrors.name)}
                  aria-describedby={formErrors.name ? "new-user-name-error" : undefined}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearFieldError("name");
                  }}
                  placeholder="e.g. Priya Sharma"
                  className={`w-full px-3.5 py-2.5 text-sm border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${inputStateClass(
                    Boolean(formErrors.name)
                  )}`}
                />
                <FieldError id="new-user-name-error" message={formErrors.name} />
              </div>

              <div>
                <label
                  htmlFor="new-user-email"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Work Email
                </label>
                <input
                  id="new-user-email"
                  type="email"
                  inputMode="email"
                  maxLength={120}
                  autoComplete="off"
                  value={email}
                  aria-invalid={Boolean(formErrors.email)}
                  aria-describedby={
                    formErrors.email ? "new-user-email-error" : undefined
                  }
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearFieldError("email");
                  }}
                  placeholder="priya@company.com"
                  className={`w-full px-3.5 py-2.5 text-sm border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${inputStateClass(
                    Boolean(formErrors.email)
                  )}`}
                />
                <FieldError id="new-user-email-error" message={formErrors.email} />
              </div>

              <div>
                <label
                  htmlFor="new-user-password"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Temporary Password
                </label>
                <div className="relative">
                  <input
                    id="new-user-password"
                    type={showPassword ? "text" : "password"}
                    maxLength={128}
                    autoComplete="new-password"
                    value={password}
                    aria-invalid={Boolean(formErrors.password)}
                    aria-describedby={
                      formErrors.password ? "new-user-password-error" : undefined
                    }
                    onChange={(e) => {
                      setPassword(e.target.value);
                      clearFieldError("password");
                    }}
                    placeholder="Minimum 8 characters"
                    className={`w-full pl-3.5 pr-10 py-2.5 text-sm border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${inputStateClass(
                      Boolean(formErrors.password)
                    )}`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <FieldError
                  id="new-user-password-error"
                  message={formErrors.password}
                />
              </div>

              <div>
                <label
                  htmlFor="new-user-role"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Role
                </label>
                <select
                  id="new-user-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                >
                  <option value="Sales Agent">Sales Agent (assigned leads only)</option>
                  <option value="Admin">Admin (full workspace access)</option>
                </select>
              </div>

              <div className="pt-2 flex items-center justify-between gap-3">
                <div>
                  {(name || email || password) && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setName("");
                        setEmail("");
                        setPassword("");
                        setRole("Sales Agent");
                        setFormErrors({});
                      }}
                      className="px-2.5 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? "Creating..." : "Create Account"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove user account?"
        description={`"${deleteTarget?.name || ""}" (${deleteTarget?.email || ""}) will lose sign-in access immediately. Their sales agent record and historical leads remain intact.`}
        confirmLabel="Remove Account"
        destructive
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </Layout>
  );
}
