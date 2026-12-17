import { z } from 'zod';

export const respondentGroupCodeSchema = z.enum([
  'affected_students',
  'unaffected_users',
  'potentially_affected_students',
  'previously_resolved_cases',
]);

export const feedbackStageSchema = z.enum(['initial', 'follow_up']);
export const surveyLanguageSchema = z.enum(['id', 'en']);

/** True when a choice represents a free-text "Other" option. */
export function isOtherOptionLabel(value: string): boolean {
  return /\\b(other|lainnya)\\b/i.test(value.trim());
}

/** Identify questions asking how an opted-in respondent should be contacted. */
export function isContactPreferenceQuestion(prompt: string, options: string[], questionId?: string): boolean {
  if (questionId === 'contact_method') return true;
  const asksAboutContact = /(metode|cara|media|menghubungi|dihubungi|menerima informasi|informasi lanjutan|contact method|how.*contact|reach you|follow.?up information)/i.test(prompt);
  const hasContactChannel = options.some((option) => /(email|e-mail|whats.?app|telepon|telepon|phone|sms)/i.test(option));
  return asksAboutContact && hasContactChannel;
}

export function isNoContactOption(value: string): boolean {
  return /(tidak perlu|tidak bersedia|tidak|no|none|prefer not|tidak ingin)/i.test(value.trim());
}

/** Only staff-approved findings are eligible for form-generation handoff. */
export const approvedFeedbackFindingSchema = z.object({
  findingId: z.string().min(1),
  reviewStatus: z.literal('approved'),
  aspectCode: z.string().min(1).max(80),
  issueTitle: z.string().min(1).max(255),
  issueSummary: z.string().min(1),
  uniqueFeedbackCount: z.number().int().nonnegative(),
  sentimentDistribution: z.record(z.string(), z.number().int().nonnegative()),
});

export const followUpTargetCriteriaSchema = z.object({
  findingIds: z.array(z.string().min(1)).min(1),
  aspectCodes: z.array(z.string().min(1)).min(1),
  targetGroups: z.array(respondentGroupCodeSchema).min(1).max(4),
  rationale: z.string().min(1).max(2000),
  eligibilityDescription: z.string().min(1).max(2000),
});

export const adaptiveFormQuestionSchema = z.object({
  questionId: z.string().min(1).max(80),
  prompt: z.string().min(1).max(2000),
  questionType: z.enum(['single_choice', 'multiple_choice', 'rating', 'short_text', 'long_text']),
  required: z.boolean().default(true),
  options: z.array(z.string().min(1).max(255)).max(20).default([]),
  relatedFindingIds: z.array(z.string().min(1)).default([]),
  /** Stable service-indicator IDs; required for every Form 1 question. */
  indicatorIds: z.array(z.string().min(1).max(120)).default([]),
  /** Explains the diagnostic intent of a follow-up question. */
  diagnosticPurpose: z.string().max(1000).optional(),
});

export const adaptiveFeedbackFormSchema = z.object({
  language: surveyLanguageSchema.default('id'),
  formId: z.string().min(1).max(100),
  stage: feedbackStageSchema,
  title: z.string().min(1).max(255),
  description: z.string().max(2000).default(''),
  targetGroups: z.array(respondentGroupCodeSchema).max(4).default([]),
  relatedFindingIds: z.array(z.string().min(1)).default([]),
  questions: z.array(adaptiveFormQuestionSchema).min(1).max(30),
});

export const formGenerationRequestSchema = z.object({
  language: surveyLanguageSchema.default('id'),
  stage: feedbackStageSchema,
  serviceDomain: z.string().min(1).max(120),
  objective: z.string().min(1).max(2000),
  indicators: z.array(z.string().min(1).max(120)).max(30).default([]),
  approvedFindings: z.array(approvedFeedbackFindingSchema).max(100).default([]),
  followUpCriteria: followUpTargetCriteriaSchema.optional(),
  maximumQuestions: z.number().int().min(1).max(30).default(12),
});

export type RespondentGroupCode = z.infer<typeof respondentGroupCodeSchema>;
export type ApprovedFeedbackFinding = z.infer<typeof approvedFeedbackFindingSchema>;
export type FollowUpTargetCriteria = z.infer<typeof followUpTargetCriteriaSchema>;
export type AdaptiveFormQuestion = z.infer<typeof adaptiveFormQuestionSchema>;
export type AdaptiveFeedbackForm = z.infer<typeof adaptiveFeedbackFormSchema>;
export type FormGenerationRequest = z.infer<typeof formGenerationRequestSchema>;
