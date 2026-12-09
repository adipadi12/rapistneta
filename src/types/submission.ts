import type { Politician, PoliticianStatus, Source } from './politician';

export type PoliticianSubmission = Omit<Politician, 'status' | 'caseDetails' | 'sources'> & {
  status: PoliticianStatus;
  sources: Source[];
};

export const submissionStatusLabels: Record<PoliticianStatus, string> = {
  clean: 'No reported cases',
  garbage: 'Other criminal cases',
  rapist: 'Sexual assault cases',
};

export interface PendingSubmission {
  id: number;
  createdAt: string;
  proposal: PoliticianSubmission;
  original: Politician | null;
  stale: boolean;
}

export interface SubmissionQueue {
  submissions: PendingSubmission[];
  nextAfter: number | null;
}
