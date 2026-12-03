import type { Db } from '@/db/client';
import type { BacklogClient } from '@/backlog/client';
import type { ChatSender } from '@/chat/client';

export interface Deps {
  db: Db;
  backlog: (
    apiKey: string,
    baseUrl: string,
  ) => Pick<BacklogClient, 'listIssues' | 'listStatuses' | 'getProject' | 'listProjectUsers'>;
  chat: ChatSender;
  now: () => Date;
}
