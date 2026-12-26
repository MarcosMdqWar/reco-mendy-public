// lib/__tests__/category-access.test.ts
// Unit tests for the shared category access rule.
//
// Rule: a category with a `phase` ribbon is under trial and is PRO-only
// regardless of any declared minRole; otherwise `minRole` (null | mid | pro)
// sets the floor. This is the rule behind the home cards and the phase-gated
// pages (gym, música).

import { describe, it, expect } from "vitest";
import {
  ROLE_ACCESS,
  canAccess,
  effectiveMinRole,
  normalizeTier,
} from "@/lib/category-access";

describe("category-access", () => {
  it("free categories are open to everyone", () => {
    expect(canAccess(null, "free")).toBe(true);
    expect(canAccess(null, null)).toBe(true);
    expect(canAccess(undefined, undefined)).toBe(true);
  });

  it("mid categories require mid or pro", () => {
    expect(canAccess("mid", "free")).toBe(false);
    expect(canAccess("mid", "mid")).toBe(true);
    expect(canAccess("mid", "pro")).toBe(true);
  });

  it("pro categories require pro", () => {
    expect(canAccess("pro", "free")).toBe(false);
    expect(canAccess("pro", "mid")).toBe(false);
    expect(canAccess("pro", "pro")).toBe(true);
    expect(canAccess("pro", null)).toBe(false);
  });

  it("testing-phase categories are PRO-only regardless of declared minRole", () => {
    expect(effectiveMinRole({ phase: "EN FASE DE PRUEBAS", minRole: null })).toBe("pro");
    expect(effectiveMinRole({ phase: "EN FASE DE PRUEBAS" })).toBe("pro");
    const role = effectiveMinRole({ phase: "EN FASE DE PRUEBAS" });
    expect(canAccess(role, "free")).toBe(false);
    expect(canAccess(role, "mid")).toBe(false);
    expect(canAccess(role, "pro")).toBe(true);
  });

  it("non-phase categories keep their declared minRole", () => {
    expect(effectiveMinRole({ minRole: "mid" })).toBe("mid");
    expect(effectiveMinRole({ minRole: "pro" })).toBe("pro");
    expect(effectiveMinRole({ minRole: null })).toBe(null);
  });

  it("normalizes unknown or missing roles to free", () => {
    expect(normalizeTier("PRO")).toBe("pro");
    expect(normalizeTier("Mid")).toBe("mid");
    expect(normalizeTier("admin")).toBe("free");
    expect(normalizeTier(undefined)).toBe("free");
  });

  it("ROLE_ACCESS is the documented ladder", () => {
    expect(ROLE_ACCESS.mid).toEqual(["mid", "pro"]);
    expect(ROLE_ACCESS.pro).toEqual(["pro"]);
  });
});
