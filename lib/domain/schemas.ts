import { z } from 'zod';

export const WeekdaySchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
]);

export const OperatingPatternSchema = z.enum([
  '365_DAYS',
  'PUBLIC_HOLIDAYS_OFF',
  'SUNDAYS_AND_HOLIDAYS_OFF',
]);

export const ShiftTypeSchema = z.enum(['GENERAL', 'MORNING', 'EVENING']);

export const DateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const PodInputSchema = z.object({
  podCode: z.string().min(2).max(24),
  name: z.string().min(2).max(100),
  description: z.string().max(500).default(''),
  leadEmployeeId: z.string().nullable().default(null),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
});

export const EmployeeInputSchema = z.object({
  employeeCode: z.string().min(2).max(24),
  fullName: z.string().min(2).max(120),
  email: z.string().email(),
  phone: z.string().max(30).optional().or(z.literal('')),
  podId: z.string().min(1),
  role: z.enum(['AGENT', 'SENIOR_AGENT', 'POD_LEAD', 'SPECIALIST']),
  skills: z.array(z.string().min(1)).default([]),
  employmentStatus: z.enum(['ACTIVE', 'INACTIVE', 'ON_NOTICE']).default('ACTIVE'),
  joiningDate: DateStringSchema,
  weeklyOffPreferences: z.array(WeekdaySchema).default([0]),
  availability: z
    .object({
      isAvailable: z.boolean().default(true),
      unavailableFrom: DateStringSchema.optional().or(z.literal('')),
      unavailableTo: DateStringSchema.optional().or(z.literal('')),
      reason: z.string().max(300).optional().or(z.literal('')),
      preferredShift: ShiftTypeSchema.default('GENERAL'),
    })
    .default({
      isAvailable: true,
      preferredShift: 'GENERAL',
    }),
  maxDailyBrands: z.number().int().min(1).max(6).default(2),
  compOffBalance: z.number().min(0).max(30).default(0),
});

export const BrandInputSchema = z.object({
  brandCode: z.string().min(2).max(24),
  name: z.string().min(2).max(120),
  description: z.string().max(500).default(''),
  podId: z.string().min(1),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
  resourceType: z.enum(['SINGLE_RESOURCE', 'MULTI_RESOURCE']).default('SINGLE_RESOURCE'),
  defaultOperatingPattern: OperatingPatternSchema.default('PUBLIC_HOLIDAYS_OFF'),
});

export const ProcessInputSchema = z.object({
  processCode: z.string().min(2).max(32),
  brandId: z.string().min(1),
  name: z.string().min(2).max(120),
  shortCode: z.string().min(2).max(12),
  category: z.enum(['CS', 'ACC', 'RETENTION', 'NDR', 'CUSTOM']).default('CUSTOM'),
  description: z.string().max(500).default(''),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
  operatingPattern: OperatingPatternSchema.optional(),
  minDailyStaffing: z.number().int().min(1).max(20).optional(),
  shiftType: ShiftTypeSchema.optional(),
  exclusiveShift: z.boolean().optional(),
});

export const WorkingRuleInputSchema = z.object({
  brandId: z.string().min(1),
  processId: z.string().min(1),
  operatingPattern: OperatingPatternSchema,
  minDailyStaffing: z.number().int().min(1).max(20),
  daySpecificStaffing: z
    .record(z.string(), z.number().int().min(0).max(20))
    .default({}),
  shiftType: ShiftTypeSchema.default('GENERAL'),
  exclusiveShift: z.boolean().default(false),
  notes: z.string().max(500).optional(),
});

export const AssignmentInputSchema = z.object({
  employeeId: z.string().min(1),
  brandId: z.string().min(1),
  processId: z.string().min(1),
  allocationType: z.enum(['PRIMARY', 'SECONDARY', 'BACKUP']).default('PRIMARY'),
  shiftType: ShiftTypeSchema.default('GENERAL'),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
  effectiveFrom: DateStringSchema,
  effectiveTo: DateStringSchema.optional().or(z.literal('')),
});

export const PublicHolidayInputSchema = z.object({
  name: z.string().min(2).max(120),
  date: DateStringSchema,
  region: z.string().min(2).max(20).default('IN'),
  description: z.string().max(300).optional(),
});

export const LeaveRequestInputSchema = z.object({
  employeeId: z.string().min(1),
  leaveType: z.enum(['PLANNED', 'SICK', 'EMERGENCY', 'COMP_OFF']),
  startDate: DateStringSchema,
  endDate: DateStringSchema,
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).default('PENDING'),
  reason: z.string().min(2).max(500),
  approvedBy: z.string().optional(),
  compOffEarnedDate: DateStringSchema.optional().or(z.literal('')),
});

export const GenerateRosterInputSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2024).max(2035),
  title: z.string().min(2).max(120).optional(),
  preserveManualEdits: z.boolean().optional().default(false),
});

export const UpdateRosterEntryInputSchema = z.object({
  entryId: z.string().min(1),
  status: z.enum([
    'WORKING',
    'WEEKLY_OFF',
    'PUBLIC_HOLIDAY',
    'LEAVE',
    'COMP_OFF',
    'UNAVAILABLE',
    'UNASSIGNED',
  ]),
  allocations: z
    .array(
      z.object({
        brandId: z.string().min(1),
        processId: z.string().min(1),
        shiftType: ShiftTypeSchema,
        isManualOverride: z.boolean().optional(),
      })
    )
    .default([]),
  notes: z.string().max(500).optional(),
});

export const AppSettingsSchema = z.object({
  companyName: z.string().min(2).max(120),
  defaultHolidayRegion: z.string().min(2).max(20),
  maxConsecutiveWorkingDays: z.number().int().min(4).max(14),
  preferSoftWeeklyOffsOverCoverageGap: z.boolean(),
  autoFlagSingleResourceRisk: z.boolean(),
});
