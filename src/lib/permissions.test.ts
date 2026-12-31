import { describe, expect, it } from "vitest";
import {
  normalizeGlobalApprovalMode,
  resolveEffectiveApprovalMode,
} from "./permissions";

describe("approval policy resolution", () => {
  it("defaults global mode to manual for unknown or empty values", () => {
    expect(normalizeGlobalApprovalMode(null)).toBe("manual");
    expect(normalizeGlobalApprovalMode(undefined)).toBe("manual");
    expect(normalizeGlobalApprovalMode("invalid")).toBe("manual");
    expect(normalizeGlobalApprovalMode("auto")).toBe("auto");
  });

  it("always auto-approves admins regardless of global toggle or override", () => {
    expect(
      resolveEffectiveApprovalMode({
        role: "admin",
        userOverride: "manual",
        globalMode: "manual",
      })
    ).toBe("auto");
  });

  it("inherits global default when user override is inherit", () => {
    expect(
      resolveEffectiveApprovalMode({
        role: "user",
        userOverride: "inherit",
        globalMode: "manual",
      })
    ).toBe("manual");

    expect(
      resolveEffectiveApprovalMode({
        role: "user",
        userOverride: "inherit",
        globalMode: "auto",
      })
    ).toBe("auto");
  });

  it("applies explicit per-user overrides over the global toggle", () => {
    expect(
      resolveEffectiveApprovalMode({
        role: "user",
        userOverride: "auto",
        globalMode: "manual",
      })
    ).toBe("auto");

    expect(
      resolveEffectiveApprovalMode({
        role: "user",
        userOverride: "manual",
        globalMode: "auto",
      })
    ).toBe("manual");
  });
});
