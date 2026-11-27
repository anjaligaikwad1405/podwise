import { describe, expect, it } from "vitest";
import { brandSchema, employeeSchema, onboardingSchema, podSchema, workingRuleSchema } from "./validators";

describe("validators", () => {
  it("validates employee input", () => {
    const ok = employeeSchema.safeParse({ employeeCode: "PW-100", firstName: "A", lastName: "B", email: "a@b.com", status: "ACTIVE" });
    expect(ok.success).toBe(true);
    const bad = employeeSchema.safeParse({ employeeCode: "", firstName: "", lastName: "", email: "nope", status: "ACTIVE" });
    expect(bad.success).toBe(false);
  });

  it("validates brand slug format", () => {
    expect(brandSchema.safeParse({ name: "Nova", slug: "nova-care", isActive: true }).success).toBe(true);
    expect(brandSchema.safeParse({ name: "Nova", slug: "Nova Care", isActive: true }).success).toBe(false);
  });

  it("validates pod and working rule inputs", () => {
    expect(podSchema.safeParse({ name: "Alpha", brandId: "b1", isActive: true }).success).toBe(true);
    expect(workingRuleSchema.safeParse({ processId: "p1", dayOfWeek: "MONDAY", isWorkingDay: true, startTime: "09:00", endTime: "17:00" }).success).toBe(true);
    expect(workingRuleSchema.safeParse({ processId: "p1", dayOfWeek: "MONDAY", isWorkingDay: true, startTime: "09:00", endTime: "09:00" }).success).toBe(false);
    expect(workingRuleSchema.safeParse({ processId: "p1", dayOfWeek: "MONDAY", isWorkingDay: false }).success).toBe(true);
    expect(workingRuleSchema.safeParse({ processId: "p1", dayOfWeek: "FUNDAY", isWorkingDay: true, startTime: "09:00", endTime: "17:00" }).success).toBe(false);
  });

  it("validates 5-step onboarding payload", () => {
    const payload = {
      brand: { name: "Acme", slug: "acme", description: "" },
      processes: [{ name: "Support", description: "" }],
      assignments: [{ employeeId: "e1", processIndexes: [0] }],
      operatingRules: [{ processIndex: 0, days: [
        { dayOfWeek: "MONDAY", isWorkingDay: true },
        { dayOfWeek: "TUESDAY", isWorkingDay: true },
        { dayOfWeek: "WEDNESDAY", isWorkingDay: true },
        { dayOfWeek: "THURSDAY", isWorkingDay: true },
        { dayOfWeek: "FRIDAY", isWorkingDay: true },
        { dayOfWeek: "SATURDAY", isWorkingDay: false },
        { dayOfWeek: "SUNDAY", isWorkingDay: false },
      ], minEmployees: 1 }],
    };
    expect(onboardingSchema.safeParse(payload).success).toBe(true);
    expect(onboardingSchema.safeParse({ ...payload, processes: [] }).success).toBe(false);
  });
});
