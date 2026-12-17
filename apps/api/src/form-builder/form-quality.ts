import type { AdaptiveFeedbackForm } from '@feedbacktrace/contracts';

export function validateAdaptiveFormQuality(
  form: AdaptiveFeedbackForm,
  allowedIndicators: string[] = [],
  allowedFindingIds: string[] = [],
): string[] {
  const issues: string[] = [];
  const questionIds = new Set<string>();
  const prompts = new Set<string>();
  const allowedIndicatorSet = new Set(allowedIndicators);
  const allowedFindingSet = new Set(allowedFindingIds);

  if (!form.questions.some((question) => (question.questionType === 'short_text' || question.questionType === 'long_text') && question.required)) {
    issues.push('At least one required open-text question is needed so written feedback can be analysed.');
  }

  if (form.stage === 'initial') {
    const serviceUseCheck = form.questions.find((question) => question.questionId === 'service_use_check');
    if (
      !serviceUseCheck
      || serviceUseCheck.questionType !== 'single_choice'
      || !serviceUseCheck.required
      || !serviceUseCheck.options.includes('Ya')
      || !serviceUseCheck.options.includes('Tidak')
    ) {
      issues.push('Form 1 must retain the required service-use screening question with Ya/Tidak choices.');
    }
  }

  for (const question of form.questions) {
    const normalizedPrompt = question.prompt.trim().toLocaleLowerCase();
    if (questionIds.has(question.questionId)) issues.push('Duplicate question ID: ' + question.questionId);
    questionIds.add(question.questionId);
    if (prompts.has(normalizedPrompt)) issues.push('Duplicate question wording: ' + question.prompt);
    prompts.add(normalizedPrompt);

    if (question.questionType === 'single_choice' || question.questionType === 'multiple_choice') {
      if (question.options.length < 2) issues.push('Choice question "' + question.questionId + '" needs at least two options.');
    } else if (question.options.length) {
      issues.push('Non-choice question "' + question.questionId + '" must not contain options.');
    }

    if (form.stage === 'initial') {
      if (!question.indicatorIds.length) issues.push('Form 1 question "' + question.questionId + '" must map to at least one approved indicator.');
      for (const indicator of question.indicatorIds) {
        if (allowedIndicatorSet.size && !allowedIndicatorSet.has(indicator)) {
          issues.push('Question "' + question.questionId + '" references an unapproved indicator: ' + indicator);
        }
      }
      if (question.relatedFindingIds.length) issues.push('Form 1 questions must not reference follow-up findings.');
    } else {
      if (!question.relatedFindingIds.length) issues.push('Follow-up question "' + question.questionId + '" must reference an approved finding.');
      for (const findingId of question.relatedFindingIds) {
        if (allowedFindingSet.size && !allowedFindingSet.has(findingId)) {
          issues.push('Question "' + question.questionId + '" references a finding that is not approved for form generation: ' + findingId);
        }
      }
    }
  }

  if (form.stage === 'follow_up' && !form.targetGroups.length) {
    issues.push('A follow-up form must be assigned to at least one respondent group.');
  }
  return [...new Set(issues)];
}
