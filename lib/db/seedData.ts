import type {
  AppSettings,
  Assignment,
  Brand,
  Employee,
  LeaveRequest,
  OperatingPattern,
  Pod,
  Process,
  ProcessCategory,
  PublicHoliday,
  RosterDatabaseSnapshot,
  Weekday,
  WorkingRule,
} from '@/lib/domain/types';
import { generateMonthlyRoster } from '@/lib/scheduling/engine';

const SEED_TS = '2026-11-25T09:00:00.000Z';

export function buildInitialSeedData(): RosterDatabaseSnapshot {
  const settings: AppSettings = {
    companyName: 'RosterFlow Operations',
    defaultHolidayRegion: 'IN',
    maxConsecutiveWorkingDays: 6,
    preferSoftWeeklyOffsOverCoverageGap: true,
    autoFlagSingleResourceRisk: true,
  };

  const pods: Pod[] = [
    {
      id: 'pod-alpha',
      podCode: 'POD-ALPHA',
      name: 'Pod Alpha — Beauty & Wellness',
      description: 'Dedicated D2C beauty, skincare, and nutrition accounts.',
      leadEmployeeId: 'emp-001',
      status: 'ACTIVE',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'pod-beta',
      podCode: 'POD-BETA',
      name: 'Pod Beta — Lifestyle & Footwear',
      description: 'High-velocity lifestyle, footwear, pet care, and accessories.',
      leadEmployeeId: 'emp-009',
      status: 'ACTIVE',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'pod-gamma',
      podCode: 'POD-GAMMA',
      name: 'Pod Gamma — Home & Tech',
      description: 'Smart home hardware, specialty coffee, and apparel.',
      leadEmployeeId: 'emp-017',
      status: 'ACTIVE',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'pod-delta',
      podCode: 'POD-DELTA',
      name: 'Pod Delta — Growth & Botanicals',
      description: 'Emerging D2C audio, kids, and botanical wellness brands.',
      leadEmployeeId: 'emp-025',
      status: 'ACTIVE',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
  ];

  const empSpecs: Array<{
    id: string;
    code: string;
    name: string;
    podId: string;
    role: Employee['role'];
    skills: string[];
    off: Weekday[];
    maxBrands?: number;
    shift?: 'GENERAL' | 'MORNING' | 'EVENING';
    compOff?: number;
  }> = [
    // Pod Alpha (EMP-001 to EMP-008)
    { id: 'emp-001', code: 'EMP-001', name: 'Neha Sharma', podId: 'pod-alpha', role: 'POD_LEAD', skills: ['CS', 'ACC', 'RETENTION', 'NDR'], off: [0], maxBrands: 3 },
    { id: 'emp-002', code: 'EMP-002', name: 'Aarav Nair', podId: 'pod-alpha', role: 'AGENT', skills: ['CS', 'ACC', 'NDR'], off: [0], maxBrands: 2 },
    { id: 'emp-003', code: 'EMP-003', name: 'Diya Menon', podId: 'pod-alpha', role: 'AGENT', skills: ['CS', 'RETENTION'], off: [0], maxBrands: 2 },
    { id: 'emp-004', code: 'EMP-004', name: 'Rohan Kulkarni', podId: 'pod-alpha', role: 'AGENT', skills: ['CS', 'NDR'], off: [0], maxBrands: 2 },
    { id: 'emp-005', code: 'EMP-005', name: 'Meera Iyer', podId: 'pod-alpha', role: 'AGENT', skills: ['CS', 'ACC'], off: [6], maxBrands: 2 },
    { id: 'emp-006', code: 'EMP-006', name: 'Ishaan Verma', podId: 'pod-alpha', role: 'SPECIALIST', skills: ['CS', 'ACC', 'RETENTION', 'NDR'], off: [2], maxBrands: 3, compOff: 2 },
    { id: 'emp-007', code: 'EMP-007', name: 'Tanya Kapoor', podId: 'pod-alpha', role: 'SENIOR_AGENT', skills: ['CS', 'ACC', 'NDR'], off: [3], maxBrands: 2 },
    { id: 'emp-008', code: 'EMP-008', name: 'Arjun Bhatia', podId: 'pod-alpha', role: 'SPECIALIST', skills: ['CS', 'RETENTION', 'NDR'], off: [4], maxBrands: 3 },

    // Pod Beta (EMP-009 to EMP-016)
    { id: 'emp-009', code: 'EMP-009', name: 'Karthik Reddy', podId: 'pod-beta', role: 'POD_LEAD', skills: ['CS', 'ACC', 'RETENTION', 'NDR'], off: [0], maxBrands: 3 },
    { id: 'emp-010', code: 'EMP-010', name: 'Kabir Joshi', podId: 'pod-beta', role: 'AGENT', skills: ['CS', 'NDR'], off: [1], maxBrands: 2 },
    { id: 'emp-011', code: 'EMP-011', name: 'Ananya Sengupta', podId: 'pod-beta', role: 'AGENT', skills: ['CS', 'RETENTION'], off: [0], maxBrands: 2 },
    { id: 'emp-012', code: 'EMP-012', name: 'Siddharth Rao', podId: 'pod-beta', role: 'AGENT', skills: ['CS', 'ACC'], off: [0], maxBrands: 2 },
    { id: 'emp-013', code: 'EMP-013', name: 'Pooja Deshpande', podId: 'pod-beta', role: 'SENIOR_AGENT', skills: ['CS', 'RETENTION'], off: [2], maxBrands: 2, compOff: 1 },
    { id: 'emp-014', code: 'EMP-014', name: 'Devansh Mehta', podId: 'pod-beta', role: 'AGENT', skills: ['CS', 'NDR'], off: [4], maxBrands: 2 },
    { id: 'emp-015', code: 'EMP-015', name: 'Riya Chatterjee', podId: 'pod-beta', role: 'AGENT', skills: ['ACC', 'NDR', 'RETENTION'], off: [0], maxBrands: 2 },
    { id: 'emp-016', code: 'EMP-016', name: 'Manav Khanna', podId: 'pod-beta', role: 'SPECIALIST', skills: ['CS', 'ACC', 'NDR'], off: [5], maxBrands: 3 },

    // Pod Gamma (EMP-017 to EMP-024)
    { id: 'emp-017', code: 'EMP-017', name: 'Sneha Krishnan', podId: 'pod-gamma', role: 'POD_LEAD', skills: ['CS', 'ACC', 'RETENTION', 'NDR'], off: [0], maxBrands: 3 },
    { id: 'emp-018', code: 'EMP-018', name: 'Priya Deshmukh', podId: 'pod-gamma', role: 'AGENT', skills: ['CS', 'ACC', 'RETENTION'], off: [3], maxBrands: 2 },
    { id: 'emp-019', code: 'EMP-019', name: 'Vikram Malhotra', podId: 'pod-gamma', role: 'SENIOR_AGENT', skills: ['CS', 'NDR'], off: [0], maxBrands: 2 },
    { id: 'emp-020', code: 'EMP-020', name: 'Aditi Saxena', podId: 'pod-gamma', role: 'AGENT', skills: ['CS'], off: [1], maxBrands: 2 },
    { id: 'emp-021', code: 'EMP-021', name: 'Nikhil Bansal', podId: 'pod-gamma', role: 'AGENT', skills: ['CS', 'NDR'], off: [3], maxBrands: 2 },
    { id: 'emp-022', code: 'EMP-022', name: 'Shreya Pillai', podId: 'pod-gamma', role: 'SENIOR_AGENT', skills: ['CS', 'RETENTION', 'ACC'], off: [5], maxBrands: 2 },
    { id: 'emp-023', code: 'EMP-023', name: 'Kunal Tiwari', podId: 'pod-gamma', role: 'AGENT', skills: ['CS', 'ACC'], off: [6], maxBrands: 2 },
    { id: 'emp-024', code: 'EMP-024', name: 'Zoya Merchant', podId: 'pod-gamma', role: 'SPECIALIST', skills: ['CS', 'ACC', 'RETENTION', 'NDR'], off: [2], maxBrands: 3, compOff: 1 },

    // Pod Delta (EMP-025 to EMP-032)
    { id: 'emp-025', code: 'EMP-025', name: 'Varun Choudhary', podId: 'pod-delta', role: 'POD_LEAD', skills: ['CS', 'ACC', 'RETENTION', 'NDR'], off: [0], maxBrands: 3 },
    { id: 'emp-026', code: 'EMP-026', name: 'Nandini Gokhale', podId: 'pod-delta', role: 'AGENT', skills: ['CS', 'ACC'], off: [1], maxBrands: 2, compOff: 2 },
    { id: 'emp-027', code: 'EMP-027', name: 'Harshvardhan Roy', podId: 'pod-delta', role: 'SENIOR_AGENT', skills: ['CS', 'RETENTION', 'NDR'], off: [4], maxBrands: 2 },
    { id: 'emp-028', code: 'EMP-028', name: 'Simran Gill', podId: 'pod-delta', role: 'AGENT', skills: ['ACC', 'NDR'], off: [0], maxBrands: 2 },
    { id: 'emp-029', code: 'EMP-029', name: 'Pranav Agarwal', podId: 'pod-delta', role: 'AGENT', skills: ['CS', 'NDR'], off: [0], maxBrands: 2 },
    { id: 'emp-030', code: 'EMP-030', name: 'Kavya Hegde', podId: 'pod-delta', role: 'AGENT', skills: ['CS', 'ACC'], off: [0], maxBrands: 2 },
    { id: 'emp-031', code: 'EMP-031', name: 'Yashwant Patil', podId: 'pod-delta', role: 'SPECIALIST', skills: ['CS', 'ACC', 'RETENTION', 'NDR'], off: [6], maxBrands: 3 },
    { id: 'emp-032', code: 'EMP-032', name: 'Farah Siddiqui', podId: 'pod-delta', role: 'SPECIALIST', skills: ['CS', 'ACC', 'RETENTION', 'NDR'], off: [5], maxBrands: 3 },
  ];

  const employees: Employee[] = empSpecs.map((spec, idx) => {
    const emailSlug = spec.name.toLowerCase().replace(/[^a-z]+/g, '.');
    return {
      id: spec.id,
      employeeCode: spec.code,
      fullName: spec.name,
      email: `${emailSlug}@rosterflow.io`,
      phone: `+91 98${String(10000000 + idx * 123457).slice(0, 8)}`,
      podId: spec.podId,
      role: spec.role,
      skills: spec.skills,
      employmentStatus: 'ACTIVE',
      joiningDate: '2025-04-01',
      weeklyOffPreferences: spec.off,
      availability: {
        isAvailable: true,
        preferredShift: spec.shift ?? 'GENERAL',
      },
      maxDailyBrands: spec.maxBrands ?? 2,
      compOffBalance: spec.compOff ?? 0,
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    };
  });

  // 15 Brands: 12 Single-Resource (80%) + 3 Multi-Resource (20%)
  const brands: Brand[] = [
    // Single-resource brands (12)
    {
      id: 'brd-001',
      brandCode: 'BRD-001',
      name: 'Aurelia Skincare',
      description: 'Clean botanical skincare D2C brand (Single dedicated operator).',
      podId: 'pod-alpha',
      status: 'ACTIVE',
      resourceType: 'SINGLE_RESOURCE',
      defaultOperatingPattern: '365_DAYS',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'brd-002',
      brandCode: 'BRD-002',
      name: 'Solstice Nutrition',
      description: 'Daily supplements and protein D2C storefront.',
      podId: 'pod-alpha',
      status: 'ACTIVE',
      resourceType: 'SINGLE_RESOURCE',
      defaultOperatingPattern: 'PUBLIC_HOLIDAYS_OFF',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'brd-003',
      brandCode: 'BRD-003',
      name: 'Loom & Leaf Home',
      description: 'Organic cotton bedding and bath textiles.',
      podId: 'pod-alpha',
      status: 'ACTIVE',
      resourceType: 'SINGLE_RESOURCE',
      defaultOperatingPattern: 'SUNDAYS_AND_HOLIDAYS_OFF',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'brd-004',
      brandCode: 'BRD-004',
      name: 'Verdant Brew Co.',
      description: 'Cold-pressed matcha and artisanal wellness teas.',
      podId: 'pod-alpha',
      status: 'ACTIVE',
      resourceType: 'SINGLE_RESOURCE',
      defaultOperatingPattern: 'PUBLIC_HOLIDAYS_OFF',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'brd-005',
      brandCode: 'BRD-005',
      name: 'UrbanStride Footwear',
      description: 'Direct-to-consumer performance walking sneakers.',
      podId: 'pod-beta',
      status: 'ACTIVE',
      resourceType: 'SINGLE_RESOURCE',
      defaultOperatingPattern: '365_DAYS',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'brd-006',
      brandCode: 'BRD-006',
      name: 'NaturaPet Essentials',
      description: 'Vet-formulated pet nutrition and grooming.',
      podId: 'pod-beta',
      status: 'ACTIVE',
      resourceType: 'SINGLE_RESOURCE',
      defaultOperatingPattern: 'SUNDAYS_AND_HOLIDAYS_OFF',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'brd-007',
      brandCode: 'BRD-007',
      name: 'Chronos Watchworks',
      description: 'Minimalist mechanical and quartz wristwatches.',
      podId: 'pod-beta',
      status: 'ACTIVE',
      resourceType: 'SINGLE_RESOURCE',
      defaultOperatingPattern: 'PUBLIC_HOLIDAYS_OFF',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'brd-008',
      brandCode: 'BRD-008',
      name: 'GlowCraft Cosmetics',
      description: 'Cruelty-free color cosmetics and lip care.',
      podId: 'pod-gamma',
      status: 'ACTIVE',
      resourceType: 'SINGLE_RESOURCE',
      defaultOperatingPattern: '365_DAYS',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'brd-009',
      brandCode: 'BRD-009',
      name: 'TerraRoast Coffee',
      description: 'Single-origin specialty coffee subscriptions.',
      podId: 'pod-gamma',
      status: 'ACTIVE',
      resourceType: 'SINGLE_RESOURCE',
      defaultOperatingPattern: 'SUNDAYS_AND_HOLIDAYS_OFF',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'brd-010',
      brandCode: 'BRD-010',
      name: 'PureThread Apparel',
      description: 'Everyday basics and bamboo-blend activewear.',
      podId: 'pod-gamma',
      status: 'ACTIVE',
      resourceType: 'SINGLE_RESOURCE',
      defaultOperatingPattern: 'SUNDAYS_AND_HOLIDAYS_OFF',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'brd-011',
      brandCode: 'BRD-011',
      name: 'Zenith Audio',
      description: 'Studio headphones and wireless earbuds.',
      podId: 'pod-delta',
      status: 'ACTIVE',
      resourceType: 'SINGLE_RESOURCE',
      defaultOperatingPattern: 'PUBLIC_HOLIDAYS_OFF',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'brd-012',
      brandCode: 'BRD-012',
      name: 'Bramble Kids',
      description: 'Wooden STEM toys and organic baby gear.',
      podId: 'pod-delta',
      status: 'ACTIVE',
      resourceType: 'SINGLE_RESOURCE',
      defaultOperatingPattern: 'SUNDAYS_AND_HOLIDAYS_OFF',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    // Multi-resource brands (3)
    {
      id: 'brd-013',
      brandCode: 'BRD-013',
      name: 'Veloce Athletics',
      description: 'High-volume athletic gear with dedicated CS, ACC, and NDR specialists.',
      podId: 'pod-beta',
      status: 'ACTIVE',
      resourceType: 'MULTI_RESOURCE',
      defaultOperatingPattern: '365_DAYS',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'brd-014',
      brandCode: 'BRD-014',
      name: 'Kinetix Smart Home',
      description: 'Connected home devices with 2-person daily CS desk and specialized retention.',
      podId: 'pod-gamma',
      status: 'ACTIVE',
      resourceType: 'MULTI_RESOURCE',
      defaultOperatingPattern: '365_DAYS',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'brd-015',
      brandCode: 'BRD-015',
      name: 'Apex Botanics',
      description: 'Luxury ayurvedic wellness with multi-employee process coverage.',
      podId: 'pod-delta',
      status: 'ACTIVE',
      resourceType: 'MULTI_RESOURCE',
      defaultOperatingPattern: 'PUBLIC_HOLIDAYS_OFF',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
  ];

  const processes: Process[] = [];
  const workingRules: WorkingRule[] = [];
  const assignments: Assignment[] = [];

  const addProcAndRule = (opts: {
    id: string;
    code: string;
    brandId: string;
    category: ProcessCategory;
    name: string;
    shortCode: string;
    pattern: OperatingPattern;
    minStaff?: number;
    dayStaff?: Partial<Record<Weekday, number>>;
  }) => {
    processes.push({
      id: opts.id,
      processCode: opts.code,
      brandId: opts.brandId,
      name: opts.name,
      shortCode: opts.shortCode,
      category: opts.category,
      description: `${opts.name} operations`,
      status: 'ACTIVE',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    });
    workingRules.push({
      id: `rule-${opts.id}`,
      brandId: opts.brandId,
      processId: opts.id,
      operatingPattern: opts.pattern,
      minDailyStaffing: opts.minStaff ?? 1,
      daySpecificStaffing: opts.dayStaff ?? {},
      shiftType: 'GENERAL',
      exclusiveShift: false,
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    });
  };

  const addAsgn = (
    id: string,
    employeeId: string,
    brandId: string,
    processId: string,
    allocationType: Assignment['allocationType'] = 'PRIMARY'
  ) => {
    assignments.push({
      id,
      employeeId,
      brandId,
      processId,
      allocationType,
      shiftType: 'GENERAL',
      status: 'ACTIVE',
      effectiveFrom: '2025-04-01',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    });
  };

  // Single-resource brand processes & 1:1 dedicated assignments
  // BRD-001 Aurelia Skincare -> EMP-002 (Aarav Nair) — SUNDAYS_AND_HOLIDAYS_OFF for ACC/NDR, 365_DAYS for CS?
  // Note: If a single-resource brand runs SUNDAYS_AND_HOLIDAYS_OFF on all processes, it has 0 conflicts by default;
  // if CS runs 365_DAYS with only 1 employee, weekly-off days either trigger preference override warning or need relief.
  // Let's configure realistic variety!
  addProcAndRule({ id: 'proc-001-cs', code: 'BRD001-CS', brandId: 'brd-001', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addProcAndRule({ id: 'proc-001-acc', code: 'BRD001-ACC', brandId: 'brd-001', category: 'ACC', name: 'Abandoned Cart Conversion (ACC)', shortCode: 'ACC', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addProcAndRule({ id: 'proc-001-ndr', code: 'BRD001-NDR', brandId: 'brd-001', category: 'NDR', name: 'Non-Delivery Report (NDR)', shortCode: 'NDR', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addAsgn('asgn-001', 'emp-002', 'brd-001', 'proc-001-cs');
  addAsgn('asgn-002', 'emp-002', 'brd-001', 'proc-001-acc');
  addAsgn('asgn-003', 'emp-002', 'brd-001', 'proc-001-ndr');

  // BRD-002 Solstice Nutrition -> EMP-003 (Diya Menon) [Has approved leave Dec 15-16!]
  addProcAndRule({ id: 'proc-002-cs', code: 'BRD002-CS', brandId: 'brd-002', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: 'PUBLIC_HOLIDAYS_OFF' });
  addProcAndRule({ id: 'proc-002-ret', code: 'BRD002-RET', brandId: 'brd-002', category: 'RETENTION', name: 'Retention', shortCode: 'RET', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addAsgn('asgn-004', 'emp-003', 'brd-002', 'proc-002-cs');
  addAsgn('asgn-005', 'emp-003', 'brd-002', 'proc-002-ret');

  // BRD-003 Loom & Leaf Home -> EMP-004 (Rohan Kulkarni)
  addProcAndRule({ id: 'proc-003-cs', code: 'BRD003-CS', brandId: 'brd-003', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addProcAndRule({ id: 'proc-003-ndr', code: 'BRD003-NDR', brandId: 'brd-003', category: 'NDR', name: 'Non-Delivery Report (NDR)', shortCode: 'NDR', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addAsgn('asgn-006', 'emp-004', 'brd-003', 'proc-003-cs');
  addAsgn('asgn-007', 'emp-004', 'brd-003', 'proc-003-ndr');

  // BRD-004 Verdant Brew Co. -> EMP-005 (Meera Iyer)
  addProcAndRule({ id: 'proc-004-cs', code: 'BRD004-CS', brandId: 'brd-004', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: 'PUBLIC_HOLIDAYS_OFF' });
  addProcAndRule({ id: 'proc-004-acc', code: 'BRD004-ACC', brandId: 'brd-004', category: 'ACC', name: 'Abandoned Cart Conversion (ACC)', shortCode: 'ACC', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addAsgn('asgn-008', 'emp-005', 'brd-004', 'proc-004-cs');
  addAsgn('asgn-009', 'emp-005', 'brd-004', 'proc-004-acc');

  // BRD-005 UrbanStride Footwear -> EMP-010 (Kabir Joshi, CS 365_DAYS + NDR Sun/Hol off)
  // Plus SECONDARY relief by Pod Specialist EMP-016 on EMP-010's Monday weekly off!
  addProcAndRule({ id: 'proc-005-cs', code: 'BRD005-CS', brandId: 'brd-005', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: '365_DAYS' });
  addProcAndRule({ id: 'proc-005-ndr', code: 'BRD005-NDR', brandId: 'brd-005', category: 'NDR', name: 'Non-Delivery Report (NDR)', shortCode: 'NDR', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addAsgn('asgn-010', 'emp-010', 'brd-005', 'proc-005-cs', 'PRIMARY');
  addAsgn('asgn-011', 'emp-010', 'brd-005', 'proc-005-ndr', 'PRIMARY');
  addAsgn('asgn-011b', 'emp-016', 'brd-005', 'proc-005-cs', 'SECONDARY');

  // BRD-006 NaturaPet Essentials -> EMP-011 (Ananya Sengupta)
  addProcAndRule({ id: 'proc-006-cs', code: 'BRD006-CS', brandId: 'brd-006', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addProcAndRule({ id: 'proc-006-ret', code: 'BRD006-RET', brandId: 'brd-006', category: 'RETENTION', name: 'Retention', shortCode: 'RET', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addAsgn('asgn-012', 'emp-011', 'brd-006', 'proc-006-cs');
  addAsgn('asgn-013', 'emp-011', 'brd-006', 'proc-006-ret');

  // BRD-007 Chronos Watchworks -> EMP-012 (Siddharth Rao)
  addProcAndRule({ id: 'proc-007-cs', code: 'BRD007-CS', brandId: 'brd-007', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: 'PUBLIC_HOLIDAYS_OFF' });
  addProcAndRule({ id: 'proc-007-acc', code: 'BRD007-ACC', brandId: 'brd-007', category: 'ACC', name: 'Abandoned Cart Conversion (ACC)', shortCode: 'ACC', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addAsgn('asgn-014', 'emp-012', 'brd-007', 'proc-007-cs');
  addAsgn('asgn-015', 'emp-012', 'brd-007', 'proc-007-acc');

  // BRD-008 GlowCraft Cosmetics -> EMP-018 (Priya Deshmukh) + EMP-024 specialist relief
  addProcAndRule({ id: 'proc-008-cs', code: 'BRD008-CS', brandId: 'brd-008', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: '365_DAYS' });
  addProcAndRule({ id: 'proc-008-acc', code: 'BRD008-ACC', brandId: 'brd-008', category: 'ACC', name: 'Abandoned Cart Conversion (ACC)', shortCode: 'ACC', pattern: 'PUBLIC_HOLIDAYS_OFF' });
  addProcAndRule({ id: 'proc-008-ret', code: 'BRD008-RET', brandId: 'brd-008', category: 'RETENTION', name: 'Retention', shortCode: 'RET', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addAsgn('asgn-016', 'emp-018', 'brd-008', 'proc-008-cs', 'PRIMARY');
  addAsgn('asgn-017', 'emp-018', 'brd-008', 'proc-008-acc', 'PRIMARY');
  addAsgn('asgn-018', 'emp-018', 'brd-008', 'proc-008-ret', 'PRIMARY');
  addAsgn('asgn-018b', 'emp-024', 'brd-008', 'proc-008-cs', 'SECONDARY');

  // BRD-009 TerraRoast Coffee & BRD-010 PureThread Apparel -> BOTH managed by EMP-019 (Vikram Malhotra)
  addProcAndRule({ id: 'proc-009-cs', code: 'BRD009-CS', brandId: 'brd-009', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addProcAndRule({ id: 'proc-009-ndr', code: 'BRD009-NDR', brandId: 'brd-009', category: 'NDR', name: 'Non-Delivery Report (NDR)', shortCode: 'NDR', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addAsgn('asgn-019', 'emp-019', 'brd-009', 'proc-009-cs');
  addAsgn('asgn-020', 'emp-019', 'brd-009', 'proc-009-ndr');

  addProcAndRule({ id: 'proc-010-cs', code: 'BRD010-CS', brandId: 'brd-010', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addProcAndRule({ id: 'proc-010-ndr', code: 'BRD010-NDR', brandId: 'brd-010', category: 'NDR', name: 'Non-Delivery Report (NDR)', shortCode: 'NDR', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addAsgn('asgn-021', 'emp-019', 'brd-010', 'proc-010-cs');
  addAsgn('asgn-022', 'emp-019', 'brd-010', 'proc-010-ndr');

  // BRD-011 Zenith Audio -> EMP-029 (Pranav Agarwal)
  addProcAndRule({ id: 'proc-011-cs', code: 'BRD011-CS', brandId: 'brd-011', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: 'PUBLIC_HOLIDAYS_OFF' });
  addProcAndRule({ id: 'proc-011-ndr', code: 'BRD011-NDR', brandId: 'brd-011', category: 'NDR', name: 'Non-Delivery Report (NDR)', shortCode: 'NDR', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addAsgn('asgn-023', 'emp-029', 'brd-011', 'proc-011-cs');
  addAsgn('asgn-024', 'emp-029', 'brd-011', 'proc-011-ndr');

  // BRD-012 Bramble Kids -> EMP-030 (Kavya Hegde)
  addProcAndRule({ id: 'proc-012-cs', code: 'BRD012-CS', brandId: 'brd-012', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addProcAndRule({ id: 'proc-012-acc', code: 'BRD012-ACC', brandId: 'brd-012', category: 'ACC', name: 'Abandoned Cart Conversion (ACC)', shortCode: 'ACC', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF' });
  addAsgn('asgn-025', 'emp-030', 'brd-012', 'proc-012-cs');
  addAsgn('asgn-026', 'emp-030', 'brd-012', 'proc-012-acc');

  // Multi-resource Brand 1: BRD-013 Veloce Athletics (EMP-013, EMP-014, EMP-015 + EMP-009 pod lead oversight)
  addProcAndRule({ id: 'proc-013-cs', code: 'BRD013-CS', brandId: 'brd-013', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: '365_DAYS', minStaff: 1, dayStaff: { 1: 2 } });
  addProcAndRule({ id: 'proc-013-acc', code: 'BRD013-ACC', brandId: 'brd-013', category: 'ACC', name: 'Abandoned Cart Conversion (ACC)', shortCode: 'ACC', pattern: 'PUBLIC_HOLIDAYS_OFF', minStaff: 1 });
  addProcAndRule({ id: 'proc-013-ndr', code: 'BRD013-NDR', brandId: 'brd-013', category: 'NDR', name: 'Non-Delivery Report (NDR)', shortCode: 'NDR', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF', minStaff: 1 });
  addAsgn('asgn-027', 'emp-013', 'brd-013', 'proc-013-cs', 'PRIMARY');
  addAsgn('asgn-028', 'emp-014', 'brd-013', 'proc-013-cs', 'PRIMARY');
  addAsgn('asgn-029', 'emp-015', 'brd-013', 'proc-013-acc', 'PRIMARY');
  addAsgn('asgn-030', 'emp-014', 'brd-013', 'proc-013-ndr', 'PRIMARY');
  addAsgn('asgn-031', 'emp-015', 'brd-013', 'proc-013-ndr', 'SECONDARY');
  addAsgn('asgn-031b', 'emp-016', 'brd-013', 'proc-013-cs', 'SECONDARY');

  // Multi-resource Brand 2: BRD-014 Kinetix Smart Home (EMP-020, EMP-021, EMP-022, EMP-023)
  addProcAndRule({ id: 'proc-014-cs', code: 'BRD014-CS', brandId: 'brd-014', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: '365_DAYS', minStaff: 2 });
  addProcAndRule({ id: 'proc-014-ret', code: 'BRD014-RET', brandId: 'brd-014', category: 'RETENTION', name: 'Retention', shortCode: 'RET', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF', minStaff: 1 });
  addProcAndRule({ id: 'proc-014-ndr', code: 'BRD014-NDR', brandId: 'brd-014', category: 'NDR', name: 'Non-Delivery Report (NDR)', shortCode: 'NDR', pattern: 'PUBLIC_HOLIDAYS_OFF', minStaff: 1 });
  addAsgn('asgn-032', 'emp-020', 'brd-014', 'proc-014-cs', 'PRIMARY');
  addAsgn('asgn-033', 'emp-021', 'brd-014', 'proc-014-cs', 'PRIMARY');
  addAsgn('asgn-034', 'emp-022', 'brd-014', 'proc-014-cs', 'PRIMARY');
  addAsgn('asgn-035', 'emp-023', 'brd-014', 'proc-014-cs', 'PRIMARY');
  addAsgn('asgn-036', 'emp-022', 'brd-014', 'proc-014-ret', 'PRIMARY');
  addAsgn('asgn-037', 'emp-024', 'brd-014', 'proc-014-ret', 'SECONDARY');
  addAsgn('asgn-038', 'emp-021', 'brd-014', 'proc-014-ndr', 'PRIMARY');
  addAsgn('asgn-039', 'emp-024', 'brd-014', 'proc-014-ndr', 'SECONDARY');

  // Multi-resource Brand 3: BRD-015 Apex Botanics (EMP-026, EMP-027, EMP-028 + EMP-031, EMP-032)
  addProcAndRule({ id: 'proc-015-cs', code: 'BRD015-CS', brandId: 'brd-015', category: 'CS', name: 'Customer Support (CS)', shortCode: 'CS', pattern: '365_DAYS', minStaff: 1 });
  addProcAndRule({ id: 'proc-015-acc', code: 'BRD015-ACC', brandId: 'brd-015', category: 'ACC', name: 'Abandoned Cart Conversion (ACC)', shortCode: 'ACC', pattern: 'PUBLIC_HOLIDAYS_OFF', minStaff: 1 });
  addProcAndRule({ id: 'proc-015-ret', code: 'BRD015-RET', brandId: 'brd-015', category: 'RETENTION', name: 'Retention', shortCode: 'RET', pattern: 'SUNDAYS_AND_HOLIDAYS_OFF', minStaff: 1 });
  addAsgn('asgn-040', 'emp-026', 'brd-015', 'proc-015-cs', 'PRIMARY');
  addAsgn('asgn-041', 'emp-027', 'brd-015', 'proc-015-cs', 'PRIMARY');
  addAsgn('asgn-042', 'emp-028', 'brd-015', 'proc-015-acc', 'PRIMARY');
  addAsgn('asgn-043', 'emp-027', 'brd-015', 'proc-015-ret', 'PRIMARY');
  addAsgn('asgn-044', 'emp-031', 'brd-015', 'proc-015-acc', 'SECONDARY');
  addAsgn('asgn-045', 'emp-032', 'brd-015', 'proc-015-cs', 'SECONDARY');

  // Additional realistic specialist & pod-lead secondary assignments so all 32 team members participate
  addAsgn('asgn-046', 'emp-006', 'brd-004', 'proc-004-cs', 'SECONDARY');
  addAsgn('asgn-047', 'emp-007', 'brd-003', 'proc-003-cs', 'SECONDARY');
  addAsgn('asgn-048', 'emp-008', 'brd-001', 'proc-001-acc', 'BACKUP');
  addAsgn('asgn-049', 'emp-001', 'brd-002', 'proc-002-ret', 'BACKUP');
  addAsgn('asgn-050', 'emp-009', 'brd-013', 'proc-013-acc', 'SECONDARY');
  addAsgn('asgn-051', 'emp-017', 'brd-014', 'proc-014-ret', 'BACKUP');
  addAsgn('asgn-052', 'emp-025', 'brd-015', 'proc-015-ret', 'SECONDARY');

  const publicHolidays: PublicHoliday[] = [
    {
      id: 'hol-2026-12-25',
      name: 'Christmas Day',
      date: '2026-12-25',
      region: 'IN',
      description: 'National public holiday — only 365-day processes operate.',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'hol-2027-01-01',
      name: "New Year's Day",
      date: '2027-01-01',
      region: 'IN',
      description: 'Public holiday across standard operations.',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'hol-2027-01-26',
      name: 'Republic Day',
      date: '2027-01-26',
      region: 'IN',
      description: 'National holiday — India operations.',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
  ];

  const leaveRequests: LeaveRequest[] = [
    {
      id: 'leave-001',
      employeeId: 'emp-003',
      leaveType: 'PLANNED',
      startDate: '2026-12-15',
      endDate: '2026-12-16',
      status: 'APPROVED',
      reason: 'Family wedding travel (Solstice Nutrition sole operator)',
      approvedBy: 'Neha Sharma (Pod Alpha Lead)',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'leave-002',
      employeeId: 'emp-013',
      leaveType: 'PLANNED',
      startDate: '2026-12-18',
      endDate: '2026-12-19',
      status: 'APPROVED',
      reason: 'Scheduled annual break (Multi-resource brand Veloce Athletics)',
      approvedBy: 'Karthik Reddy (Pod Beta Lead)',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'leave-003',
      employeeId: 'emp-026',
      leaveType: 'COMP_OFF',
      startDate: '2026-12-14',
      endDate: '2026-12-14',
      status: 'APPROVED',
      reason: 'Comp-off availed for holiday shift coverage',
      approvedBy: 'Varun Choudhary (Pod Delta Lead)',
      compOffEarnedDate: '2026-11-08',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'leave-004',
      employeeId: 'emp-020',
      leaveType: 'PLANNED',
      startDate: '2026-12-22',
      endDate: '2026-12-24',
      status: 'PENDING',
      reason: 'Year-end personal travel request',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'leave-005',
      employeeId: 'emp-008',
      leaveType: 'PLANNED',
      startDate: '2026-12-20',
      endDate: '2026-12-21',
      status: 'REJECTED',
      reason: 'Peak festive coverage window',
      approvedBy: 'Neha Sharma (Pod Alpha Lead)',
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
  ];

  // Generate real initial December 2026 roster using the deterministic scheduling engine
  const generated = generateMonthlyRoster({
    month: 12,
    year: 2026,
    title: 'December 2026 Master Roster',
    rosterId: 'rost-2026-12',
    employees,
    brands,
    processes,
    workingRules,
    assignments,
    publicHolidays,
    leaveRequests,
    settings,
  });

  return {
    pods,
    employees,
    brands,
    processes,
    workingRules,
    assignments,
    publicHolidays,
    leaveRequests,
    rosters: [generated.roster],
    rosterEntries: generated.entries,
    conflicts: generated.conflicts,
    settings,
  };
}
