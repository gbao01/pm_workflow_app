'use client';

import { useState } from 'react';

export function RunButtons() {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(slot: 'morning' | 'report') {
    setBusy(true);
    setMsg('');
    try {
      const res = await fetch('/api/admin/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slot }),
      });
      setMsg(
        res.ok
          ? 'Đã gửi yêu cầu chạy — xem kết quả ở Lịch sử chạy (tải lại trang sau ít giây). Nếu mốc này đã chạy thành công hôm nay thì sẽ được bỏ qua.'
          : `Lỗi: ${res.status}`,
      );
    } catch (err) {
      setMsg(`Lỗi: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" disabled={busy} onClick={() => run('morning')}>
        Chạy nhắc việc sáng
      </button>{' '}
      <button type="button" disabled={busy} onClick={() => run('report')}>
        Chạy báo cáo chiều
      </button>
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
