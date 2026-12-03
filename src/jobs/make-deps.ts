import { getDb } from '@/db/client';
import { BacklogClient } from '@/backlog/client';
import { createChatSender } from '@/chat/client';
import { env } from '@/lib/env';
import type { Deps } from '@/jobs/deps';

export function makeDeps(): Deps {
  return {
    db: getDb(),
    backlog: (apiKey, baseUrl) => new BacklogClient(baseUrl, apiKey),
    chat: createChatSender(env.GOOGLE_SERVICE_ACCOUNT_JSON),
    now: () => new Date(),
  };
}
