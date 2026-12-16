export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sun, 1 = Mon, ... 6 = Sat

export type OperatingPattern =
  | '365_DAYS'
  | 'PUBLIC_HOLIDAYS_OFF'
  | 'SUNDAYS_AND_HOLIDAYS_OFF';

export type ShiftType = 'GENERAL' | 'MORNING' | 'EVENING';

export type EmployeeRole = 'AGENT' | 'SENIOR_AGENT' | 'POD_LEAD' | 'SPECIALIST';

export type EmploymentStatus = 'ACTIVE' | 'INACTIVE' | 'ON_NOTICE';

export type BrandStatus = 'ACTIVE' | 'INACTIVE';

export type BrandResourceType = 'SINGLE_RESOURCE' | 'MULTI_RESOURCE';

export type ProcessCategory = 'CS' | 'ACC' | 'RETENTION' | 'NDR' | 'CUSTOM';

export type ProcessStatus = 'ACTIVE' | 'INACTIVE';

export type AllocationType = 'PRIMARY' | 'SECONDARY' | 'BACKUP';

export type LeaveType = 'PLANNED' | 'SICK' | 'EMERGENCY' | 'COMP_OFF';

export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type RosterStatus = 'DRAFT' | 'VALIDATED' | 'CONFLICTED' | 'PUBLISHED' | 'NEEDS_REVISION';

export type RosterDayStatus =
  | 'WORKING'
  | 'WEEKLY_OFF'
  | 'PUBLIC_HOLIDAY'
  | 'LEAVE'
  | 'COMP_OFF'
  | 'UNAVAILABLE'
  | 'UNASSIGNED';

export type ConflictSeverity = 'CRITICAL' | 'WARNING';

export type ConflictStatus = 'OPEN' | 'RESOLVED';

export type ConflictType =
  | 'NO_AVAILABLE_EMPLOYEE'
  | 'INSUFFICIENT_STAFFING'
  | 'DOUBLE_BOOKING'
  | 'WEEKLY_OFF_CONFLICT'
  | 'LEAVE_CONFLICT'
  | 'AVAILABILITY_CONFLICT'
  | 'MULTI_BRAND_IMPACT'
  | 'PREFERENCE_VIOLATION';

export interface Pod {
  id: string;
  podCode: string;
  name: string;
  description: string;
  leadEmployeeId: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeAvailability {
  isAvailable: boolean;
  unavailableFrom?: string;
  unavailableTo?: string;
  reason?: string;
  preferredShift: ShiftType;
}

export interface Employee {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone?: string;
  podId: string;
  role: EmployeeRole;
  skills: string[];
  employmentStatus: EmploymentStatus;
  joiningDate: string;
  weeklyOffPreferences: Weekday[]; // Preferred off days, e.g. [0] or [6]
  availability: EmployeeAvailability;
  maxDailyBrands: number;
  compOffBalance: number;
  createdAt: string;
  updatedAt: string;
}

export interface Brand {
  id: string;
  brandCode: string;
  name: string;
  description: string;
  podId: string;
  status: BrandStatus;
  resourceType: BrandResourceType;
  defaultOperatingPattern: OperatingPattern;
  createdAt: string;
  updatedAt: string;
}

export interface Process {
  id: string;
  processCode: string;
  brandId: string;
  name: string;
  shortCode: string;
  category: ProcessCategory;
  description: string;
  status: ProcessStatus;
  createdAt: string;
  updatedAt: string;
}

export interface WorkingRule {
  id: string;
  brandId: string;
  processId: string;
  operatingPattern: OperatingPattern;
  minDailyStaffing: number;
  daySpecificStaffing: Partial<Record<Weekday, number>>;
  shiftType: ShiftType;
  exclusiveShift: boolean; // If true, cannot be combined with another exclusive brand shift on same day
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Assignment {
  id: string;
  employeeId: string;
  brandId: string;
  processId: string;
  allocationType: AllocationType;
  shiftType: ShiftType;
  status: 'ACTIVE' | 'INACTIVE';
  effectiveFrom: string;
  effectiveTo?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicHoliday {
  id: string;
  name: string;
  date: string;
  region: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  status: LeaveStatus;
  reason: string;
  approvedBy?: string;
  compOffEarnedDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RosterAllocation {
  brandId: string;
  processId: string;
  shiftType: ShiftType;
  isManualOverride?: boolean;
}

export interface RosterEntry {
  id: string;
  rosterId: string;
  date: string;
  employeeId: string;
  status: RosterDayStatus;
  allocations: RosterAllocation[];
  isManualEdit: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Conflict {
  id: string;
  rosterId: string;
  date: string;
  type: ConflictType;
  severity: ConflictSeverity;
  status: ConflictStatus;
  employeeId?: string;
  brandId?: string;
  processId?: string;
  affectedBrandIds?: string[];
  title: string;
  description: string;
  reason: string;
  suggestedResolution: string;
  resolvedAt?: string;
  resolvedBy?: string;
  resolutionNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RosterAuditItem {
  timestamp: string;
  action: string;
  actor: string;
  details: string;
}

export interface RosterSummary {
  totalDays: number;
  totalEntries: number;
  workingAssignments: number;
  weeklyOffs: number;
  holidayOffs: number;
  leaveDays: number;
  unassignedDays?: number;
  coveragePercentage: number;
  totalRequiredSlots: number;
  filledRequiredSlots: number;
  criticalConflicts: number;
  warningConflicts: number;
}

export interface Roster {
  id: string;
  month: number;
  year: number;
  version?: number;
  title: string;
  status: RosterStatus;
  generatedAt: string;
  publishedAt?: string;
  summary: RosterSummary;
  auditLog: RosterAuditItem[];
  createdAt: string;
  updatedAt: string;
}

export interface ScenarioRestorePoint {
  employeeAvailability: Record<string, Employee['availability']>;
  originalEntries: RosterEntry[];
  addedEntryIds: string[];
}

export interface AppSettings {
  companyName: string;
  defaultHolidayRegion: string;
  maxConsecutiveWorkingDays: number;
  preferSoftWeeklyOffsOverCoverageGap: boolean;
  autoFlagSingleResourceRisk: boolean;
  scenarioRestorePoint?: ScenarioRestorePoint;
}

export interface RosterDatabaseSnapshot {
  pods: Pod[];
  employees: Employee[];
  brands: Brand[];
  processes: Process[];
  workingRules: WorkingRule[];
  assignments: Assignment[];
  publicHolidays: PublicHoliday[];
  leaveRequests: LeaveRequest[];
  rosters: Roster[];
  rosterEntries: RosterEntry[];
  conflicts: Conflict[];
  settings: AppSettings;
}
