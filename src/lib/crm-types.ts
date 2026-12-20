import type { FormAnswers } from './lead-form';

export interface PipelineStage {
  id: string;
  slug: string;
  name: string;
  position: number;
  color: string;
}

export interface LeadSource {
  campaignName?: string;
  adSetName?: string;
  adName?: string;
  adId?: string;
  sourceUrl?: string;
}

export interface Lead {
  id: string;
  account_id: string;
  conversation_id: string;
  platform: string;
  name: string | null;
  phone: string | null;
  username: string | null;
  stage_id: string;
  owner_id: string | null;
  source: LeadSource;
  form_answers: FormAnswers;
  last_message: string | null;
  last_message_at: string | null;
  stage_changed_at: string;
  created_at: string;
  updated_at: string;
}

export interface LeadNote {
  id: string;
  lead_id: string;
  author_id: string | null;
  body: string;
  created_at: string;
}

export interface LeadEvent {
  id: string;
  lead_id: string;
  user_id: string | null;
  kind: string;
  from_stage_id: string | null;
  to_stage_id: string | null;
  created_at: string;
}

export interface TeamMember {
  user_id: string;
  email: string;
  role: 'admin' | 'member';
  approved: boolean;
  created_at: string;
}
