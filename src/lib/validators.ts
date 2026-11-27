import { z } from "zod";

export const dayOfWeekSchema = z.enum([
  "SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY",
]);

export const employeeSchema = z.object({
  employeeCode: z.string().min(1, "Employee code is required"),
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  email: z.string().email("Valid email is required"),
  title: z.string().optional().nullable(),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
});

export const brandSchema = z.object({
  name: z.string().min(1, "Brand name is required"),
  slug: z.string().min(1, "Slug is required").regex(/^[a-z0-9-]+$/, "Slug must be lowercase letters, numbers, hyphens"),
  description: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
});

export const brandUpdateSchema = brandSchema.extend({
  id: z.string().min(1),
});

export const processSchema = z.object({
  brandId: z.string().min(1),
  name: z.string().min(1, "Process name is required"),
  description: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
});

export const processUpdateSchema = processSchema.extend({
  id: z.string().min(1),
});

const hhmmSchema = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Use HH:mm 24-hour format");
const boolFromForm = z.preprocess((v) => {
  if (v === "true" || v === true) return true;
  if (v === "false" || v === false) return false;
  return v;
}, z.boolean());

export const podSchema = z.object({
  name: z.string().min(1, "Pod name is required"),
  description: z.string().optional().nullable(),
  brandId: z.string().min(1, "Brand is required"),
  leadEmployeeId: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.string().min(1).nullable()),
  isActive: boolFromForm.default(true),
});

export const podUpdateSchema = podSchema.extend({
  id: z.string().min(1),
});

export const podMemberSchema = z.object({
  podId: z.string().min(1),
  employeeId: z.string().min(1),
});

export const brandAssignmentSchema = z.object({
  employeeId: z.string().min(1),
  brandId: z.string().min(1),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
});

export const processAssignmentSchema = z.object({
  employeeId: z.string().min(1),
  processId: z.string().min(1),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  preferenceWeight: z.coerce.number().int().min(1).max(10).default(1),
});


export const workingRuleSchema = z.object({
  processId: z.string().min(1),
  dayOfWeek: dayOfWeekSchema,
  isWorkingDay: boolFromForm,
  startTime: z.preprocess((v) => (v === "" || v === undefined ? null : v), hhmmSchema.nullable()),
  endTime: z.preprocess((v) => (v === "" || v === undefined ? null : v), hhmmSchema.nullable()),
}).superRefine((v, ctx) => {
  if (v.isWorkingDay) {
    if (!v.startTime) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["startTime"], message: "Start time is required for operating days" });
    if (!v.endTime) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endTime"], message: "End time is required for operating days" });
    if (v.startTime && v.endTime) {
      if (v.startTime === v.endTime) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endTime"], message: "End time must be different from start time" });
      if (v.endTime < v.startTime) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endTime"], message: "Overnight schedules are not supported by the current scheduling model; end time must be after start time" });
    }
  }
});

export const coverageRequirementSchema = z.object({
  brandId: z.string().min(1),
  processId: z.string().min(1),
  dayOfWeek: z.preprocess((v) => (v === "" || v === undefined ? null : v), dayOfWeekSchema.nullable()),
  minEmployees: z.coerce.number().int().min(0, "Minimum employees cannot be negative"),
  maxEmployees: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().int().min(0).nullable()),
  isActive: boolFromForm.default(true),
}).refine((v) => v.maxEmployees == null || v.maxEmployees >= v.minEmployees, { message: "Max employees must be >= min employees", path: ["maxEmployees"] });

export const onboardingSchema = z.object({
  brand: z.object({
    name: z.string().min(1, "Brand name is required"),
    slug: z.string().min(1, "Slug is required").regex(/^[a-z0-9-]+$/, "Slug must be lowercase letters, numbers, hyphens"),
    description: z.string().optional().nullable(),
  }),
  processes: z.array(z.object({
    name: z.string().min(1, "Process name is required"),
    description: z.string().optional().nullable(),
  })).min(1, "At least one process is required"),
  assignments: z.array(z.object({
    employeeId: z.string().min(1),
    processIndexes: z.array(z.number().int().min(0)).min(1, "Select at least one process"),
  })).default([]),
  operatingRules: z.array(z.object({
    processIndex: z.number().int().min(0),
    days: z.array(z.object({
      dayOfWeek: dayOfWeekSchema,
      isWorkingDay: z.boolean(),
    })),
    minEmployees: z.coerce.number().int().min(1).default(1),
  })),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

export const employeeUpdateSchema = employeeSchema.extend({
  id: z.string().min(1),
});

export const availabilitySchema = z.object({
  employeeId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  dayOfWeek: dayOfWeekSchema.optional().nullable(),
  isAvailable: z.coerce.boolean(),
  notes: z.string().optional().nullable(),
}).refine((v) => !!v.date || !!v.dayOfWeek, { message: "Provide a date or day of week" });

export const weeklyOffSchema = z.object({
  employeeId: z.string().min(1),
  dayOfWeek: dayOfWeekSchema,
  isActive: z.coerce.boolean().default(true),
});

export const leaveRequestSchema = z.object({
  employeeId: z.string().min(1),
  type: z.enum(["PLANNED", "SICK", "PERSONAL", "OTHER"]).default("PLANNED"),
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]).default("APPROVED"),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().optional().nullable(),
}).refine((v) => v.endDate >= v.startDate, { message: "End date must be on or after start date", path: ["endDate"] });

export const compOffSchema = z.object({
  employeeId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["AVAILABLE", "USED", "EXPIRED", "CANCELLED"]).default("AVAILABLE"),
  reason: z.string().optional().nullable(),
});
