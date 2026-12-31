import { useState } from "react";
import { getInitials, resolveAgentAvatar } from "../lib/avatars";
import type { SalesAgent } from "../types";

interface AgentAvatarProps {
  agent?: Pick<SalesAgent, "name" | "email" | "avatar"> | null;
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASSES = {
  sm: "w-7 h-7 text-[11px]",
  md: "w-9 h-9 text-xs",
  lg: "w-11 h-11 text-sm",
};

export function AgentAvatar({ agent, size = "sm" }: AgentAvatarProps) {
  const [failed, setFailed] = useState(false);
  const src = resolveAgentAvatar(agent);
  const name = agent?.name || "Unassigned";

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${SIZE_CLASSES[size]} rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800`}
      />
    );
  }

  return (
    <span
      aria-label={name}
      className={`${SIZE_CLASSES[size]} rounded-full inline-flex items-center justify-center shrink-0 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium select-none`}
    >
      {getInitials(name)}
    </span>
  );
}
