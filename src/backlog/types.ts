export interface BacklogMilestone {
  id: number;
  name: string;
  releaseDueDate: string | null;
}

export interface BacklogIssue {
  id: number;
  issueKey: string;
  summary: string;
  dueDate: string | null; // YYYY-MM-DD
  statusId: number;
  statusName: string;
  assigneeId: number | null;
  assigneeName: string | null;
  updated: string; // ISO
  milestones: BacklogMilestone[];
}

export interface BacklogStatus {
  id: number;
  name: string;
}

export interface BacklogUser {
  id: number;
  name: string;
  mailAddress: string | null;
}
