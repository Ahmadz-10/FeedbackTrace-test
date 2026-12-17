import { describe, expect, it } from 'vitest';
import { adaptiveFeedbackFormSchema } from '@feedbacktrace/contracts';
import { normalizeAdaptiveFormOutput } from './form-generation-normalizer.js';

const common = {
  stage: 'initial' as const,
  serviceDomain: 'Layanan Unit / Administrasi Akademik',
  objective: 'Mengidentifikasi pengalaman mahasiswa.',
  approvedIndicatorIds: ['procedure_clarity', 'service_speed'],
};

describe('normalizeAdaptiveFormOutput', () => {
  it('keeps a canonical form response compatible with the shared contract', () => {
    const result = normalizeAdaptiveFormOutput({
      form: {
        title: 'Survei Layanan Akademik',
        questions: [{
          questionId: 'q1',
          prompt: 'Bagaimana kejelasan prosedur layanan?',
          questionType: 'long_text',
          required: true,
          indicatorIds: ['procedure_clarity'],
        }],
      },
    }, common);

    expect(result.title).toBe('Survei Layanan Akademik');
    expect(result.formId).toBe('FORM-1');
    expect((result.questions as Array<Record<string, unknown>>)[0]).toMatchObject({
      questionId: 'q1',
      prompt: 'Bagaimana kejelasan prosedur layanan?',
      questionType: 'long_text',
      indicatorIds: ['procedure_clarity'],
      relatedFindingIds: [],
      options: [],
    });
  });

  it('maps common alternate model keys and nested questionnaire wrappers', () => {
    const result = normalizeAdaptiveFormOutput({
      data: {
        questionnaire: {
          form_title: 'Pengalaman Mahasiswa',
          items: [
            { id: 'Q-1', question_text: 'Seberapa cepat layanan diberikan?', type: 'Likert scale', required: true },
            { id: 'Q-2', text: 'Apa yang perlu diperbaiki?', type: 'open-ended', is_required: true },
            { id: 'Q-3', question: 'Pilih layanan yang digunakan.', type: 'radio', choices: [{ label: 'Loket' }, { value: 'Daring' }] },
          ],
        },
      },
    }, common);

    expect(result.title).toBe('Pengalaman Mahasiswa');
    const questions = result.questions as Array<Record<string, unknown>>;
    expect(questions[0].questionType).toBe('rating');
    expect(questions[1].questionType).toBe('long_text');
    expect(questions[2]).toMatchObject({
      questionId: 'Q-3',
      questionType: 'single_choice',
      options: ['Loket', 'Daring'],
    });
  });

  it('creates stable IDs, default required flags and approved indicator mappings when omitted', () => {
    const result = normalizeAdaptiveFormOutput({
      title: 'Layanan Akademik',
      questions: [
        { prompt: 'How was the waiting time?', type: 'text' },
        { prompt: 'How clear was the procedure?', type: 'paragraph' },
      ],
    }, common);

    const questions = result.questions as Array<Record<string, unknown>>;
    expect(questions[0]).toMatchObject({
      questionId: 'question_01',
      required: true,
      indicatorIds: ['service_speed'],
    });
    expect(questions[1].indicatorIds).toEqual(['procedure_clarity']);
    expect(() => adaptiveFeedbackFormSchema.parse(result)).not.toThrow();
  });

  it('uses only approved finding IDs for generated follow-up questions', () => {
    const result = normalizeAdaptiveFormOutput({
      title: 'Pendalaman antrean',
      questions: [{ question: 'Berapa lama menunggu?', type: 'short answer', finding_ids: ['F-1', 'UNAPPROVED'] }],
    }, {
      stage: 'follow_up',
      serviceDomain: 'Layanan Unit',
      approvedFindingIds: ['F-1'],
      targetGroups: ['affected_students'],
    });

    expect(result.relatedFindingIds).toEqual(['F-1']);
    expect((result.questions as Array<Record<string, unknown>>)[0].relatedFindingIds).toEqual(['F-1']);
    expect(result.targetGroups).toEqual(['affected_students']);
  });

  it('rejects a response that has no usable question text with an actionable error', () => {
    expect(() => normalizeAdaptiveFormOutput({
      title: 'Missing question text',
      questions: [{ questionType: 'rating' }],
    }, common)).toThrow('Question 1 has no question text');
  });

  it('accepts an AI response with a top-level forms array by taking the first item', () => {
    const result = normalizeAdaptiveFormOutput({
      forms: [{ formTitle: 'Single generated form', questions: [{ question: 'Ceritakan pengalaman Anda.' }] }],
    }, common);
    expect(result.title).toBe('Single generated form');
    expect((result.questions as unknown[]).length).toBe(1);
  });
});
