import fs from 'node:fs/promises';
import path from 'node:path';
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
  RosterDatabaseSnapshot,
  RosterEntry,
  WorkingRule,
} from '@/lib/domain/types';
import {
  AppSettingsModel,
  AssignmentModel,
  BrandModel,
  ConflictModel,
  EmployeeModel,
  LeaveRequestModel,
  PodModel,
  ProcessModel,
  PublicHolidayModel,
  RosterEntryModel,
  RosterModel,
  WorkingRuleModel,
} from './models';
import { connectToMongo, isMongoConfigured } from './mongoose';
import { buildInitialSeedData } from './seedData';

declare global {
  var __rosterMemoryDb: RosterDatabaseSnapshot | undefined;
}

const DATA_FILE_PATH = path.join(process.cwd(), '.data', 'rosterflow-db.json');

async function loadLocalSnapshot(): Promise<RosterDatabaseSnapshot> {
  if (globalThis.__rosterMemoryDb) {
    return globalThis.__rosterMemoryDb;
  }

  try {
    const raw = await fs.readFile(DATA_FILE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as RosterDatabaseSnapshot;
    globalThis.__rosterMemoryDb = parsed;
    return parsed;
  } catch {
    const seeded = buildInitialSeedData();
    globalThis.__rosterMemoryDb = seeded;
    await persistLocalSnapshot(seeded);
    return seeded;
  }
}

async function persistLocalSnapshot(snapshot: RosterDatabaseSnapshot): Promise<void> {
  globalThis.__rosterMemoryDb = snapshot;
  try {
    await fs.mkdir(path.dirname(DATA_FILE_PATH), { recursive: true });
    await fs.writeFile(DATA_FILE_PATH, JSON.stringify(snapshot, null, 2), 'utf-8');
  } catch {
    // Read-only serverless filesystem fallback: keep in globalThis.__rosterMemoryDb
  }
}

function stripMongoFields<T>(docs: Array<Record<string, unknown>>): T[] {
  return docs.map((d) => {
    const clone = { ...d };
    delete clone._id;
    return clone as unknown as T;
  });
}

export async function ensureSeeded(): Promise<{ mode: 'mongodb' | 'local'; seededNow: boolean }> {
  if (!isMongoConfigured()) {
    await loadLocalSnapshot();
    return { mode: 'local', seededNow: false };
  }

  await connectToMongo();
  const existingCount = await EmployeeModel.countDocuments();
  if (existingCount > 0) {
    return { mode: 'mongodb', seededNow: false };
  }

  const seed = buildInitialSeedData();
  await replaceAllInMongo(seed);
  return { mode: 'mongodb', seededNow: true };
}

async function replaceAllInMongo(seed: RosterDatabaseSnapshot): Promise<void> {
  await connectToMongo();
  await RosterModel.collection.dropIndex('year_1_month_1').catch(() => {});
  await Promise.all([
    PodModel.deleteMany({}),
    EmployeeModel.deleteMany({}),
    BrandModel.deleteMany({}),
    ProcessModel.deleteMany({}),
    WorkingRuleModel.deleteMany({}),
    AssignmentModel.deleteMany({}),
    PublicHolidayModel.deleteMany({}),
    LeaveRequestModel.deleteMany({}),
    RosterModel.deleteMany({}),
    RosterEntryModel.deleteMany({}),
    ConflictModel.deleteMany({}),
    AppSettingsModel.deleteMany({}),
  ]);

  await Promise.all([
    PodModel.insertMany(seed.pods),
    EmployeeModel.insertMany(seed.employees),
    BrandModel.insertMany(seed.brands),
    ProcessModel.insertMany(seed.processes),
    WorkingRuleModel.insertMany(seed.workingRules),
    AssignmentModel.insertMany(seed.assignments),
    PublicHolidayModel.insertMany(seed.publicHolidays),
    LeaveRequestModel.insertMany(seed.leaveRequests),
    RosterModel.insertMany(seed.rosters),
    RosterEntryModel.insertMany(seed.rosterEntries),
    ConflictModel.insertMany(seed.conflicts),
    AppSettingsModel.create({ key: 'GLOBAL', ...seed.settings }),
  ]);
}

export async function resetToSeedData(): Promise<{ mode: 'mongodb' | 'local' }> {
  const seed = buildInitialSeedData();
  if (!isMongoConfigured()) {
    await persistLocalSnapshot(seed);
    return { mode: 'local' };
  }
  await replaceAllInMongo(seed);
  return { mode: 'mongodb' };
}

export async function getFullSnapshot(): Promise<{
  mode: 'mongodb' | 'local';
  data: RosterDatabaseSnapshot;
}> {
  if (!isMongoConfigured()) {
    const data = await loadLocalSnapshot();
    return { mode: 'local', data };
  }

  await ensureSeeded();
  const [
    pods,
    employees,
    brands,
    processes,
    workingRules,
    assignments,
    publicHolidays,
    leaveRequests,
    rosters,
    rosterEntries,
    conflicts,
    settingsDoc,
  ] = await Promise.all([
    PodModel.find().lean(),
    EmployeeModel.find().lean(),
    BrandModel.find().lean(),
    ProcessModel.find().lean(),
    WorkingRuleModel.find().lean(),
    AssignmentModel.find().lean(),
    PublicHolidayModel.find().lean(),
    LeaveRequestModel.find().lean(),
    RosterModel.find().lean(),
    RosterEntryModel.find().lean(),
    ConflictModel.find().lean(),
    AppSettingsModel.findOne({ key: 'GLOBAL' }).lean(),
  ]);

  const defaultSettings = buildInitialSeedData().settings;
  const settings: AppSettings = settingsDoc
    ? {
        companyName: settingsDoc.companyName,
        defaultHolidayRegion: settingsDoc.defaultHolidayRegion,
        maxConsecutiveWorkingDays: settingsDoc.maxConsecutiveWorkingDays,
        preferSoftWeeklyOffsOverCoverageGap: settingsDoc.preferSoftWeeklyOffsOverCoverageGap,
        autoFlagSingleResourceRisk: settingsDoc.autoFlagSingleResourceRisk,
        ...(settingsDoc.scenarioRestorePoint
          ? { scenarioRestorePoint: settingsDoc.scenarioRestorePoint }
          : {}),
      }
    : defaultSettings;

  return {
    mode: 'mongodb',
    data: {
      pods: stripMongoFields<Pod>(pods as unknown as Array<Record<string, unknown>>),
      employees: stripMongoFields<Employee>(employees as unknown as Array<Record<string, unknown>>),
      brands: stripMongoFields<Brand>(brands as unknown as Array<Record<string, unknown>>),
      processes: stripMongoFields<Process>(processes as unknown as Array<Record<string, unknown>>),
      workingRules: stripMongoFields<WorkingRule>(workingRules as unknown as Array<Record<string, unknown>>),
      assignments: stripMongoFields<Assignment>(assignments as unknown as Array<Record<string, unknown>>),
      publicHolidays: stripMongoFields<PublicHoliday>(publicHolidays as unknown as Array<Record<string, unknown>>),
      leaveRequests: stripMongoFields<LeaveRequest>(leaveRequests as unknown as Array<Record<string, unknown>>),
      rosters: stripMongoFields<Roster>(rosters as unknown as Array<Record<string, unknown>>),
      rosterEntries: stripMongoFields<RosterEntry>(rosterEntries as unknown as Array<Record<string, unknown>>),
      conflicts: stripMongoFields<Conflict>(conflicts as unknown as Array<Record<string, unknown>>),
      settings,
    },
  };
}

export async function mutateSnapshot<T>(
  mutator: (db: RosterDatabaseSnapshot) => T | Promise<T>
): Promise<T> {
  if (!isMongoConfigured()) {
    const db = await loadLocalSnapshot();
    const cloned = structuredClone(db);
    const result = await mutator(cloned);
    await persistLocalSnapshot(cloned);
    return result;
  }

  const { data } = await getFullSnapshot();
  const cloned = structuredClone(data);
  const result = await mutator(cloned);
  await replaceAllInMongo(cloned);
  return result;
}

export async function saveGeneratedRoster(
  roster: Roster,
  entries: RosterEntry[],
  conflicts: Conflict[]
): Promise<void> {
  const isPublishedLike = (r: { status: string }) =>
    r.status === 'PUBLISHED' || r.status === 'NEEDS_REVISION';

  if (!isMongoConfigured()) {
    await mutateSnapshot((db) => {
      const matchingRosterIds = new Set(
        db.rosters
          .filter(
            (r) =>
              (r.month === roster.month && r.year === roster.year && !isPublishedLike(r)) ||
              r.id === roster.id
          )
          .map((r) => r.id)
      );

      db.rosters = db.rosters.filter((r) => !matchingRosterIds.has(r.id));
      db.rosterEntries = db.rosterEntries.filter((e) => !matchingRosterIds.has(e.rosterId));
      db.conflicts = db.conflicts.filter((c) => !matchingRosterIds.has(c.rosterId));
      db.rosters.push(roster);
      db.rosterEntries.push(...entries);
      db.conflicts.push(...conflicts);
    });
    return;
  }

  await connectToMongo();
  // Drop legacy unique index `{ year: 1, month: 1 }` if present so published + draft versions coexist
  await RosterModel.collection.dropIndex('year_1_month_1').catch(() => {});

  const oldRosters = await RosterModel.find({
    $or: [
      {
        month: roster.month,
        year: roster.year,
        status: { $nin: ['PUBLISHED', 'NEEDS_REVISION'] },
      },
      { id: roster.id },
    ],
  }).lean();
  const oldIds = Array.from(new Set([...oldRosters.map((r) => r.id), roster.id]));

  await Promise.all([
    RosterModel.deleteMany({ id: { $in: oldIds } }),
    RosterEntryModel.deleteMany({ rosterId: { $in: oldIds } }),
    ConflictModel.deleteMany({ rosterId: { $in: oldIds } }),
  ]);

  await RosterModel.create(roster);
  if (entries.length > 0) {
    await RosterEntryModel.insertMany(entries);
  }
  if (conflicts.length > 0) {
    await ConflictModel.insertMany(conflicts);
  }
}

export async function updateRosterValidationResult(
  roster: Roster,
  entries: RosterEntry[],
  conflicts: Conflict[]
): Promise<void> {
  if (!isMongoConfigured()) {
    await mutateSnapshot((db) => {
      db.rosters = db.rosters.map((r) => (r.id === roster.id ? roster : r));
      db.rosterEntries = [
        ...db.rosterEntries.filter((e) => e.rosterId !== roster.id),
        ...entries,
      ];
      db.conflicts = [
        ...db.conflicts.filter((c) => c.rosterId !== roster.id),
        ...conflicts,
      ];
    });
    return;
  }

  await connectToMongo();
  await RosterModel.updateOne({ id: roster.id }, { $set: roster }, { upsert: true });
  await RosterEntryModel.deleteMany({ rosterId: roster.id });
  if (entries.length > 0) {
    await RosterEntryModel.insertMany(entries);
  }
  await ConflictModel.deleteMany({ rosterId: roster.id });
  if (conflicts.length > 0) {
    await ConflictModel.insertMany(conflicts);
  }
}
