export type GlobalApprovalMode = "manual" | "auto";
export type UserApprovalOverride = "inherit" | "auto" | "manual";
export type UserRole = "admin" | "user";
export type EffectiveApprovalMode = "auto" | "manual";

/**
 * Resolves whether a user's request should be auto-approved or queued for
 * manual admin approval.
 *
 * Precedence:
 * 1. Admins are always auto-approved.
 * 2. Explicit per-user override ('auto' or 'manual').
 * 3. Global approval mode default ('manual' by default, switchable via toggle).
 */
export function resolveEffectiveApprovalMode(params: {
  role: UserRole;
  userOverride: UserApprovalOverride;
  globalMode: GlobalApprovalMode;
}): EffectiveApprovalMode {
  if (params.role === "admin") {
    return "auto";
  }
  if (params.userOverride === "auto") {
    return "auto";
  }
  if (params.userOverride === "manual") {
    return "manual";
  }
  return params.globalMode;
}

export function normalizeGlobalApprovalMode(
  value: string | null | undefined
): GlobalApprovalMode {
  return value === "auto" ? "auto" : "manual";
}
