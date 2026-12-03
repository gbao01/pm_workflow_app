import type { DailyReportData } from '@/domain/report';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';

export const settings = pgTable('settings', {
  id: integer('id').primaryKey().default(1),
  backlogSpaceUrl: text('backlog_space_url').notNull().default(''),
  backlogApiKeyEnc: text('backlog_api_key_enc'),
  workingDays: integer('working_days').array().notNull().default([1, 2, 3, 4, 5]),
  holidays: text('holidays').array().notNull().default([]),
  pmChatUserId: text('pm_chat_user_id'),
});

export const projects = pgTable('projects', {
  id: serial('id').primaryKey(),
  backlogProjectKey: text('backlog_project_key').notNull().unique(),
  backlogProjectId: integer('backlog_project_id').notNull(),
  name: text('name').notNull(),
  chatSpaceName: text('chat_space_name').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  statusMap: jsonb('status_map')
    .$type<Record<string, 'open' | 'done' | 'closed'>>()
    .notNull()
    .default({}),
});

export const members = pgTable('members', {
  id: serial('id').primaryKey(),
  backlogUserId: integer('backlog_user_id').notNull().unique(),
  displayName: text('display_name').notNull(),
  chatUserId: text('chat_user_id'),
  active: boolean('active').notNull().default(true),
});

export const projectMembers = pgTable(
  'project_members',
  {
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    memberId: integer('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('dev'),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.memberId] })],
);

export const cronRuns = pgTable(
  'cron_runs',
  {
    id: serial('id').primaryKey(),
    scope: text('scope').notNull(),
    slot: text('slot').notNull(),
    date: text('date').notNull(),
    status: text('status').$type<'running' | 'success' | 'failed'>().notNull(),
    error: text('error'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.scope, t.slot, t.date)],
);

export const reminders = pgTable('reminders', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  issueKey: text('issue_key').notNull(),
  date: text('date').notNull(),
  attempt: integer('attempt').notNull(),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  assigneeId: integer('assignee_id'),
});

export const reports = pgTable('reports', {
  date: text('date').primaryKey(),
  digestText: text('digest_text').notNull(),
  data: jsonb('data').$type<DailyReportData>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Project = typeof projects.$inferSelect;
export type Member = typeof members.$inferSelect;
export type Settings = typeof settings.$inferSelect;
