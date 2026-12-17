import { describe, expect, it } from 'vitest';
import {
  adaptiveFeedbackFormSchema,
  isContactPreferenceQuestion,
  isNoContactOption,
  isOtherOptionLabel,
} from '@feedbacktrace/contracts';
import { validateAdaptiveFormQuality } from './form-quality.js';

const initialForm = {
  language: 'id' as const,
  formId: 'FORM-1',
  stage: 'initial' as const,
  title: 'Initial survey',
  description: '',
  targetGroups: [],
  relatedFindingIds: [],
  questions: [
    { questionId: 'service_use_check', prompt: 'Apakah Anda pernah menggunakan layanan ini?', questionType: 'single_choice' as const, required: true, options: ['Ya', 'Tidak'], relatedFindingIds: [], indicatorIds: ['service_speed'] },
    { questionId: 'rating', prompt: 'How would you rate the service?', questionType: 'rating' as const, required: true, options: [], relatedFindingIds: [], indicatorIds: ['service_speed'] },
    { questionId: 'comment', prompt: 'Please describe your experience.', questionType: 'long_text' as const, required: true, options: [], relatedFindingIds: [], indicatorIds: ['service_speed'] },
  ],
};

describe('adaptive form respondent helpers', () => {
  it('defaults legacy forms to Indonesian and recognizes conditional choices', () => {
    expect(adaptiveFeedbackFormSchema.parse(initialForm).language).toBe('id');
    expect(isOtherOptionLabel('Lainnya')).toBe(true);
    expect(isOtherOptionLabel('Other (please specify)')).toBe(true);
    expect(isContactPreferenceQuestion(
      'Jika Anda bersedia menerima informasi lanjutan, metode apa yang nyaman?',
      ['Email', 'WhatsApp', 'Tidak perlu dihubungi'],
      'contact_method',
    )).toBe(true);
    expect(isNoContactOption('Tidak perlu dihubungi')).toBe(true);
  });
});

describe('validateAdaptiveFormQuality', () => {
  it('accepts a mapped initial form with an open-text question', () => {
    expect(validateAdaptiveFormQuality(initialForm, ['service_speed'])).toEqual([]);
  });

  it('rejects missing or unsupported indicator mappings', () => {
    const form = { ...initialForm, questions: initialForm.questions.map((question) => ({ ...question, indicatorIds: ['unknown'] })) };
    expect(validateAdaptiveFormQuality(form, ['service_speed']).join(' ')).toContain('unapproved indicator');
  });

  it('rejects duplicate questions and missing open text', () => {
    const form = { ...initialForm, questions: [initialForm.questions[0], { ...initialForm.questions[0], questionId: 'rating-copy' }] };
    const issues = validateAdaptiveFormQuality(form);
    expect(issues.join(' ')).toContain('Duplicate question wording');
    expect(issues.join(' ')).toContain('open-text question');
  });

  it('rejects follow-up questions without approved finding links or target groups', () => {
    const form = { ...initialForm, stage: 'follow_up' as const, targetGroups: [], questions: initialForm.questions.map((question) => ({ ...question, indicatorIds: [], relatedFindingIds: [] })) };
    const issues = validateAdaptiveFormQuality(form);
    expect(issues.join(' ')).toContain('approved finding');
    expect(issues.join(' ')).toContain('respondent group');
  });
});
