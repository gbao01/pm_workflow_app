import Link from 'next/link';
import { getDb } from '@/db/client';
import * as repo from '@/db/repo';

export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const dates = await repo.listReportDates(getDb());
  return (
    <>
      <h1>Báo cáo</h1>
      {dates.length === 0 ? (
        <p>Chưa có báo cáo nào.</p>
      ) : (
        <ul>
          {dates.map((d) => (
            <li key={d}>
              <Link href={`/reports/${d}`}>{d}</Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
