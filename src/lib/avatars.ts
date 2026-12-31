import avatarAarav from "../assets/images/avatar_agent_one_1798526947202.jpg";
import avatarNadia from "../assets/images/avatar_agent_two_1798526949240.jpg";
import avatarDaniel from "../assets/images/avatar_agent_three_1798526949766.jpg";

const AVATAR_MAP: Record<string, string> = {
  aarav: avatarAarav,
  nadia: avatarNadia,
  daniel: avatarDaniel,
  "aarav.mehta@anvayacrm.com": avatarAarav,
  "nadia.kapoor@anvayacrm.com": avatarNadia,
  "daniel.brooks@anvayacrm.com": avatarDaniel,
};

export function resolveAgentAvatar(agent?: { avatar?: string; email?: string } | null): string | null {
  if (!agent) return null;
  if (agent.avatar && AVATAR_MAP[agent.avatar]) {
    return AVATAR_MAP[agent.avatar];
  }
  if (agent.email && AVATAR_MAP[agent.email.toLowerCase()]) {
    return AVATAR_MAP[agent.email.toLowerCase()];
  }
  return null;
}

export function getInitials(name?: string | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
