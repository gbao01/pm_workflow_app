import { describe, expect, it } from 'vitest';
import { filterReport } from '@/domain/report-view';
import type { DailyReportData, ProjectDaily } from '@/domain/report';

const proj = (key: string): ProjectDaily => ({
  projectKey: key,
  projectName: `Dự án ${key}`,
  ok: true,
  doneToday: [],
  overdue: [],
  silent: [],
  milestoneRisks: [],
});
const data: DailyReportData = { date: '2026-12-03', projects: [proj('PRJ'), proj('ABC')], aiSummary: 'tóm tắt' };

describe('filterReport', () => {
  it('keeps only the chosen project and the summary', () => {
    const r = filterReport(data, 'PRJ');
    expect(r.projects.map((p) => p.projectKey)).toEqual(['PRJ']);
    expect(r.aiSummary).toBe('tóm tắt');
    expect(r.date).toBe('2026-12-03');
  });
  it('returns everything without a key', () => {
    expect(filterReport(data).projects).toHaveLength(2);
  });
  it('returns no projects for an unknown key', () => {
    expect(filterReport(data, 'NOPE').projects).toEqual([]);
  });
});
