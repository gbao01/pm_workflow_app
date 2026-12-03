import { BacklogClient } from '@/backlog/client';
import { getDb } from '@/db/client';
import * as repo from '@/db/repo';
import {
  addProjectForm,
  saveBacklogConfigForm,
  syncMembersForm,
  updateMemberForm,
  updateProjectForm,
  updateScheduleForm,
} from './actions';
import { RunButtons } from './run-buttons';

export const dynamic = 'force-dynamic';

const DAYS = [
  [1, 'T2'],
  [2, 'T3'],
  [3, 'T4'],
  [4, 'T5'],
  [5, 'T6'],
  [6, 'T7'],
  [7, 'CN'],
] as const;

async function statusRows(
  settings: { backlogSpaceUrl: string },
  apiKey: string | null,
  project: { backlogProjectKey: string; statusMap: Record<string, string> },
): Promise<{ id: string; name: string }[]> {
  try {
    if (!apiKey || !settings.backlogSpaceUrl) throw new Error('no config');
    const list = await new BacklogClient(settings.backlogSpaceUrl, apiKey).listStatuses(project.backlogProjectKey);
    return list.map((s) => ({ id: String(s.id), name: s.name }));
  } catch {
    return Object.keys(project.statusMap).map((id) => ({ id, name: `Trạng thái ${id}` }));
  }
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const db = getDb();
  const settings = await repo.getSettings(db);
  const apiKey = await repo.getBacklogApiKey(db);
  const projects = await repo.listAllProjects(db);
  const memberLists = await Promise.all(projects.map((p) => repo.listProjectMembers(db, p.id)));
  const statuses = await Promise.all(projects.map((p) => statusRows(settings, apiKey, p)));

  return (
    <>
      <h1>Cài đặt</h1>
      {msg && <p role="status" className="msg">{msg}</p>}

      <section>
        <h2>Backlog</h2>
        <form action={saveBacklogConfigForm}>
          <label>
            URL space Backlog <input name="spaceUrl" defaultValue={settings.backlogSpaceUrl} placeholder="https://xxx.backlog.com" required />
          </label>
          <label>
            API key <input name="apiKey" type="password" autoComplete="off" placeholder={apiKey ? '(đã lưu, để trống để giữ nguyên)' : ''} />
          </label>
          <button type="submit">Kiểm tra</button>
        </form>
      </section>

      <section>
        <h2>Dự án</h2>
        {projects.map((p, i) => (
          <form key={p.id} action={updateProjectForm} className="card">
            <input type="hidden" name="id" value={p.id} />
            <strong>{p.backlogProjectKey}</strong> — {p.name}
            <label>
              Chat space <input name="chatSpaceName" defaultValue={p.chatSpaceName} required />
            </label>
            <label>
              <input type="checkbox" name="enabled" defaultChecked={p.enabled} /> Bật
            </label>
            <table>
              <thead>
                <tr><th>Trạng thái Backlog</th><th>Nhóm</th></tr>
              </thead>
              <tbody>
                {statuses[i].map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td>
                      <select name={`status_${s.id}`} defaultValue={p.statusMap[s.id] ?? 'open'}>
                        <option value="open">open</option>
                        <option value="done">done</option>
                        <option value="closed">closed</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button type="submit">Lưu dự án</button>
          </form>
        ))}
        <form action={addProjectForm} className="card">
          <h3>Thêm dự án</h3>
          <label>
            Mã dự án Backlog <input name="backlogProjectKey" required />
          </label>
          <label>
            Chat space <input name="chatSpaceName" placeholder="spaces/AAAA" required />
          </label>
          <button type="submit">Thêm</button>
        </form>
      </section>

      <section>
        <h2>Thành viên</h2>
        {projects.map((p, i) => (
          <div key={p.id} className="card">
            <h3>{p.backlogProjectKey}</h3>
            <form action={syncMembersForm}>
              <input type="hidden" name="projectId" value={p.id} />
              <button type="submit">Đồng bộ từ Backlog</button>
            </form>
            {memberLists[i].map((m) => (
              <form key={m.id} action={updateMemberForm} className="row">
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="projectId" value={p.id} />
                <span>{m.displayName}</span>
                <label>
                  Chat user id <input name="chatUserId" defaultValue={m.chatUserId ?? ''} placeholder="users/123456" />
                </label>
                <label>
                  Vai trò <input name="role" defaultValue={m.role} required />
                </label>
                <button type="submit">Lưu</button>
              </form>
            ))}
          </div>
        ))}
      </section>

      <section>
        <h2>Lịch</h2>
        <form action={updateScheduleForm}>
          <fieldset>
            <legend>Ngày làm việc</legend>
            {DAYS.map(([n, label]) => (
              <label key={n}>
                <input type="checkbox" name="workingDays" value={n} defaultChecked={settings.workingDays.includes(n)} /> {label}
              </label>
            ))}
          </fieldset>
          <label>
            Ngày nghỉ (YYYY-MM-DD, cách nhau bằng dấu phẩy hoặc xuống dòng)
            <textarea name="holidays" defaultValue={settings.holidays.join('\n')} rows={4} />
          </label>
          <label>
            PM chat user id <input name="pmChatUserId" defaultValue={settings.pmChatUserId ?? ''} placeholder="users/123456" />
          </label>
          <button type="submit">Lưu lịch</button>
        </form>
      </section>

      <section>
        <h2>Chạy ngay</h2>
        <RunButtons />
      </section>
    </>
  );
}
