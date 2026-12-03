import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import * as repo from '@/db/repo';
import { filterReport } from '@/domain/report-view';

export const dynamic = 'force-dynamic';

function IssueKey({ issueKey, spaceUrl }: { issueKey: string; spaceUrl: string }) {
  if (!spaceUrl) return <>{issueKey}</>;
  return (
    <a href={`${spaceUrl.replace(/\/+$/, '')}/view/${issueKey}`} target="_blank" rel="noopener noreferrer">
      {issueKey}
    </a>
  );
}

export default async function ReportDatePage({
  params,
  searchParams,
}: {
  params: Promise<{ date: string }>;
  searchParams: Promise<{ project?: string }>;
}) {
  const { date } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();
  const { project } = await searchParams;

  const db = getDb();
  const row = await repo.getReport(db, date);
  if (!row) {
    return (
      <>
        <h1>Báo cáo {date}</h1>
        <p>Chưa có báo cáo cho ngày này</p>
        <Link href="/reports">← Danh sách báo cáo</Link>
      </>
    );
  }
  const { backlogSpaceUrl } = await repo.getSettings(db);
  const full = row.data;
  const data = filterReport(full, project);
  const k = (key: string) => <IssueKey issueKey={key} spaceUrl={backlogSpaceUrl} />;

  return (
    <>
      <h1>Báo cáo {date}</h1>
      <p>
        <Link href="/reports">← Danh sách báo cáo</Link>
      </p>

      <nav aria-label="Lọc dự án">
        Dự án: <Link href={`/reports/${date}`}>Tất cả</Link>
        {full.projects.map((p) => (
          <span key={p.projectKey}>
            {' | '}
            <Link href={`/reports/${date}?project=${encodeURIComponent(p.projectKey)}`}>{p.projectKey}</Link>
          </span>
        ))}
      </nav>

      <section>
        <h2>Tóm tắt AI</h2>
        {full.aiSummary ? (
          <div style={{ whiteSpace: 'pre-wrap' }}>{full.aiSummary}</div>
        ) : (
          <p>Không có tóm tắt AI.</p>
        )}
      </section>

      {data.projects.map((p) => (
        <section key={p.projectKey}>
          <h2>
            {p.projectName} ({p.projectKey})
          </h2>
          {!p.ok ? (
            <p>❗ Lỗi: {p.error}</p>
          ) : (
            <>
              <h3>Xong hôm nay</h3>
              {p.doneToday.length === 0 ? (
                <p>Không có.</p>
              ) : (
                <table>
                  <thead>
                    <tr><th>Issue</th><th>Tiêu đề</th><th>Người làm</th></tr>
                  </thead>
                  <tbody>
                    {p.doneToday.map((i) => (
                      <tr key={i.issueKey}>
                        <td>{k(i.issueKey)}</td><td>{i.summary}</td><td>{i.assigneeName ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <h3>Đang trễ</h3>
              {p.overdue.length === 0 ? (
                <p>Không có.</p>
              ) : (
                <table>
                  <thead>
                    <tr><th>Issue</th><th>Tiêu đề</th><th>Người làm</th><th>Trễ (ngày)</th></tr>
                  </thead>
                  <tbody>
                    {p.overdue.map((i) => (
                      <tr key={i.issueKey}>
                        <td>{k(i.issueKey)}</td><td>{i.summary}</td><td>{i.assigneeName ?? '—'}</td><td>{i.daysLate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <h3>Chưa phản hồi</h3>
              {p.silent.length === 0 ? (
                <p>Không có.</p>
              ) : (
                <table>
                  <thead>
                    <tr><th>Issue</th><th>Tiêu đề</th><th>Người làm</th><th>Lần nhắc</th></tr>
                  </thead>
                  <tbody>
                    {p.silent.map((i) => (
                      <tr key={i.issueKey}>
                        <td>{k(i.issueKey)}</td><td>{i.summary}</td><td>{i.assigneeName ?? '—'}</td><td>{i.attempt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <h3>Rủi ro milestone</h3>
              {p.milestoneRisks.length === 0 ? (
                <p>Không có.</p>
              ) : (
                <table>
                  <thead>
                    <tr><th>Milestone</th><th>Hạn phát hành</th><th>Số task trễ</th></tr>
                  </thead>
                  <tbody>
                    {p.milestoneRisks.map((m) => (
                      <tr key={m.milestone}>
                        <td>{m.milestone}</td><td>{m.releaseDueDate}</td><td>{m.overdueCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </section>
      ))}
      {data.projects.length === 0 && <p>Không có dự án nào khớp bộ lọc.</p>}
    </>
  );
}
