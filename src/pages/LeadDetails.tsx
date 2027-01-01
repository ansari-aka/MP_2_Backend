import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Activity, ArrowLeft, MessageSquare, Pencil, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { Layout } from "../components/Layout";
import { AgentAvatar } from "../components/AgentAvatar";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { FieldError } from "../components/FieldError";
import { useAuth } from "../contexts/AuthContext";
import { useLeadContext } from "../contexts/LeadContext";
import { api } from "../lib/api";
import { inputStateClass } from "../lib/validation";
import {
  formatCurrency,
  formatDate,
  formatRelativeDate,
  getPriorityTextClass,
  getStatusTextClass,
} from "../lib/format";
import {
  LEAD_STATUSES,
  type ActivityLogItem,
  type Lead,
  type LeadComment,
  type LeadStatus,
} from "../types";

export function LeadDetails() {
  const { leadId } = useParams<{ leadId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { agents, refreshLeads } = useLeadContext();

  const [lead, setLead] = useState<Lead | null>(null);
  const [comments, setComments] = useState<LeadComment[]>([]);
  const [activity, setActivity] = useState<ActivityLogItem[]>([]);
  const [sideTab, setSideTab] = useState<"comments" | "activity">("comments");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [author, setAuthor] = useState("");
  const [commentText, setCommentText] = useState("");
  const [commentErrors, setCommentErrors] = useState<
    Partial<Record<"author" | "commentText", string>>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const canModifyLead =
    Boolean(lead) &&
    (user?.role === "Admin" || user?.salesAgent === lead?.salesAgent?._id);

  const loadDetails = useCallback(async () => {
    if (!leadId) return;
    setLoading(true);
    setError(null);
    try {
      const [leadData, commentsData, activityData] = await Promise.all([
        api.getLead(leadId),
        api.getComments(leadId),
        api.getLeadActivity(leadId),
      ]);
      setLead(leadData);
      setComments(commentsData);
      setActivity(activityData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load lead");
    } finally {
      setLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  useEffect(() => {
    if (!author && agents.length > 0) {
      setAuthor(user?.salesAgent || lead?.salesAgent?._id || agents[0]._id);
    }
  }, [agents, author, lead, user]);

  const refreshActivity = async () => {
    if (!leadId) return;
    const latest = await api.getLeadActivity(leadId).catch(() => null);
    if (latest) setActivity(latest);
  };

  const handleStatusChange = async (newStatus: LeadStatus) => {
    if (!lead || newStatus === lead.status || !canModifyLead) return;
    setUpdatingStatus(true);
    try {
      const updated = await api.updateLead(lead._id, { status: newStatus });
      setLead(updated);
      await Promise.all([refreshLeads(), refreshActivity()]);
      toast.success(`Status updated to ${newStatus}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update status");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleCommentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!leadId) return;
    const nextErrors: Partial<Record<"author" | "commentText", string>> = {};
    if (!author) {
      nextErrors.author = "Please select an author.";
    }
    if (!commentText.trim()) {
      nextErrors.commentText = "Please enter a comment.";
    }
    if (Object.keys(nextErrors).length > 0) {
      setCommentErrors(nextErrors);
      document
        .getElementById(nextErrors.author ? "comment-author" : "comment-text")
        ?.focus();
      return;
    }
    setCommentErrors({});
    setSubmitting(true);
    try {
      const created = await api.createComment(leadId, {
        author,
        commentText: commentText.trim(),
      });
      setComments((prev) => [created, ...prev]);
      setCommentText("");
      await refreshActivity();
      toast.success("Comment added");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add comment");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!leadId) return;
    try {
      await api.deleteComment(leadId, commentId);
      setComments((prev) => prev.filter((c) => c._id !== commentId));
      await refreshActivity();
      toast.success("Comment deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete comment");
    }
  };

  const handleDelete = async () => {
    if (!lead) return;
    setDeleting(true);
    try {
      await api.deleteLead(lead._id);
      await refreshLeads();
      toast.success(`Deleted "${lead.name}"`);
      navigate("/");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete lead");
      setDeleting(false);
    }
  };

  return (
    <Layout breadcrumb={lead?.name || "Lead Details"} section="Leads">
      <div className="space-y-6">
        <Link
          to="/leadsOverview"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{user?.role === "Admin" ? "Back to All Leads" : "Back to My Leads"}</span>
        </Link>

        {loading ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 animate-pulse space-y-4">
            <div className="h-7 w-64 bg-slate-200 dark:bg-slate-700 rounded" />
            <div className="h-4 w-40 bg-slate-100 dark:bg-slate-800 rounded" />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-6">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-12 bg-slate-100 dark:bg-slate-800 rounded" />
              ))}
            </div>
          </div>
        ) : error || !lead ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Lead not found
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {error || "This lead may have been removed."}
            </p>
            <Link
              to="/"
              className="mt-5 inline-flex px-4 py-2 text-sm font-medium text-white bg-slate-900 dark:bg-blue-600 rounded-lg"
            >
              Return to Dashboard
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-2 space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                      {lead.name}
                    </h1>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className={getStatusTextClass(lead.status)}>
                        {lead.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={getPriorityTextClass(lead.priority)}>
                        {lead.priority} priority
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{lead.source}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        Updated {formatRelativeDate(lead.updatedAt)}
                      </span>
                    </div>
                  </div>
                  {canModifyLead && (
                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        to={`/leadForm/${lead._id}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                      >
                        <Pencil className="w-4 h-4" />
                        <span>Edit</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => setConfirmOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-red-700 dark:text-red-400 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 hover:border-red-200 dark:hover:border-red-800 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Delete</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="py-5 border-b border-slate-100 dark:border-slate-800">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2.5">
                    Pipeline Stage
                  </div>
                  <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit max-w-full">
                    {LEAD_STATUSES.map((s) => {
                      const active = lead.status === s;
                      return (
                        <button
                          key={s}
                          type="button"
                          disabled={updatingStatus || !canModifyLead}
                          onClick={() => handleStatusChange(s)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap disabled:opacity-60 ${
                            canModifyLead ? "cursor-pointer" : "cursor-default"
                          } ${
                            active
                              ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                          }`}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 pt-6 text-sm">
                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Assigned Sales Agent
                    </dt>
                    <dd className="mt-1.5 flex items-center gap-2.5">
                      <AgentAvatar agent={lead.salesAgent} size="sm" />
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {lead.salesAgent?.name || "Unassigned"}
                        </div>
                        {lead.salesAgent?.email && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {lead.salesAgent.email}
                          </div>
                        )}
                      </div>
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Deal Value
                    </dt>
                    <dd className="mt-1.5 font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {lead.dealValue ? formatCurrency(lead.dealValue) : "—"}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Estimated Time to Close
                    </dt>
                    <dd className="mt-1.5 font-mono text-base font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                      {lead.timeToClose} days
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Company
                    </dt>
                    <dd className="mt-1.5 text-slate-900 dark:text-slate-100">
                      {lead.company || "—"}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Contact Email
                    </dt>
                    <dd className="mt-1.5 text-slate-900 dark:text-slate-100 truncate">
                      {lead.email ? (
                        <a
                          href={`mailto:${lead.email}`}
                          className="text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          {lead.email}
                        </a>
                      ) : (
                        "—"
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Contact Phone
                    </dt>
                    <dd className="mt-1.5 text-slate-900 dark:text-slate-100 tabular-nums">
                      {lead.phone ? (
                        <a
                          href={`tel:${lead.phone}`}
                          className="text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          {lead.phone}
                        </a>
                      ) : (
                        "—"
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Lead Source
                    </dt>
                    <dd className="mt-1.5 text-slate-900 dark:text-slate-100">
                      {lead.source}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Created Date
                    </dt>
                    <dd className="mt-1.5 text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatDate(lead.createdAt)}
                    </dd>
                  </div>

                  {lead.closedAt && (
                    <div>
                      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Closed Date
                      </dt>
                      <dd className="mt-1.5 text-emerald-700 dark:text-emerald-400 font-medium tabular-nums">
                        {formatDate(lead.closedAt)}
                      </dd>
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Tags
                    </dt>
                    <dd className="mt-1.5 text-slate-700 dark:text-slate-300">
                      {lead.tags && lead.tags.length > 0
                        ? lead.tags.join(" · ")
                        : "No tags assigned"}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Right Column: Comments + Activity Log Tabs */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSideTab("comments")}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    sideTab === "comments"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Comments ({comments.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSideTab("activity")}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    sideTab === "activity"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>History ({activity.length})</span>
                </button>
              </div>

              {sideTab === "comments" ? (
                <>
                  <form onSubmit={handleCommentSubmit} noValidate className="space-y-3">
                    <div>
                      <label
                        htmlFor="comment-author"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                      >
                        Comment as
                      </label>
                      <select
                        id="comment-author"
                        value={author}
                        disabled={user?.role !== "Admin"}
                        aria-invalid={Boolean(commentErrors.author)}
                        aria-describedby={
                          commentErrors.author ? "comment-author-error" : undefined
                        }
                        onChange={(e) => {
                          setAuthor(e.target.value);
                          setCommentErrors((prev) => ({ ...prev, author: undefined }));
                        }}
                        className={`w-full px-3 py-2 text-sm border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:opacity-70 transition-colors ${inputStateClass(Boolean(commentErrors.author))}`}
                      >
                        <option value="">Select agent</option>
                        {agents.map((a) => (
                          <option key={a._id} value={a._id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                      <FieldError
                        id="comment-author-error"
                        message={commentErrors.author}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label
                          htmlFor="comment-text"
                          className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                          Note
                        </label>
                        {commentText && (
                          <button
                            type="button"
                            onClick={() => {
                              setCommentText("");
                              setCommentErrors((prev) => ({
                                ...prev,
                                commentText: undefined,
                              }));
                            }}
                            className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <textarea
                        id="comment-text"
                        rows={3}
                        maxLength={1000}
                        value={commentText}
                        aria-invalid={Boolean(commentErrors.commentText)}
                        aria-describedby={
                          commentErrors.commentText ? "comment-text-error" : undefined
                        }
                        onChange={(e) => {
                          setCommentText(e.target.value);
                          setCommentErrors((prev) => ({
                            ...prev,
                            commentText: undefined,
                          }));
                        }}
                        placeholder="Log a call summary, pricing update, or next step..."
                        className={`w-full px-3 py-2 text-sm border rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 resize-none transition-colors ${inputStateClass(Boolean(commentErrors.commentText))}`}
                      />
                      <FieldError
                        id="comment-text-error"
                        message={commentErrors.commentText}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || agents.length === 0}
                      className="w-full py-2 px-4 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? "Posting..." : "Post Comment"}
                    </button>
                  </form>

                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-5">
                    {comments.length === 0 ? (
                      <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-4">
                        No comments yet. Add the first update above.
                      </p>
                    ) : (
                      comments.map((c) => {
                        const canDeleteComment =
                          user?.role === "Admin" ||
                          (c.createdBy && c.createdBy === user?._id);
                        return (
                          <div key={c._id} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <AgentAvatar agent={c.author} size="sm" />
                                <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                  {c.author?.name || "Unknown"}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-xs text-slate-400 tabular-nums">
                                  {formatRelativeDate(c.createdAt)}
                                </span>
                                {canDeleteComment && (
                                  <button
                                    type="button"
                                    aria-label="Delete comment"
                                    onClick={() => handleDeleteComment(c._id)}
                                    className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="pl-9 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                              {c.commentText}
                            </p>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  {activity.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-6">
                      No activity recorded for this lead yet.
                    </p>
                  ) : (
                    activity.map((item) => (
                      <div
                        key={item._id}
                        className="pb-4 border-b border-slate-100 dark:border-slate-800 last:border-b-0 last:pb-0 space-y-1"
                      >
                        <p className="text-sm text-slate-800 dark:text-slate-200 leading-snug">
                          {item.summary}
                        </p>
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono text-[11px]">
                            {item.action}
                          </span>
                          <span className="tabular-nums">
                            {formatRelativeDate(item.createdAt)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Delete lead?"
        description={`"${lead?.name || ""}" and all ${comments.length} comment(s) will be permanently deleted.`}
        confirmLabel="Delete Lead"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </Layout>
  );
}
