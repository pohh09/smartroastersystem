import mongoose, { Schema, type Model } from 'mongoose';
import type {
  AppSettings,
  Assignment,
  Brand,
  Conflict,
  Employee,
  LeaveRequest,
  Pod,
  Process,
  PublicHoliday,
  Roster,
  RosterEntry,
  WorkingRule,
} from '@/lib/domain/types';

function createBaseOptions() {
  return {
    timestamps: true as const,
    versionKey: false as const,
    toJSON: {
      virtuals: true as const,
      transform: (_doc: unknown, ret: Record<string, unknown>) => {
        delete ret._id;
        return ret;
      },
    },
  };
}

const PodSchema = new Schema<Pod>(
  {
    id: { type: String, required: true, unique: true, index: true },
    podCode: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    leadEmployeeId: { type: String, default: null, index: true },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', index: true },
  },
  createBaseOptions()
);

const EmployeeSchema = new Schema<Employee>(
  {
    id: { type: String, required: true, unique: true, index: true },
    employeeCode: { type: String, required: true, unique: true, index: true },
    fullName: { type: String, required: true },
    email: { type: String, required: true, unique: true, index: true },
    phone: { type: String, default: '' },
    podId: { type: String, required: true, index: true },
    role: {
      type: String,
      enum: ['AGENT', 'SENIOR_AGENT', 'POD_LEAD', 'SPECIALIST'],
      default: 'AGENT',
    },
    skills: { type: [String], default: [] },
    employmentStatus: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'ON_NOTICE'],
      default: 'ACTIVE',
      index: true,
    },
    joiningDate: { type: String, required: true },
    weeklyOffPreferences: { type: [Number], default: [0] },
    availability: {
      isAvailable: { type: Boolean, default: true },
      unavailableFrom: { type: String, default: '' },
      unavailableTo: { type: String, default: '' },
      reason: { type: String, default: '' },
      preferredShift: {
        type: String,
        enum: ['GENERAL', 'MORNING', 'EVENING'],
        default: 'GENERAL',
      },
    },
    maxDailyBrands: { type: Number, default: 2, min: 1, max: 6 },
    compOffBalance: { type: Number, default: 0, min: 0 },
  },
  createBaseOptions()
);

const BrandSchema = new Schema<Brand>(
  {
    id: { type: String, required: true, unique: true, index: true },
    brandCode: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    podId: { type: String, required: true, index: true },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', index: true },
    resourceType: {
      type: String,
      enum: ['SINGLE_RESOURCE', 'MULTI_RESOURCE'],
      default: 'SINGLE_RESOURCE',
    },
    defaultOperatingPattern: {
      type: String,
      enum: ['365_DAYS', 'PUBLIC_HOLIDAYS_OFF', 'SUNDAYS_AND_HOLIDAYS_OFF'],
      default: 'PUBLIC_HOLIDAYS_OFF',
    },
  },
  createBaseOptions()
);

const ProcessSchema = new Schema<Process>(
  {
    id: { type: String, required: true, unique: true, index: true },
    processCode: { type: String, required: true, index: true },
    brandId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    shortCode: { type: String, required: true },
    category: {
      type: String,
      enum: ['CS', 'ACC', 'RETENTION', 'NDR', 'CUSTOM'],
      default: 'CUSTOM',
    },
    description: { type: String, default: '' },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', index: true },
  },
  createBaseOptions()
);
ProcessSchema.index({ brandId: 1, processCode: 1 }, { unique: true });

const WorkingRuleSchema = new Schema<WorkingRule>(
  {
    id: { type: String, required: true, unique: true, index: true },
    brandId: { type: String, required: true, index: true },
    processId: { type: String, required: true, unique: true, index: true },
    operatingPattern: {
      type: String,
      enum: ['365_DAYS', 'PUBLIC_HOLIDAYS_OFF', 'SUNDAYS_AND_HOLIDAYS_OFF'],
      required: true,
    },
    minDailyStaffing: { type: Number, required: true, min: 1 },
    daySpecificStaffing: { type: Schema.Types.Mixed, default: {} },
    shiftType: {
      type: String,
      enum: ['GENERAL', 'MORNING', 'EVENING'],
      default: 'GENERAL',
    },
    exclusiveShift: { type: Boolean, default: false },
    notes: { type: String, default: '' },
  },
  createBaseOptions()
);

const AssignmentSchema = new Schema<Assignment>(
  {
    id: { type: String, required: true, unique: true, index: true },
    employeeId: { type: String, required: true, index: true },
    brandId: { type: String, required: true, index: true },
    processId: { type: String, required: true, index: true },
    allocationType: {
      type: String,
      enum: ['PRIMARY', 'SECONDARY', 'BACKUP'],
      default: 'PRIMARY',
    },
    shiftType: {
      type: String,
      enum: ['GENERAL', 'MORNING', 'EVENING'],
      default: 'GENERAL',
    },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', index: true },
    effectiveFrom: { type: String, required: true },
    effectiveTo: { type: String, default: '' },
  },
  createBaseOptions()
);
AssignmentSchema.index({ employeeId: 1, brandId: 1, processId: 1 });

const PublicHolidaySchema = new Schema<PublicHoliday>(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    date: { type: String, required: true, index: true },
    region: { type: String, default: 'IN', index: true },
    description: { type: String, default: '' },
  },
  createBaseOptions()
);

const LeaveRequestSchema = new Schema<LeaveRequest>(
  {
    id: { type: String, required: true, unique: true, index: true },
    employeeId: { type: String, required: true, index: true },
    leaveType: {
      type: String,
      enum: ['PLANNED', 'SICK', 'EMERGENCY', 'COMP_OFF'],
      required: true,
    },
    startDate: { type: String, required: true, index: true },
    endDate: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'PENDING',
      index: true,
    },
    reason: { type: String, required: true },
    approvedBy: { type: String, default: '' },
    compOffEarnedDate: { type: String, default: '' },
  },
  createBaseOptions()
);

const RosterSchema = new Schema<Roster>(
  {
    id: { type: String, required: true, unique: true, index: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true },
    version: { type: Number, default: 1 },
    title: { type: String, required: true },
    status: {
      type: String,
      enum: ['DRAFT', 'VALIDATED', 'CONFLICTED', 'PUBLISHED', 'NEEDS_REVISION'],
      default: 'DRAFT',
      index: true,
    },
    generatedAt: { type: String, required: true },
    publishedAt: { type: String, default: '' },
    summary: { type: Schema.Types.Mixed, required: true },
    auditLog: { type: Schema.Types.Mixed, default: [] },
  },
  createBaseOptions()
);
RosterSchema.index({ year: 1, month: 1, version: 1 });

const RosterEntrySchema = new Schema<RosterEntry>(
  {
    id: { type: String, required: true, unique: true, index: true },
    rosterId: { type: String, required: true, index: true },
    date: { type: String, required: true, index: true },
    employeeId: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: [
        'WORKING',
        'WEEKLY_OFF',
        'PUBLIC_HOLIDAY',
        'LEAVE',
        'COMP_OFF',
        'UNAVAILABLE',
        'UNASSIGNED',
      ],
      required: true,
    },
    allocations: { type: Schema.Types.Mixed, default: [] },
    isManualEdit: { type: Boolean, default: false },
    notes: { type: String, default: '' },
  },
  createBaseOptions()
);
RosterEntrySchema.index({ rosterId: 1, employeeId: 1, date: 1 }, { unique: true });

const ConflictSchema = new Schema<Conflict>(
  {
    id: { type: String, required: true, unique: true, index: true },
    rosterId: { type: String, required: true, index: true },
    date: { type: String, required: true, index: true },
    type: { type: String, required: true, index: true },
    severity: { type: String, enum: ['CRITICAL', 'WARNING'], required: true, index: true },
    status: { type: String, enum: ['OPEN', 'RESOLVED'], default: 'OPEN', index: true },
    employeeId: { type: String, default: '' },
    brandId: { type: String, default: '' },
    processId: { type: String, default: '' },
    affectedBrandIds: { type: [String], default: [] },
    title: { type: String, required: true },
    description: { type: String, required: true },
    reason: { type: String, required: true },
    suggestedResolution: { type: String, required: true },
    resolvedAt: { type: String, default: '' },
    resolvedBy: { type: String, default: '' },
    resolutionNote: { type: String, default: '' },
  },
  createBaseOptions()
);

const AppSettingsSchema = new Schema<AppSettings & { key: string }>(
  {
    key: { type: String, required: true, unique: true, default: 'GLOBAL' },
    companyName: { type: String, default: 'RosterFlow Operations' },
    defaultHolidayRegion: { type: String, default: 'IN' },
    maxConsecutiveWorkingDays: { type: Number, default: 6 },
    preferSoftWeeklyOffsOverCoverageGap: { type: Boolean, default: true },
    autoFlagSingleResourceRisk: { type: Boolean, default: true },
    scenarioRestorePoint: { type: Schema.Types.Mixed, default: undefined },
  },
  createBaseOptions()
);

function getModel<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T>) || mongoose.model<T>(name, schema);
}

export const PodModel = getModel('Pod', PodSchema);
export const EmployeeModel = getModel('Employee', EmployeeSchema);
export const BrandModel = getModel('Brand', BrandSchema);
export const ProcessModel = getModel('Process', ProcessSchema);
export const WorkingRuleModel = getModel('WorkingRule', WorkingRuleSchema);
export const AssignmentModel = getModel('Assignment', AssignmentSchema);
export const PublicHolidayModel = getModel('PublicHoliday', PublicHolidaySchema);
export const LeaveRequestModel = getModel('LeaveRequest', LeaveRequestSchema);
export const RosterModel = getModel('Roster', RosterSchema);
export const RosterEntryModel = getModel('RosterEntry', RosterEntrySchema);
export const ConflictModel = getModel('Conflict', ConflictSchema);
export const AppSettingsModel = getModel('AppSettings', AppSettingsSchema);
