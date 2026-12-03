import type { BacklogIssue, BacklogStatus, BacklogUser } from './types';

export type { BacklogIssue, BacklogStatus, BacklogUser } from './types';

const PAGE_SIZE = 100;

export class BacklogError extends Error {
  status: number;
  constructor(status: number, path: string) {
    super(`Backlog API lỗi ${status} tại ${path}`);
    this.name = 'BacklogError';
    this.status = status;
  }
}

const day = (v: string | null | undefined): string | null => (v ? v.slice(0, 10) : null);

/* eslint-disable @typescript-eslint/no-explicit-any */
function toIssue(r: any): BacklogIssue {
  return {
    id: r.id,
    issueKey: r.issueKey,
    summary: r.summary,
    dueDate: day(r.dueDate),
    statusId: r.status.id,
    statusName: r.status.name,
    assigneeId: r.assignee?.id ?? null,
    assigneeName: r.assignee?.name ?? null,
    updated: r.updated,
    milestones: (r.milestone ?? []).map((m: any) => ({
      id: m.id,
      name: m.name,
      releaseDueDate: day(m.releaseDueDate),
    })),
  };
}

export class BacklogClient {
  private baseUrl: string;

  constructor(
    baseUrl: string,
    private apiKey: string,
    private fetchFn: typeof fetch = fetch,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private async get(path: string, params: URLSearchParams = new URLSearchParams()): Promise<any> {
    const qs = new URLSearchParams({ apiKey: this.apiKey });
    params.forEach((v, k) => qs.append(k, v));
    // Never let the apiKey (in the query string) reach an error message.
    let res: Response;
    try {
      res = await this.fetchFn(`${this.baseUrl}${path}?${qs.toString()}`);
    } catch {
      throw new Error(`Không gọi được Backlog tại ${path}`);
    }
    if (!res.ok) throw new BacklogError(res.status, path);
    try {
      return await res.json();
    } catch {
      throw new Error(`Backlog trả về dữ liệu không hợp lệ tại ${path}`);
    }
  }

  async getProject(key: string): Promise<{ id: number; name: string }> {
    const p = await this.get(`/api/v2/projects/${encodeURIComponent(key)}`);
    return { id: p.id, name: p.name };
  }

  async listStatuses(key: string): Promise<BacklogStatus[]> {
    const rows = await this.get(`/api/v2/projects/${encodeURIComponent(key)}/statuses`);
    return rows.map((s: any) => ({ id: s.id, name: s.name }));
  }

  async listProjectUsers(key: string): Promise<BacklogUser[]> {
    const rows = await this.get(`/api/v2/projects/${encodeURIComponent(key)}/users`);
    return rows.map((u: any) => ({ id: u.id, name: u.name, mailAddress: u.mailAddress ?? null }));
  }

  async listIssues(q: {
    projectId: number;
    statusIds?: number[];
    updatedSince?: string;
  }): Promise<BacklogIssue[]> {
    const all: BacklogIssue[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const params = new URLSearchParams();
      params.append('projectId[]', String(q.projectId));
      for (const id of q.statusIds ?? []) params.append('statusId[]', String(id));
      if (q.updatedSince) params.append('updatedSince', q.updatedSince);
      params.append('count', String(PAGE_SIZE));
      params.append('offset', String(offset));
      const rows: any[] = await this.get('/api/v2/issues', params);
      all.push(...rows.map(toIssue));
      if (rows.length < PAGE_SIZE) break;
    }
    return all;
  }
}
