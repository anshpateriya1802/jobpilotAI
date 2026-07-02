export interface CustomJobSite {
  name: string;
  url: string;
}

export interface User {
  id: string;
  email: string;
  full_name: string | null;
  role: "admin" | "user";
  is_active: boolean;
  is_verified: boolean;
  created_at: string;
  phone: string | null;
  headline: string | null;
  location: string | null;
  linkedin_url: string | null;
  resume_url: string | null;
  years_of_experience: number | null;
  has_resume: boolean;
  custom_job_sites: CustomJobSite[];
  gmail_connected: boolean;
  gmail_last_sync: string | null;
  linkedin_oauth_connected: boolean;
  linkedin_session_connected: boolean;
  linkedin_li_name: string | null;
  linkedin_li_headline: string | null;
  target_roles: string[];
  salary_expectation_min: number | null;
  salary_expectation_max: number | null;
  preferred_work_mode: string | null;
  preferred_locations: string[];
  linkedin_note_template: string | null;
}

export interface LinkedInPerson {
  name: string;
  title: string;
  company: string;
  profile_url: string;
}

export interface Job {
  id: string;
  title: string;
  company: string;
  location: string | null;
  description: string | null;
  requirements: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string;
  source: string;
  source_url: string | null;
  is_remote: boolean;
  skills_required: string[] | null;
  raw_data: { contact_emails?: string[]; contact_phones?: string[]; [k: string]: any } | null;
  status: "active" | "closed" | "expired";
  created_at: string;
  updated_at: string;
}

export interface EmailThread {
  id: string;
  subject: string;
  from_: string;
  date: string;
  snippet: string;
  gmail_url: string;
}

export interface Application {
  id: string;
  user_id: string;
  job_id: string;
  status: ApplicationStatus;
  cover_letter: string | null;
  resume_url: string | null;
  notes: string | null;
  match_score: number | null;
  celery_task_id: string | null;
  email_threads: EmailThread[];
  created_at: string;
  updated_at: string;
  job: Job | null;
}

export type ApplicationStatus =
  | "saved"
  | "applying"
  | "applied"
  | "screening"
  | "interview"
  | "offer"
  | "rejected"
  | "withdrawn";

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  skip: number;
  limit: number;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export type ConnectionStatus = "not_sent" | "pending" | "connected" | "declined";

export interface HRContact {
  id: string;
  user_id: string;
  name: string;
  title: string | null;
  company: string;
  company_linkedin_url: string | null;
  profile_url: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  about: string | null;
  connection_status: ConnectionStatus;
  invite_message: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface HRContactListResponse {
  items: HRContact[];
  total: number;
}
