import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Plus, X } from "lucide-react";
import toast from "react-hot-toast";
import { Layout } from "../components/Layout";
import { useAuth } from "../contexts/AuthContext";
import { useLeadContext } from "../contexts/LeadContext";
import { FieldError } from "../components/FieldError";
import { api } from "../lib/api";
import { EMAIL_REGEX, inputStateClass } from "../lib/validation";
import {
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  type LeadPriority,
  type LeadSource,
  type LeadStatus,
} from "../types";

type LeadFormErrors = Partial<
  Record<
    "name" | "salesAgent" | "timeToClose" | "dealValue" | "email" | "customTag",
    string
  >
>;

export function LeadForm() {
  const { leadId } = useParams<{ leadId: string }>();
  const isEditing = Boolean(leadId);
  const navigate = useNavigate();
  const { user } = useAuth();
  const { agents, tags, refreshLeads, refreshTags } = useLeadContext();

  const [name, setName] = useState("");
  const [source, setSource] = useState<LeadSource>("Website");
  const [salesAgent, setSalesAgent] = useState("");
  const [status, setStatus] = useState<LeadStatus>("New");
  const [priority, setPriority] = useState<LeadPriority>("Medium");
  const [timeToClose, setTimeToClose] = useState<string>("14");
  const [dealValue, setDealValue] = useState<string>("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [customTag, setCustomTag] = useState("");
  const [errors, setErrors] = useState<LeadFormErrors>({});
  const [loadingLead, setLoadingLead] = useState(isEditing);
  const [submitting, setSubmitting] = useState(false);

  const isAdmin = user?.role === "Admin";

  const clearError = (field: keyof LeadFormErrors) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  useEffect(() => {
    if (!isEditing && !salesAgent && agents.length > 0) {
      setSalesAgent(user?.salesAgent || agents[0]._id);
    }
  }, [isEditing, salesAgent, agents, user]);

  useEffect(() => {
    if (!leadId) return;
    setLoadingLead(true);
    api
      .getLead(leadId)
      .then((lead) => {
        setName(lead.name);
        setSource(lead.source);
        setSalesAgent(lead.salesAgent?._id || "");
        setStatus(lead.status);
        setPriority(lead.priority);
        setTimeToClose(String(lead.timeToClose));
        setDealValue(lead.dealValue ? String(lead.dealValue) : "");
        setCompany(lead.company || "");
        setEmail(lead.email || "");
        setPhone(lead.phone || "");
        setSelectedTags(lead.tags || []);
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : "Failed to load lead");
        navigate("/leadsOverview");
      })
      .finally(() => setLoadingLead(false));
  }, [leadId, navigate]);

  const toggleTag = (tagName: string) => {
    setSelectedTags((prev) =>
      prev.includes(tagName)
        ? prev.filter((t) => t !== tagName)
        : [...prev, tagName]
    );
  };

  const handleAddCustomTag = async () => {
    const trimmed = customTag.trim();
    if (!trimmed) {
      setErrors((prev) => ({
        ...prev,
        customTag: "Enter a tag name before adding.",
      }));
      return;
    }
    if (trimmed.length > 40) {
      setErrors((prev) => ({
        ...prev,
        customTag: "Tag name must be 40 characters or fewer.",
      }));
      return;
    }
    clearError("customTag");
    try {
      await api.createTag(trimmed);
      await refreshTags();
      if (!selectedTags.includes(trimmed)) {
        setSelectedTags((prev) => [...prev, trimmed]);
      }
      setCustomTag("");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create tag";
      setErrors((prev) => ({ ...prev, customTag: msg }));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: LeadFormErrors = {};

    if (!name.trim()) {
      nextErrors.name = "Lead name is required.";
    }
    if (!salesAgent) {
      nextErrors.salesAgent = "Please assign a sales agent.";
    }
    const parsedDays = Number(timeToClose);
    if (!timeToClose.trim()) {
      nextErrors.timeToClose = "Estimated time to close is required.";
    } else if (!Number.isInteger(parsedDays) || parsedDays <= 0) {
      nextErrors.timeToClose = "Enter a positive whole number of days.";
    } else if (parsedDays > 3650) {
      nextErrors.timeToClose = "Enter 3,650 days (10 years) or fewer.";
    }
    const parsedDealValue = dealValue.trim() ? Number(dealValue) : 0;
    if (
      dealValue.trim() &&
      (!Number.isFinite(parsedDealValue) || parsedDealValue < 0)
    ) {
      nextErrors.dealValue = "Enter a valid non-negative deal value.";
    } else if (parsedDealValue > 999_999_999) {
      nextErrors.dealValue = "Enter a deal value under $1,000,000,000.";
    }
    const trimmedEmail = email.trim();
    if (trimmedEmail && !EMAIL_REGEX.test(trimmedEmail)) {
      nextErrors.email = "Enter a valid contact email address.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      const firstId = nextErrors.name
        ? "lead-name"
        : nextErrors.email
        ? "lead-email"
        : nextErrors.salesAgent
        ? "lead-agent"
        : nextErrors.dealValue
        ? "lead-deal-value"
        : "lead-ttc";
      document.getElementById(firstId)?.focus();
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        source,
        salesAgent,
        status,
        priority,
        timeToClose: parsedDays,
        dealValue: parsedDealValue,
        company: company.trim(),
        email: trimmedEmail,
        phone: phone.trim(),
        tags: selectedTags,
      };
      if (isEditing && leadId) {
        await api.updateLead(leadId, payload);
        toast.success("Lead updated");
        await refreshLeads();
        navigate(`/leads/${leadId}`);
      } else {
        const created = await api.createLead(payload);
        toast.success("Lead created");
        await refreshLeads();
        navigate(`/leads/${created._id}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save lead");
    } finally {
      setSubmitting(false);
    }
  };

  const handleClearForm = () => {
    setName("");
    setSource("Website");
    setSalesAgent(user?.salesAgent || agents[0]?._id || "");
    setStatus("New");
    setPriority("Medium");
    setTimeToClose("14");
    setDealValue("");
    setCompany("");
    setEmail("");
    setPhone("");
    setSelectedTags([]);
    setCustomTag("");
    setErrors({});
  };

  const allTagNames = Array.from(
    new Set([...tags.map((t) => t.name), ...selectedTags])
  );

  return (
    <Layout
      breadcrumb={isEditing ? "Edit Lead" : "Add Lead"}
      section="Leads"
      action={null}
    >
      <div className="max-w-2xl mx-auto space-y-6">
        <Link
          to={isEditing && leadId ? `/leads/${leadId}` : "/leadsOverview"}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </Link>

        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {isEditing ? "Edit Lead" : "Create New Lead"}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Enter account details, owner assignment, and expected close window.
          </p>
        </div>

        {loadingLead ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 animate-pulse space-y-4">
            <div className="h-10 bg-slate-100 dark:bg-slate-800 rounded" />
            <div className="grid grid-cols-2 gap-4">
              <div className="h-10 bg-slate-100 dark:bg-slate-800 rounded" />
              <div className="h-10 bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
            <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded" />
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            noValidate
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 sm:p-8 space-y-6"
          >
            <div>
              <label
                htmlFor="lead-name"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Lead Name
              </label>
              <input
                id="lead-name"
                type="text"
                maxLength={120}
                autoComplete="organization"
                value={name}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? "lead-name-error" : undefined}
                onChange={(e) => {
                  setName(e.target.value);
                  clearError("name");
                }}
                placeholder="e.g. Acme Industrial Systems"
                className={`w-full px-3.5 py-2.5 text-sm border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${inputStateClass(
                  Boolean(errors.name)
                )}`}
              />
              <FieldError id="lead-name-error" message={errors.name} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label
                  htmlFor="lead-source"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Lead Source
                </label>
                <select
                  id="lead-source"
                  value={source}
                  onChange={(e) => setSource(e.target.value as LeadSource)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                >
                  {LEAD_SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="lead-agent"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Sales Agent
                </label>
                <select
                  id="lead-agent"
                  disabled={!isAdmin}
                  value={salesAgent}
                  aria-invalid={Boolean(errors.salesAgent)}
                  aria-describedby={
                    errors.salesAgent ? "lead-agent-error" : undefined
                  }
                  onChange={(e) => {
                    setSalesAgent(e.target.value);
                    clearError("salesAgent");
                  }}
                  className={`w-full px-3.5 py-2.5 text-sm border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 transition-colors ${inputStateClass(
                    Boolean(errors.salesAgent)
                  )}`}
                >
                  <option value="" disabled>
                    Select an agent
                  </option>
                  {agents.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <FieldError id="lead-agent-error" message={errors.salesAgent} />
                {!isAdmin && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {isEditing
                      ? "Only Admins can reassign lead ownership."
                      : "New leads are automatically assigned to you."}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="lead-status"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Status
                </label>
                <select
                  id="lead-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as LeadStatus)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                >
                  {LEAD_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="lead-priority"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Priority
                </label>
                <select
                  id="lead-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as LeadPriority)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                >
                  {LEAD_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="lead-ttc"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Estimated Time to Close (days)
                </label>
                <input
                  id="lead-ttc"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={3650}
                  step={1}
                  value={timeToClose}
                  aria-invalid={Boolean(errors.timeToClose)}
                  aria-describedby={
                    errors.timeToClose ? "lead-ttc-error" : undefined
                  }
                  onKeyDown={(e) => {
                    if (["e", "E", "+", "-", "."].includes(e.key)) {
                      e.preventDefault();
                    }
                  }}
                  onChange={(e) => {
                    setTimeToClose(e.target.value);
                    clearError("timeToClose");
                  }}
                  className={`w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-colors ${inputStateClass(
                    Boolean(errors.timeToClose)
                  )}`}
                />
                <FieldError id="lead-ttc-error" message={errors.timeToClose} />
              </div>

              <div>
                <label
                  htmlFor="lead-deal-value"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Deal Value (USD)
                </label>
                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono text-slate-400 pointer-events-none"
                  >
                    $
                  </span>
                  <input
                    id="lead-deal-value"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={999999999}
                    step="any"
                    value={dealValue}
                    aria-invalid={Boolean(errors.dealValue)}
                    aria-describedby={
                      errors.dealValue ? "lead-deal-value-error" : undefined
                    }
                    onKeyDown={(e) => {
                      if (["e", "E", "+", "-"].includes(e.key)) {
                        e.preventDefault();
                      }
                    }}
                    onChange={(e) => {
                      setDealValue(e.target.value);
                      clearError("dealValue");
                    }}
                    placeholder="25000"
                    className={`w-full pl-7 pr-3.5 py-2.5 text-sm font-mono tabular-nums border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${inputStateClass(
                      Boolean(errors.dealValue)
                    )}`}
                  />
                </div>
                <FieldError
                  id="lead-deal-value-error"
                  message={errors.dealValue}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label
                  htmlFor="lead-company"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Company
                </label>
                <input
                  id="lead-company"
                  type="text"
                  maxLength={100}
                  autoComplete="organization"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Acme Corp"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="lead-email"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Contact Email
                </label>
                <input
                  id="lead-email"
                  type="email"
                  inputMode="email"
                  maxLength={120}
                  autoComplete="email"
                  value={email}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "lead-email-error" : undefined}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearError("email");
                  }}
                  placeholder="contact@acme.com"
                  className={`w-full px-3.5 py-2.5 text-sm border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${inputStateClass(
                    Boolean(errors.email)
                  )}`}
                />
                <FieldError id="lead-email-error" message={errors.email} />
              </div>

              <div>
                <label
                  htmlFor="lead-phone"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Contact Phone
                </label>
                <input
                  id="lead-phone"
                  type="tel"
                  inputMode="tel"
                  maxLength={25}
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 555-0100"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                />
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Tags
              </div>
              {allTagNames.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {allTagNames.map((tagName) => {
                    const selected = selectedTags.includes(tagName);
                    return (
                      <button
                        key={tagName}
                        type="button"
                        onClick={() => toggleTag(tagName)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                          selected
                            ? "bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600"
                            : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"
                        }`}
                      >
                        <span>{tagName}</span>
                        {selected && <X className="w-3 h-3" />}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="max-w-sm">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      id="lead-custom-tag"
                      type="text"
                      maxLength={40}
                      value={customTag}
                      aria-invalid={Boolean(errors.customTag)}
                      aria-describedby={
                        errors.customTag ? "lead-tag-error" : undefined
                      }
                      onChange={(e) => {
                        setCustomTag(e.target.value);
                        clearError("customTag");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleAddCustomTag();
                        }
                      }}
                      placeholder="Create custom tag..."
                      className={`w-full pl-3 pr-8 py-2 text-sm border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${inputStateClass(
                        Boolean(errors.customTag)
                      )}`}
                    />
                    {customTag && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomTag("");
                          clearError("customTag");
                        }}
                        aria-label="Clear tag input"
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAddCustomTag()}
                    className="inline-flex items-center gap-1 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add</span>
                  </button>
                </div>
                <FieldError id="lead-tag-error" message={errors.customTag} />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div>
                {!isEditing && (
                  <button
                    type="button"
                    onClick={handleClearForm}
                    className="px-3 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
                  >
                    Clear Form
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3">
                <Link
                  to={isEditing && leadId ? `/leads/${leadId}` : "/leadsOverview"}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                >
                  Cancel
                </Link>
                <button
                  type="submit"
                  disabled={submitting || agents.length === 0}
                  className="px-5 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? "Saving..."
                    : isEditing
                    ? "Save Changes"
                    : "Create Lead"}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </Layout>
  );
}
