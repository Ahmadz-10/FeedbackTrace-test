type JsonObject = Record<string, unknown>;

export type AdaptiveFormNormalizationOptions = {
  stage: 'initial' | 'follow_up';
  serviceDomain: string;
  objective?: string;
  approvedIndicatorIds?: string[];
  approvedFindingIds?: string[];
  targetGroups?: string[];
};

function asObject(value: unknown): JsonObject | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonObject
    : null;
}

function firstDefined(source: JsonObject, keys: string[]): unknown {
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function hasQuestionArray(source: JsonObject): boolean {
  return [
    'questions', 'items', 'surveyQuestions', 'survey_questions',
    'questionList', 'question_list',
  ].some((key) => Array.isArray(source[key]));
}

function unwrapForm(value: unknown): JsonObject {
  const root = asObject(value);
  if (!root) throw new Error('The AI response must be a JSON object.');

  const queue: Array<{ value: unknown; depth: number }> = [{ value: root, depth: 0 }];
  const visited = new Set<object>();
  const wrapperKeys = [
    'form', 'generatedForm', 'generated_form', 'survey', 'questionnaire',
    'data', 'result', 'output', 'response',
  ];

  while (queue.length) {
    const current = queue.shift()!;
    const candidate = asObject(current.value);
    if (!candidate || visited.has(candidate) || current.depth > 4) continue;
    visited.add(candidate);

    if (hasQuestionArray(candidate)) return candidate;

    const forms = candidate.forms;
    if (Array.isArray(forms) && forms.length) {
      const firstForm = asObject(forms[0]);
      if (firstForm) queue.push({ value: firstForm, depth: current.depth + 1 });
    }

    for (const key of wrapperKeys) {
      const nested = candidate[key];
      if (nested !== undefined && nested !== null) {
        queue.push({ value: nested, depth: current.depth + 1 });
      }
    }
  }

  throw new Error('No question list was found. Expected "questions" (or "items") in the generated form.');
}

function stringValue(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  return undefined;
}

function stringArray(value: unknown): string[] {
  const values = Array.isArray(value)
    ? value
    : typeof value === 'string' ? value.split(',') : [];
  return values.flatMap((item) => {
    if (typeof item === 'string' && item.trim()) return [item.trim()];
    const object = asObject(item);
    if (!object) return [];
    const extracted = firstDefined(object, ['id', 'code', 'value', 'findingId', 'finding_id', 'indicatorId', 'indicator_id']);
    return typeof extracted === 'string' && extracted.trim() ? [extracted.trim()] : [];
  });
}

function optionArray(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [];
  return values.flatMap((item) => {
    if (typeof item === 'string' && item.trim()) return [item.trim()];
    const object = asObject(item);
    if (!object) return [];
    const label = firstDefined(object, ['label', 'text', 'value', 'name', 'option']);
    return typeof label === 'string' && label.trim() ? [label.trim()] : [];
  });
}

function normalizeQuestionType(value: unknown, options: string[], raw: JsonObject): string {
  const type = typeof value === 'string'
    ? value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
    : '';

  if (['rating', 'scale', 'likert', 'likert_scale', 'rating_scale', 'star_rating', 'numeric_rating'].includes(type)) return 'rating';
  if (['multiple_choice', 'multiple', 'multi_select', 'select_multiple', 'checkbox', 'checkboxes', 'multi_choice'].includes(type)) return 'multiple_choice';
  if (['single_choice', 'single', 'radio', 'dropdown', 'select', 'select_one', 'one_choice'].includes(type)) return 'single_choice';
  if (['short_text', 'short_answer', 'text', 'text_input', 'input', 'short_response'].includes(type)) return 'short_text';
  if (['long_text', 'long_answer', 'open_text', 'open_ended', 'essay', 'paragraph', 'textarea', 'free_text', 'written_response'].includes(type)) return 'long_text';

  if (type.includes('likert') || type.includes('rating') || type.includes('scale')) return 'rating';
  if (type.includes('multi') || type.includes('checkbox')) return 'multiple_choice';
  if (type.includes('radio') || type.includes('dropdown') || type.includes('select_one')) return 'single_choice';
  if (type.includes('short')) return 'short_text';
  if (type.includes('open') || type.includes('paragraph') || type.includes('essay') || type.includes('long')) return 'long_text';

  if (raw.allowMultiple === true || raw.allow_multiple === true) return 'multiple_choice';
  return options.length ? 'single_choice' : 'long_text';
}

function normalizeRequired(value: unknown): boolean {
  if (value === false || value === 0) return false;
  if (typeof value === 'string' && ['false', 'no', 'optional', 'tidak'].includes(value.toLowerCase().trim())) return false;
  return true;
}

function inferIndicators(prompt: string, allowed: string[], index: number): string[] {
  if (!allowed.length) return [];
  const normalizedPrompt = prompt.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  const aliases: Record<string, string[]> = {
    procedure_clarity: ['procedure', 'process', 'step', 'alur', 'prosedur', 'langkah', 'clarity', 'kejelasan'],
    information_consistency: ['information', 'informasi', 'consistent', 'consistency', 'konsistensi', 'announcement', 'pengumuman'],
    service_speed: ['wait', 'waiting', 'queue', 'queuing', 'slow', 'fast', 'speed', 'time', 'lama', 'antre', 'antrian', 'tunggu', 'cepat'],
    staff_responsiveness: ['staff', 'officer', 'response', 'responsive', 'petugas', 'tanggap', 'menanggapi', 'respon'],
    staff_professionalism: ['professional', 'polite', 'courteous', 'attitude', 'sopan', 'ramah', 'sikap', 'profesional'],
    service_accessibility: ['access', 'accessible', 'accessibility', 'akses', 'aksesibilitas', 'location', 'lokasi'],
    digital_service_usability: ['digital', 'online', 'website', 'portal', 'application', 'app', 'usability', 'daring', 'aplikasi', 'situs'],
    requirement_clarity: ['requirement', 'requirements', 'document', 'documentary', 'persyaratan', 'syarat', 'dokumen'],
    service_availability: ['available', 'availability', 'schedule', 'operating', 'hours', 'ketersediaan', 'jadwal', 'jam layanan'],
  };
  const matched = allowed.filter((indicator) => {
    const tokens = [...indicator.split(/[_-]+/), ...(aliases[indicator] ?? [])]
      .filter((token) => token.length >= 4);
    return tokens.some((token) => normalizedPrompt.includes(token));
  });
  // Keep every generated question mapped to an approved indicator. The editor
  // allows staff to refine this deterministic fallback before approving Form 1.
  return matched.length ? matched : [allowed[index % allowed.length]];
}

export function normalizeAdaptiveFormOutput(
  value: unknown,
  options: AdaptiveFormNormalizationOptions,
): JsonObject {
  const form = unwrapForm(value);
  const questionValue = firstDefined(form, [
    'questions', 'items', 'surveyQuestions', 'survey_questions', 'questionList', 'question_list',
  ]);
  if (!Array.isArray(questionValue) || !questionValue.length) {
    throw new Error('The AI response did not contain any questions.');
  }

  const approvedIndicators = options.approvedIndicatorIds ?? [];
  const approvedFindings = options.approvedFindingIds ?? [];
  const usedIds = new Set<string>();
  const questions = questionValue.map((value, index) => {
    const question = asObject(value);
    if (!question) throw new Error('Question ' + (index + 1) + ' is not a JSON object.');

    const prompt = stringValue(firstDefined(question, [
      'prompt', 'question', 'text', 'questionText', 'question_text',
      'wording', 'label', 'content',
    ]));
    if (!prompt) {
      throw new Error('Question ' + (index + 1) + ' has no question text. Expected "prompt" or "question".');
    }

    const rawOptions = firstDefined(question, [
      'options', 'choices', 'answerOptions', 'answer_options',
      'responseOptions', 'response_options',
    ]);
    const optionsList = optionArray(rawOptions);
    const questionType = normalizeQuestionType(firstDefined(question, [
      'questionType', 'question_type', 'type', 'responseType',
      'response_type', 'answerType', 'answer_type', 'inputType', 'input_type', 'responseFormat', 'response_format', 'kind',
    ]), optionsList, question);
    const rawId = stringValue(firstDefined(question, [
      'questionId', 'question_id', 'id', 'code', 'questionCode', 'question_code', 'key',
    ]));
    const baseId = (rawId ?? 'question_' + String(index + 1).padStart(2, '0'))
      .replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    let questionId = baseId;
    if (usedIds.has(questionId)) {
      questionId = (baseId.slice(0, 70) + '_' + (index + 1)).slice(0, 80);
    }
    usedIds.add(questionId);

    const modelIndicators = stringArray(firstDefined(question, [
      'indicatorIds', 'indicator_ids', 'indicators', 'serviceIndicators',
      'service_indicators', 'indicatorId', 'indicator_id',
    ])).filter((indicator) => approvedIndicators.includes(indicator));
    const indicators = options.stage === 'initial'
      ? (modelIndicators.length ? modelIndicators : inferIndicators(prompt, approvedIndicators, index))
      : [];
    const modelFindingIds = stringArray(firstDefined(question, [
      'relatedFindingIds', 'related_finding_ids', 'findingIds', 'finding_ids',
      'relatedFindings', 'related_findings', 'findingId', 'finding_id',
    ])).filter((findingId) => approvedFindings.includes(findingId));

    const normalizedQuestion: JsonObject = {
      questionId,
      prompt,
      questionType,
      required: normalizeRequired(firstDefined(question, ['required', 'isRequired', 'is_required', 'mandatory'])),
      options: questionType === 'single_choice' || questionType === 'multiple_choice' ? optionsList : [],
      relatedFindingIds: options.stage === 'follow_up'
        ? (modelFindingIds.length ? modelFindingIds : approvedFindings)
        : [],
      indicatorIds: indicators,
    };

    const diagnosticPurpose = stringValue(firstDefined(question, [
      'diagnosticPurpose', 'diagnostic_purpose', 'purpose', 'rationale',
    ]));
    if (diagnosticPurpose) normalizedQuestion.diagnosticPurpose = diagnosticPurpose.slice(0, 1000);
    return normalizedQuestion;
  });

  const title = stringValue(firstDefined(form, [
    'title', 'formTitle', 'form_title', 'surveyTitle', 'survey_title',
    'formName', 'form_name', 'name',
  ])) ?? ('Service Feedback Survey — ' + options.serviceDomain).slice(0, 255);
  const description = stringValue(firstDefined(form, [
    'description', 'formDescription', 'form_description', 'introduction', 'intro',
  ])) ?? options.objective ?? '';

  return {
    formId: options.stage === 'initial' ? 'FORM-1' : 'FORM-2A',
    stage: options.stage,
    title: title.slice(0, 255),
    description: description.slice(0, 2000),
    targetGroups: options.stage === 'follow_up' ? options.targetGroups ?? [] : [],
    relatedFindingIds: options.stage === 'follow_up' ? approvedFindings : [],
    questions,
  };
}
