// src/types/jobcard.ts

export type JobCardStage =
  | "image_uploaded"
  | "ocr_extracted"
  | "user_corrected"
  | "expert_solved"
  | "multi_model_audited";

export const STAGE_ORDER: JobCardStage[] = [
  "image_uploaded",
  "ocr_extracted",
  "user_corrected",
  "expert_solved",
  "multi_model_audited",
];

export const STAGE_LABELS: Record<JobCardStage, string> = {
  image_uploaded: "stage_image_uploaded",
  ocr_extracted: "stage_ocr_extracted",
  user_corrected: "stage_user_corrected",
  expert_solved: "stage_expert_solved",
  multi_model_audited: "stage_multi_model_audited",
};

export type Subject = "math" | "physics" | "chemistry";

export const SUBJECTS: { id: Subject; label: string; icon: string }[] = [
  { id: "math",      label: "subject_math", icon: "∑" },
  { id: "physics",   label: "subject_physics", icon: "⚡" },
  { id: "chemistry", label: "subject_chemistry", icon: "⚗️" },
];

export const SOLVE_MODELS = [
  { id: "google/gemini-3.1-pro-preview", label: "Gemini 3.1 Pro" },
  { id: "anthropic/claude-sonnet-4.6", label: "Claude Sonnet 4.6" },
  { id: "qwen/qwen3.5-plus", label: "Qwen 3.5+" },
  { id: "deepseek/deepseek-reasoner", label: "DeepSeek Reasoner" },
  { id: "openai/gpt-4.1", label: "GPT-4.1" },
] as const;

export type SolveModelId = (typeof SOLVE_MODELS)[number]["id"];

export interface SolveResult {
  id: string;
  cardId: string;
  model: SolveModelId;
  content: string;
  createdAt: number;
}

export interface AuditResult {
  id: string;
  cardId: string;
  model: string;
  content: string;
  createdAt: number;
}

export interface FollowUpMessage {
  id: string;
  cardId: string;
  role: "user" | "assistant";
  content: string;
  model: string;
  createdAt: number;
}

export interface JobCard {
  id: string;
  stage: JobCardStage;
  subject: Subject;
  createdAt: number;
  updatedAt: number;
  /** All image paths (up to 5). imagePaths[0] is the primary. */
  imagePaths: string[];
  /** Base64 thumbnails for each image. */
  imageThumbnails: string[];
  ocrRaw: string;
  ocrCorrected: string;
  /** Concatenation of all solveResults for follow-up context. */
  expertSolution: string;
  solveResults: SolveResult[];
  auditResults: AuditResult[];
  followUpMessages: FollowUpMessage[];
}
