import { and, desc, eq, gte, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { cronRuns, members, projectMembers, projects, reminders, reports, settings } from '@/db/schema';
import type { Member, Project, Settings } from '@/db/schema';
import type { DailyReportData } from '@/domain/report';
import { decrypt, encrypt } from '@/lib/crypto';
import { ictDate } from '@/lib/time';

const RUNNING_TTL_MS = 10 * 60_000;

/** Returns true if the caller now owns the run. `now` is injectable for tests. */
export async function claimRun(
  db: Db,
  scope: string,
  slot: string,
  date: string,
  now: Date = new Date(),
): Promise<boolean> {
  const staleBefore = new Date(now.getTime() - RUNNING_TTL_MS);
  // Insert, or take over only a failed row / a stale running row. Atomic in one statement.
  const rows = await db
    .insert(cronRuns)
    .values({ scope, slot, date, status: 'running', updatedAt: now })
    .onConflictDoUpdate({
      target: [cronRuns.scope, cronRuns.slot, cronRuns.date],
      set: { status: 'running', error: null, updatedAt: now },
      setWhere: sql`${cronRuns.status} = 'failed' or (${cronRuns.status} = 'running' and ${cronRuns.updatedAt} <= ${staleBefore.toISOString()}::timestamptz)`,
    })
    .returning({ id: cronRuns.id });
  return rows.length > 0;
}

export async function finishRun(
  db: Db,
  scope: string,
  slot: string,
  date: string,
  ok: boolean,
  error?: string,
): Promise<void> {
  await db
    .update(cronRuns)
    .set({ status: ok ? 'success' : 'failed', error: ok ? null : (error ?? null), updatedAt: new Date() })
    .where(and(eq(cronRuns.scope, scope), eq(cronRuns.slot, slot), eq(cronRuns.date, date)));
}

/** cron_runs of the last `days` days (including `today`), newest first. */
export async function listRecentRuns(db: Db, days = 7, today: string = ictDate(new Date())) {
  const from = new Date(`${today}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - (days - 1));
  const fromDate = from.toISOString().slice(0, 10);
  return db
    .select()
    .from(cronRuns)
    .where(gte(cronRuns.date, fromDate))
    .orderBy(desc(cronRuns.date), desc(cronRuns.updatedAt), desc(cronRuns.id));
}

export async function listRunsOn(db: Db, date: string, slot: string) {
  return db
    .select()
    .from(cronRuns)
    .where(and(eq(cronRuns.date, date), eq(cronRuns.slot, slot)))
    .orderBy(cronRuns.id);
}

export async function getSettings(db: Db): Promise<Settings> {
  await db.insert(settings).values({ id: 1 }).onConflictDoNothing();
  const [row] = await db.select().from(settings).where(eq(settings.id, 1));
  return row;
}

export type SettingsPatch = Partial<Omit<Settings, 'id' | 'backlogApiKeyEnc'>> & {
  /** Plaintext; stored encrypted. */
  backlogApiKey?: string;
};

export async function updateSettings(db: Db, patch: SettingsPatch): Promise<Settings> {
  await getSettings(db);
  const { backlogApiKey, ...rest } = patch;
  const set: Partial<typeof settings.$inferInsert> = { ...rest };
  if (backlogApiKey !== undefined) set.backlogApiKeyEnc = encrypt(backlogApiKey);
  if (Object.keys(set).length > 0) await db.update(settings).set(set).where(eq(settings.id, 1));
  return getSettings(db);
}

export async function getBacklogApiKey(db: Db): Promise<string | null> {
  const s = await getSettings(db);
  return s.backlogApiKeyEnc ? decrypt(s.backlogApiKeyEnc) : null;
}

export async function listEnabledProjects(db: Db) {
  return db.select().from(projects).where(eq(projects.enabled, true)).orderBy(projects.id);
}

export async function listMembers(db: Db): Promise<Map<number, Member>> {
  const rows = await db.select().from(members);
  return new Map(rows.map((m) => [m.backlogUserId, m]));
}

export async function lastReminder(
  db: Db,
  projectId: number,
  issueKey: string,
): Promise<{ attempt: number; sentAt: Date } | null> {
  const [row] = await db
    .select({ attempt: reminders.attempt, sentAt: reminders.sentAt })
    .from(reminders)
    .where(and(eq(reminders.projectId, projectId), eq(reminders.issueKey, issueKey)))
    .orderBy(desc(reminders.sentAt), desc(reminders.id))
    .limit(1);
  return row ?? null;
}

export async function insertReminders(db: Db, rows: (typeof reminders.$inferInsert)[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(reminders).values(rows);
}

export async function remindersOn(db: Db, projectId: number, date: string) {
  return db
    .select()
    .from(reminders)
    .where(and(eq(reminders.projectId, projectId), eq(reminders.date, date)))
    .orderBy(reminders.id);
}

export async function saveReport(db: Db, date: string, digestText: string, data: DailyReportData): Promise<void> {
  await db
    .insert(reports)
    .values({ date, digestText, data })
    .onConflictDoUpdate({ target: reports.date, set: { digestText, data, createdAt: new Date() } });
}

export async function getReport(db: Db, date: string) {
  const [row] = await db.select().from(reports).where(eq(reports.date, date));
  return row ?? null;
}

export async function listReportDates(db: Db): Promise<string[]> {
  const rows = await db.select({ date: reports.date }).from(reports).orderBy(desc(reports.date));
  return rows.map((r) => r.date);
}

export async function listAllProjects(db: Db): Promise<Project[]> {
  return db.select().from(projects).orderBy(projects.id);
}

export async function getProject(db: Db, id: number): Promise<Project | null> {
  const [row] = await db.select().from(projects).where(eq(projects.id, id));
  return row ?? null;
}

export async function insertProject(db: Db, row: typeof projects.$inferInsert): Promise<Project> {
  const [p] = await db.insert(projects).values(row).returning();
  return p;
}

export async function updateProjectRow(
  db: Db,
  id: number,
  patch: Partial<Pick<Project, 'enabled' | 'chatSpaceName' | 'statusMap'>>,
): Promise<void> {
  if (Object.keys(patch).length === 0) return;
  await db.update(projects).set(patch).where(eq(projects.id, id));
}

/** Insert or refresh name by backlogUserId; never overwrites chatUserId. */
export async function upsertMember(
  db: Db,
  m: { backlogUserId: number; displayName: string },
): Promise<Member> {
  const [row] = await db
    .insert(members)
    .values({ backlogUserId: m.backlogUserId, displayName: m.displayName })
    .onConflictDoUpdate({ target: members.backlogUserId, set: { displayName: m.displayName } })
    .returning();
  return row;
}

/** Link a member to a project; an existing link (and its role) is left untouched. */
export async function upsertProjectMember(db: Db, projectId: number, memberId: number): Promise<void> {
  await db.insert(projectMembers).values({ projectId, memberId }).onConflictDoNothing();
}

export async function listProjectMembers(db: Db, projectId: number) {
  return db
    .select({
      id: members.id,
      backlogUserId: members.backlogUserId,
      displayName: members.displayName,
      chatUserId: members.chatUserId,
      role: projectMembers.role,
      projectId: projectMembers.projectId,
    })
    .from(projectMembers)
    .innerJoin(members, eq(members.id, projectMembers.memberId))
    .where(eq(projectMembers.projectId, projectId))
    .orderBy(members.displayName);
}

export async function updateMemberRow(
  db: Db,
  id: number,
  patch: { chatUserId?: string | null },
): Promise<void> {
  if (patch.chatUserId !== undefined) {
    await db.update(members).set({ chatUserId: patch.chatUserId }).where(eq(members.id, id));
  }
}

/** Role lives on project_members; without projectId it applies to every project of the member. */
export async function updateMemberRole(db: Db, memberId: number, role: string, projectId?: number): Promise<void> {
  const where =
    projectId === undefined
      ? eq(projectMembers.memberId, memberId)
      : and(eq(projectMembers.memberId, memberId), eq(projectMembers.projectId, projectId));
  await db.update(projectMembers).set({ role }).where(where);
}
