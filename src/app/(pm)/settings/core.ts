import type { Db } from '@/db/client';
import type { Deps } from '@/jobs/deps';
import * as repo from '@/db/repo';
import { defaultStatusMap, type StatusGroup, type StatusMap } from '@/domain/status';

export type BacklogFactory = Deps['backlog'];

const SPACE_RE = /^spaces\/[\w-]+$/;
const USER_RE = /^users\/\d+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GROUPS: StatusGroup[] = ['open', 'done', 'closed'];

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

function checkSpace(v: string): string {
  const s = v.trim();
  if (!SPACE_RE.test(s)) throw new ValidationError('Tên Chat space không hợp lệ (dạng spaces/XXXX)');
  return s;
}

function normChatUser(v: string | null | undefined, label: string): string | null {
  const s = (v ?? '').trim();
  if (!s) return null;
  if (!USER_RE.test(s)) throw new ValidationError(`${label} không hợp lệ (dạng users/123456)`);
  return s;
}

async function backlogFor(db: Db, factory: BacklogFactory) {
  const s = await repo.getSettings(db);
  const key = await repo.getBacklogApiKey(db);
  if (!s.backlogSpaceUrl || !key) throw new ValidationError('Chưa cấu hình Backlog (URL và API key)');
  return factory(key, s.backlogSpaceUrl);
}

export async function saveBacklogConfigCore(
  db: Db,
  factory: BacklogFactory,
  form: { spaceUrl: string; apiKey?: string },
): Promise<{ ok: boolean; message: string }> {
  const spaceUrl = form.spaceUrl.trim();
  let parsed: URL | null = null;
  try {
    parsed = new URL(spaceUrl);
  } catch {
    parsed = null;
  }
  if (!parsed || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) {
    throw new ValidationError('URL Backlog không hợp lệ (phải bắt đầu bằng https://)');
  }
  const apiKey = form.apiKey?.trim();
  await repo.updateSettings(db, { backlogSpaceUrl: spaceUrl, ...(apiKey ? { backlogApiKey: apiKey } : {}) });

  const [first] = await repo.listAllProjects(db);
  if (!first) return { ok: true, message: 'Đã lưu' };
  try {
    const key = await repo.getBacklogApiKey(db);
    if (!key) throw new Error('chưa có API key');
    await factory(key, spaceUrl).getProject(first.backlogProjectKey);
    return { ok: true, message: 'Đã lưu' };
  } catch (err) {
    return {
      ok: false,
      message: `Đã lưu nhưng không kết nối được Backlog: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function addProjectCore(
  db: Db,
  factory: BacklogFactory,
  form: { backlogProjectKey: string; chatSpaceName: string },
): Promise<void> {
  const chatSpaceName = checkSpace(form.chatSpaceName);
  const key = form.backlogProjectKey.trim();
  if (!key) throw new ValidationError('Thiếu mã dự án Backlog');
  const backlog = await backlogFor(db, factory);
  const [proj, statuses] = await Promise.all([backlog.getProject(key), backlog.listStatuses(key)]);
  await repo.insertProject(db, {
    backlogProjectKey: key,
    backlogProjectId: proj.id,
    name: proj.name,
    chatSpaceName,
    statusMap: defaultStatusMap(statuses),
  });
}

export async function updateProjectCore(
  db: Db,
  id: number,
  patch: { enabled?: boolean; chatSpaceName?: string; statusMap?: StatusMap },
): Promise<void> {
  const set: Parameters<typeof repo.updateProjectRow>[2] = {};
  if (patch.enabled !== undefined) set.enabled = patch.enabled;
  if (patch.chatSpaceName !== undefined) set.chatSpaceName = checkSpace(patch.chatSpaceName);
  if (patch.statusMap !== undefined) {
    for (const g of Object.values(patch.statusMap)) {
      if (!GROUPS.includes(g)) throw new ValidationError('Nhóm trạng thái không hợp lệ');
    }
    set.statusMap = patch.statusMap;
  }
  await repo.updateProjectRow(db, id, set);
}

export async function syncMembersCore(db: Db, factory: BacklogFactory, projectId: number): Promise<number> {
  const project = await repo.getProject(db, projectId);
  if (!project) throw new ValidationError('Không tìm thấy dự án');
  const backlog = await backlogFor(db, factory);
  const users = await backlog.listProjectUsers(project.backlogProjectKey);
  for (const u of users) {
    const m = await repo.upsertMember(db, { backlogUserId: u.id, displayName: u.name });
    await repo.upsertProjectMember(db, projectId, m.id);
  }
  return users.length;
}

export async function updateMemberCore(
  db: Db,
  id: number,
  patch: { chatUserId?: string | null; role?: string },
  projectId?: number,
): Promise<void> {
  if (patch.chatUserId !== undefined) {
    await repo.updateMemberRow(db, id, { chatUserId: normChatUser(patch.chatUserId, 'Chat user id') });
  }
  if (patch.role !== undefined) {
    const role = patch.role.trim();
    if (!role) throw new ValidationError('Vai trò không được để trống');
    await repo.updateMemberRole(db, id, role, projectId);
  }
}

export async function updateScheduleCore(
  db: Db,
  form: { workingDays: number[]; holidays: string[]; pmChatUserId?: string | null },
): Promise<void> {
  const days = [...new Set(form.workingDays)].sort((a, b) => a - b);
  if (days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
    throw new ValidationError('Ngày làm việc phải nằm trong 1..7');
  }
  const holidays = [...new Set(form.holidays.map((h) => h.trim()).filter(Boolean))].sort();
  for (const h of holidays) {
    if (!DATE_RE.test(h) || Number.isNaN(Date.parse(h))) {
      throw new ValidationError(`Ngày nghỉ không hợp lệ: ${h} (dạng YYYY-MM-DD)`);
    }
  }
  const pmChatUserId = normChatUser(form.pmChatUserId, 'PM chat user id');
  await repo.updateSettings(db, { workingDays: days, holidays, pmChatUserId });
}
