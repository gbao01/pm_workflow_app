'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { BacklogClient } from '@/backlog/client';
import { getDb } from '@/db/client';
import { requirePm } from '@/lib/require-pm';
import type { StatusMap } from '@/domain/status';
import {
  addProjectCore,
  saveBacklogConfigCore,
  syncMembersCore,
  updateMemberCore,
  updateProjectCore,
  updateScheduleCore,
  type BacklogFactory,
} from './core';

const factory: BacklogFactory = (apiKey, baseUrl) => new BacklogClient(baseUrl, apiKey);

async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  await requirePm();
  const result = await fn();
  revalidatePath('/settings');
  return result;
}

export async function saveBacklogConfig(form: { spaceUrl: string; apiKey?: string }) {
  return guarded(() => saveBacklogConfigCore(getDb(), factory, form));
}
export async function addProject(form: { backlogProjectKey: string; chatSpaceName: string }) {
  return guarded(() => addProjectCore(getDb(), factory, form));
}
export async function updateProject(
  id: number,
  patch: { enabled?: boolean; chatSpaceName?: string; statusMap?: StatusMap },
) {
  return guarded(() => updateProjectCore(getDb(), id, patch));
}
export async function syncMembers(projectId: number) {
  return guarded(() => syncMembersCore(getDb(), factory, projectId));
}
export async function updateMember(
  id: number,
  patch: { chatUserId?: string | null; role?: string },
  projectId?: number,
) {
  return guarded(() => updateMemberCore(getDb(), id, patch, projectId));
}
export async function updateSchedule(form: {
  workingDays: number[];
  holidays: string[];
  pmChatUserId?: string | null;
}) {
  return guarded(() => updateScheduleCore(getDb(), form));
}

// ---- FormData handlers used by the plain HTML forms on the settings page ----

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '');

async function toPage(fn: () => Promise<string | void>): Promise<never> {
  let msg = '';
  try {
    msg = (await fn()) || 'Đã lưu';
  } catch (err) {
    msg = err instanceof Error ? err.message : 'Lỗi không xác định';
  }
  redirect(`/settings?msg=${encodeURIComponent(msg)}`);
}

export async function saveBacklogConfigForm(fd: FormData) {
  await toPage(async () => (await saveBacklogConfig({ spaceUrl: str(fd, 'spaceUrl'), apiKey: str(fd, 'apiKey') })).message);
}
export async function addProjectForm(fd: FormData) {
  await toPage(() =>
    addProject({ backlogProjectKey: str(fd, 'backlogProjectKey'), chatSpaceName: str(fd, 'chatSpaceName') }),
  );
}
export async function updateProjectForm(fd: FormData) {
  const id = Number(str(fd, 'id'));
  const statusMap: StatusMap = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith('status_')) statusMap[k.slice(7)] = String(v) as StatusMap[string];
  }
  await toPage(() =>
    updateProject(id, {
      enabled: fd.get('enabled') === 'on',
      chatSpaceName: str(fd, 'chatSpaceName'),
      ...(Object.keys(statusMap).length > 0 ? { statusMap } : {}),
    }),
  );
}
export async function syncMembersForm(fd: FormData) {
  await toPage(async () => `Đã đồng bộ ${await syncMembers(Number(str(fd, 'projectId')))} thành viên`);
}
export async function updateMemberForm(fd: FormData) {
  await toPage(() =>
    updateMember(
      Number(str(fd, 'id')),
      { chatUserId: str(fd, 'chatUserId'), role: str(fd, 'role') },
      Number(str(fd, 'projectId')),
    ),
  );
}
export async function updateScheduleForm(fd: FormData) {
  await toPage(() =>
    updateSchedule({
      workingDays: fd.getAll('workingDays').map(Number),
      holidays: str(fd, 'holidays').split(/[\s,]+/).filter(Boolean),
      pmChatUserId: str(fd, 'pmChatUserId'),
    }),
  );
}
