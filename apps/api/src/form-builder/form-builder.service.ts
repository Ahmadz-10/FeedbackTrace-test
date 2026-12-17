import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@feedbacktrace/database';
import { z } from 'zod';
import {
  adaptiveFeedbackFormSchema,
  approvedFeedbackFindingSchema,
  formGenerationRequestSchema,
  followUpTargetCriteriaSchema,
  type AdaptiveFeedbackForm,
  type AdaptiveFormQuestion,
  type RespondentGroupCode,
  isOtherOptionLabel,
  isContactPreferenceQuestion,
  isNoContactOption,
} from '@feedbacktrace/contracts';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../database/prisma.service.js';
import { GroqService } from '../shared/groq.service.js';
import { validateAdaptiveFormQuality } from './form-quality.js';
import { normalizeAdaptiveFormOutput } from './form-generation-normalizer.js';

const PROMPT_VERSION = 'student1-adaptive-form-v1.1';
const SCHEMA_VERSION = '1.1';
const FOLLOW_UP_CODES = ['FORM-2A', 'FORM-2B', 'FORM-2C'];

type StaffActor = { id: number };
type CreateDistributionInput = { targetGroup?: RespondentGroupCode | null; expiresInDays?: number };
type PublicAnswerInput = {
  answers: Record<string, unknown>;
  additionalDetails?: Record<string, {
    otherText?: string;
    contactValue?: string;
    consentToContact?: boolean;
  }>;
};

function firstGeneratedForms(parsed: Record<string, any>): unknown[] {
  const queue: Array<{ value: unknown; depth: number }> = [{ value: parsed, depth: 0 }];
  const visited = new Set<object>();
  const wrappers = ['data', 'result', 'output', 'response', 'payload'];

  while (queue.length) {
    const current = queue.shift()!;
    if (!current.value || typeof current.value !== 'object' || Array.isArray(current.value) || current.depth > 4) continue;
    const candidate = current.value as Record<string, any>;
    if (visited.has(candidate)) continue;
    visited.add(candidate);

    if (Array.isArray(candidate.forms)) return candidate.forms;
    if (Array.isArray(candidate.generatedForms)) return candidate.generatedForms;
    if (Array.isArray(candidate.generated_forms)) return candidate.generated_forms;
    if (Array.isArray(candidate.surveys)) return candidate.surveys;
    if (Array.isArray(candidate.questions) || Array.isArray(candidate.items)) return [candidate];

    for (const key of ['form', 'survey', 'questionnaire', ...wrappers]) {
      if (candidate[key] !== undefined && candidate[key] !== null) {
        queue.push({ value: candidate[key], depth: current.depth + 1 });
      }
    }
  }

  return [parsed];
}

@Injectable()
export class FormBuilderService {
  constructor(private readonly prisma: PrismaService, private readonly groq: GroqService) {}

  private async createFormRecord(
    form: AdaptiveFeedbackForm,
    serviceDomain: string,
    actorId: number,
    modelId: string,
    approvedIndicators: string[] = [],
    targetCriteria?: unknown,
  ) {
    return this.prisma.adaptiveForm.create({
      data: {
        formCode: 'FT-' + randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase(),
        stage: form.stage,
        serviceDomain,
        status: 'draft',
        currentVersion: 1,
        createdBy: actorId,
        metadata: { approvedIndicators, targetCriteria: targetCriteria ?? null } as Prisma.InputJsonValue,
        versions: {
          create: {
            version: 1,
            schemaVersion: SCHEMA_VERSION,
            promptVersion: PROMPT_VERSION,
            provider: 'groq',
            modelId,
            status: 'draft',
            payload: form as unknown as Prisma.InputJsonValue,
            reviews: { create: { reviewerId: actorId, action: 'generated', note: 'AI-generated draft; staff review required before publication.' } },
          },
        },
      },
      include: { versions: true },
    });
  }

  async generateInitial(input: Record<string, unknown>, actor: StaffActor) {
    const request = formGenerationRequestSchema.parse({ ...input, stage: 'initial' });
    if (!request.indicators.length) throw new BadRequestException('Choose at least one approved service indicator.');
    const existing = await this.prisma.adaptiveForm.count({ where: { stage: 'initial', status: { not: 'archived' } } });
    if (existing) throw new ConflictException('Form 1 already exists. Open it to edit or create a new version.');

    const prompt = [
      'You design neutral university service-quality survey instruments for the FeedbackTrace prototype.',
      'Return exactly one JSON object with a top-level "form" property. Do not write a schema placeholder or explanatory text.',
      'The form object must contain: formId (string), stage (string), title (string), description (string), targetGroups (array), relatedFindingIds (array), and questions (array).',
      'Each question object must use these exact property names: questionId (string), prompt (string), questionType (one of single_choice, multiple_choice, rating, short_text, long_text), required (boolean), options (array of strings), relatedFindingIds (array of strings), and indicatorIds (array of strings).',
      'Example structure: {"form":{"formId":"FORM-1","stage":"initial","title":"Survey title","description":"Survey description","targetGroups":[],"relatedFindingIds":[],"questions":[{"questionId":"q1","prompt":"Question wording","questionType":"rating","required":true,"options":[],"relatedFindingIds":[],"indicatorIds":["approved_indicator_id"]}]}}.',
      'Never replace property names with synonyms such as id, question_text, type, or choices.',
      'The form must have stage "initial", formId "FORM-1", targetGroups [], relatedFindingIds [].',
      'Create no more than ' + request.maximumQuestions + ' questions and include both a 1-to-5 rating and at least one required open-text question.',
      'Every question must include indicatorIds containing only the supplied indicator IDs. Use question types single_choice, multiple_choice, rating, short_text, long_text.',
      'Choice questions need 2 or more neutral options. Avoid leading, double-barrelled, duplicate, speculative, or institutionally-official claims.',
      'Write the form title, description, and every respondent-facing question consistently in ' + (request.language === 'id' ? 'Bahasa Indonesia' : 'English') + '. Do not mix Indonesian and English in the same form.',
      'The survey is a prototype informed by service quality indicators, not an official UMB questionnaire.',
      'Do not invent mandatory personal identifiers. The fixed optional contact preference question is added by the application and is not sent to the AI.',
    ].join(' ');
    const result = await this.groq.completeJson(prompt, JSON.stringify({
      serviceDomain: request.serviceDomain,
      objective: request.objective,
      approvedIndicatorIds: request.indicators,
      maximumQuestions: request.maximumQuestions,
      language: request.language,
    }));
    const parsed = this.parseModelJson(result.content);
    let form: AdaptiveFeedbackForm;
    try {
      form = adaptiveFeedbackFormSchema.parse(normalizeAdaptiveFormOutput(parsed, {
        stage: 'initial',
        serviceDomain: request.serviceDomain,
        objective: request.objective,
        approvedIndicatorIds: request.indicators,
      }));
    } catch (error) {
      throw new BadRequestException({
        message: 'The AI response could not be converted into a valid Form 1. Please retry generation. If the problem continues, check the Worker logs for the AI response format.',
        details: error instanceof Error ? error.message : 'Unknown form response validation error.',
      });
    }
    const isIndonesian = request.language === 'id';
    const eligibilityQuestion: AdaptiveFormQuestion = {
      questionId: 'service_use_check',
      prompt: isIndonesian
        ? 'Apakah Anda pernah menggunakan layanan ini dalam periode survei?'
        : 'Have you used this service during the survey period?',
      questionType: 'single_choice',
      required: true,
      options: isIndonesian ? ['Ya', 'Tidak'] : ['Yes', 'No'],
      relatedFindingIds: [],
      indicatorIds: [request.indicators[0]],
    };
    const contactPreferenceQuestion: AdaptiveFormQuestion = {
      questionId: 'contact_method',
      prompt: isIndonesian
        ? 'Jika Anda bersedia menerima informasi lanjutan terkait masukan ini, metode apa yang paling nyaman untuk dihubungi?'
        : 'If you would like to receive follow-up information about this feedback, which contact method would you prefer?',
      questionType: 'single_choice',
      required: false,
      options: isIndonesian
        ? ['Email', 'WhatsApp', 'Telepon', 'Tidak perlu dihubungi']
        : ['Email', 'WhatsApp', 'Phone', 'No follow-up contact needed'],
      relatedFindingIds: [],
      indicatorIds: [request.indicators[0]],
    };
    const normalized = adaptiveFeedbackFormSchema.parse({
      ...form,
      language: request.language,
      formId: 'FORM-1',
      stage: 'initial',
      targetGroups: [],
      relatedFindingIds: [],
      questions: [
        eligibilityQuestion,
        contactPreferenceQuestion,
        ...form.questions.filter((question) => !['service_use_check', 'contact_method'].includes(question.questionId)),
      ],
    });
    const issues = validateAdaptiveFormQuality(normalized, request.indicators, []);
    if (issues.length) throw new BadRequestException({ message: 'The generated Form 1 did not pass the quality gate.', issues });
    return this.createFormRecord(normalized, request.serviceDomain, actor.id, result.modelId, request.indicators);
  }

  async generateFollowUps(input: Record<string, unknown>, actor: StaffActor) {
    const requestSchema = formGenerationRequestSchema.extend({
      count: z.number().int().min(1).max(3).default(1),
    });
    const request = requestSchema.parse({ ...input, stage: 'follow_up' });
    if (!request.followUpCriteria) throw new BadRequestException('Follow-up target criteria are required.');
    const criteria = followUpTargetCriteriaSchema.parse(request.followUpCriteria);
    const activeFollowUps = await this.prisma.adaptiveForm.findMany({
      where: { stage: 'follow_up', status: { not: 'archived' } },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
    });
    const usedFollowUpCodes = new Set(activeFollowUps.map((item) => {
      const payload = item.versions[0]?.payload as { formId?: unknown } | undefined;
      return typeof payload?.formId === 'string' ? payload.formId : null;
    }).filter((value): value is string => Boolean(value)));
    const freeFollowUpCodes = FOLLOW_UP_CODES.filter((code) => !usedFollowUpCodes.has(code));
    if (freeFollowUpCodes.length < request.count) throw new ConflictException('The demo scope allows a maximum of three active follow-up forms (2A, 2B and 2C). Archive an existing follow-up form before generating another one.');

    const rows = await this.prisma.consolidatedFinding.findMany({
      where: { findingCode: { in: criteria.findingIds }, reviewStatus: 'approved' },
      select: {
        findingCode: true, reviewStatus: true, aspectCode: true, issueTitle: true,
        issueSummary: true, uniqueFeedbackCount: true, sentimentDistribution: true,
        minorityViews: true, findingType: true,
      },
    });
    const findings = rows.map((row) => approvedFeedbackFindingSchema.parse({
      findingId: row.findingCode,
      reviewStatus: row.reviewStatus,
      aspectCode: row.aspectCode,
      issueTitle: row.issueTitle,
      issueSummary: row.issueSummary,
      uniqueFeedbackCount: row.uniqueFeedbackCount,
      sentimentDistribution: row.sentimentDistribution,
    }));
    if (findings.length !== criteria.findingIds.length) {
      throw new BadRequestException('Only existing staff-approved Student 2 findings can be used to generate follow-up forms.');
    }

    const prompt = [
      'You create diagnostic follow-up surveys for a university quality-assurance prototype.',
      'Return exactly one JSON object with a top-level "forms" array. Do not write a schema placeholder or explanatory text.',
      'Every form object must contain: formId (string), stage (string), title (string), description (string), targetGroups (array), relatedFindingIds (array), and questions (array).',
      'Each question object must use these exact property names: questionId (string), prompt (string), questionType (one of single_choice, multiple_choice, rating, short_text, long_text), required (boolean), options (array of strings), relatedFindingIds (array of strings), indicatorIds (array of strings), and diagnosticPurpose (string).',
      'Never replace property names with synonyms such as id, question_text, type, or choices.',
      'Generate exactly ' + request.count + ' distinct follow-up forms, each with 4 to ' + request.maximumQuestions + ' questions.',
      'Each form must have stage "follow_up", targetGroups exactly equal to the supplied approved target groups,',
      'and relatedFindingIds drawn only from the supplied approved findings.',
      'Every question must have non-empty relatedFindingIds and a diagnosticPurpose.',
      'Ask about condition, frequency, impact, process, reason or resolution where relevant.',
      'Include at least one required open-text question per form and preserve positive, negative, neutral and minority experiences.',
      'Do not infer student identity or propose contact details. Model-proposed groups are not permission to contact anyone.',
      'Use question types single_choice, multiple_choice, rating, short_text, long_text. Choice questions need 2 or more options.',
      'Write the form title, description, and every respondent-facing question consistently in ' + (request.language === 'id' ? 'Bahasa Indonesia' : 'English') + '. Do not mix Indonesian and English in the same form.',
    ].join(' ');
    const result = await this.groq.completeJson(prompt, JSON.stringify({
      serviceDomain: request.serviceDomain,
      objective: request.objective,
      approvedFindings: findings,
      staffApprovedTargetCriteria: criteria,
      maximumQuestions: request.maximumQuestions,
      language: request.language,
    }));
    const parsed = this.parseModelJson(result.content);
    const generatedValue = firstGeneratedForms(parsed);
    const generated = generatedValue;
    if (generated.length !== request.count) {
      throw new BadRequestException('The AI did not return the requested number of follow-up forms. Please retry with a smaller count.');
    }

    const created: Array<Awaited<ReturnType<FormBuilderService['createFormRecord']>>> = [];
    for (let index = 0; index < generated.length; index += 1) {
      let form: AdaptiveFeedbackForm;
      try {
        form = adaptiveFeedbackFormSchema.parse(normalizeAdaptiveFormOutput(generated[index], {
          stage: 'follow_up',
          serviceDomain: request.serviceDomain,
          objective: request.objective,
          approvedFindingIds: criteria.findingIds,
          targetGroups: criteria.targetGroups,
        }));
      } catch (error) {
        throw new BadRequestException({
          message: 'The AI response could not be converted into a valid follow-up form. Please retry generation.',
          details: error instanceof Error ? error.message : 'Unknown follow-up form response validation error.',
        });
      }
      const id = freeFollowUpCodes[index];
      const normalized = adaptiveFeedbackFormSchema.parse({
        ...form,
        language: request.language,
        formId: id,
        stage: 'follow_up',
        targetGroups: criteria.targetGroups,
        relatedFindingIds: criteria.findingIds,
        questions: form.questions.map((question) => ({
          ...question,
          relatedFindingIds: question.relatedFindingIds.length ? question.relatedFindingIds : criteria.findingIds,
          diagnosticPurpose: question.diagnosticPurpose || 'Investigate the staff-approved finding: ' + criteria.findingIds[0],
        })),
      });
      const issues = validateAdaptiveFormQuality(normalized, [], criteria.findingIds);
      if (issues.length) throw new BadRequestException({ message: 'A generated follow-up form did not pass the quality gate.', issues });
      created.push(await this.createFormRecord(normalized, request.serviceDomain, actor.id, result.modelId, [], criteria));
    }
    return { count: created.length, forms: created };
  }

  private parseModelJson(content: string): Record<string, any> {
    const cleaned = content.trim().replace(/^\u0060\u0060\u0060(?:json)?\s*/i, '').replace(/\s*\u0060\u0060\u0060$/, '');
    try {
      const value = JSON.parse(cleaned) as unknown;
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object.');
      return value as Record<string, any>;
    } catch (error) {
      throw new BadRequestException('The AI response was not valid JSON: ' + (error instanceof Error ? error.message : 'parse failed'));
    }
  }

  async listForms() {
    const forms = await this.prisma.adaptiveForm.findMany({
      orderBy: { updatedAt: 'desc' },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
    });
    if (!forms.length) return forms;

    const openedDistributions = await this.prisma.adaptiveFormDistribution.findMany({
      where: {
        openedAt: { not: null },
        version: { is: { formId: { in: forms.map((form) => form.id) } } },
      },
      select: { version: { select: { formId: true } } },
    });
    const openedFormIds = new Set(openedDistributions.map((item) => item.version.formId));
    return forms.map((form) => ({ ...form, hasOpenedPublicLink: openedFormIds.has(form.id) }));
  }

  async getForm(formId: string) {
    const form = await this.prisma.adaptiveForm.findUnique({
      where: { id: formId },
      include: {
        versions: {
          orderBy: { version: 'desc' },
          include: {
            reviews: { orderBy: { createdAt: 'desc' } },
            distributions: {
              orderBy: { createdAt: 'desc' },
              include: {
                responses: {
                  where: { followUpContactConsent: true, followUpContact: { not: null } },
                  select: {
                    id: true,
                    followUpContactMethod: true,
                    followUpContact: true,
                    followUpContactConsent: true,
                    submittedAt: true,
                  },
                  orderBy: { submittedAt: 'desc' },
                },
              },
            },
          },
        },
      },
    });
    if (!form) throw new NotFoundException('Form not found.');
    return {
      ...form,
      hasOpenedPublicLink: form.versions.some((version) =>
        version.distributions.some((distribution) => distribution.openedAt !== null),
      ),
    };
  }

  async editForm(formId: string, versionId: string, rawPayload: unknown, actor: StaffActor) {
    const form = await this.getForm(formId);
    const current = form.versions.find((version) => version.id === versionId);
    if (!current) throw new NotFoundException('Form version not found.');
    if (form.status === 'archived') throw new ConflictException('Archived forms are read-only. Generate a new form to continue collecting feedback.');
    const payload = adaptiveFeedbackFormSchema.parse(rawPayload);
    if (payload.stage !== form.stage || payload.formId !== (current.payload as any).formId) {
      throw new BadRequestException('Form stage and stable form ID cannot be changed.');
    }
    const nextVersion = form.currentVersion + 1;
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.adaptiveFormVersion.create({
        data: {
          formId,
          version: nextVersion,
          schemaVersion: SCHEMA_VERSION,
          promptVersion: current.promptVersion,
          provider: current.provider,
          modelId: current.modelId,
          status: 'edited',
          payload: payload as unknown as Prisma.InputJsonValue,
        },
      });
      await tx.adaptiveForm.update({ where: { id: formId }, data: { currentVersion: nextVersion, status: form.status === 'published' ? 'published' : 'edited' } });
      await tx.adaptiveFormReview.create({
        data: { versionId: created.id, reviewerId: actor.id, action: 'edited', note: 'A new immutable form version was created.' },
      });
      return created;
    });
  }

  async approveForm(formId: string, versionId: string, actor: StaffActor) {
    const form = await this.getForm(formId);
    const version = form.versions.find((item) => item.id === versionId);
    if (!version) throw new NotFoundException('Form version not found.');
    if (form.status === 'archived') throw new ConflictException('Archived forms cannot be approved.');
    if (form.versions[0]?.id !== versionId) throw new ConflictException('Only the latest form version can be approved.');
    if (!['draft', 'edited'].includes(version.status)) throw new ConflictException('Only a draft or edited version can be approved.');
    const payload = adaptiveFeedbackFormSchema.parse(version.payload);
    const approvedFindingIds = payload.stage === 'follow_up'
      ? (await this.prisma.consolidatedFinding.findMany({
          where: { findingCode: { in: payload.relatedFindingIds }, reviewStatus: 'approved' },
          select: { findingCode: true },
        })).map((item) => item.findingCode)
      : [];
    const metadata = (form.metadata ?? {}) as { approvedIndicators?: unknown };
    const approvedIndicators = Array.isArray(metadata.approvedIndicators) ? metadata.approvedIndicators.filter((item): item is string => typeof item === 'string') : [];
    if (payload.stage === 'follow_up' && approvedFindingIds.length !== payload.relatedFindingIds.length) {
      throw new BadRequestException('The form references a finding that is no longer staff-approved.');
    }
    const issues = validateAdaptiveFormQuality(payload, approvedIndicators, approvedFindingIds);
    if (issues.length) throw new BadRequestException({ message: 'The form cannot be approved until quality issues are resolved.', issues });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.adaptiveFormVersion.update({ where: { id: versionId }, data: { status: 'approved', approvedAt: new Date() } });
      await tx.adaptiveForm.update({ where: { id: formId }, data: { status: form.status === 'published' ? 'published' : 'approved' } });
      await tx.adaptiveFormReview.create({ data: { versionId, reviewerId: actor.id, action: 'approved', note: null } });
      return updated;
    });
  }

  async rejectForm(formId: string, versionId: string, note: string | undefined, actor: StaffActor) {
    const form = await this.getForm(formId);
    const version = form.versions.find((item) => item.id === versionId);
    if (!version) throw new NotFoundException('Form version not found.');
    if (form.status === 'archived') throw new ConflictException('Archived forms cannot be reviewed.');
    if (form.versions[0]?.id !== versionId) throw new ConflictException('Only the latest form version can be rejected.');
    if (!['draft', 'edited'].includes(version.status)) throw new ConflictException('Only a draft or edited version can be rejected.');
    const hasPublishedVersion = form.versions.some((item) => item.id !== versionId && item.status === 'published');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.adaptiveFormVersion.update({ where: { id: versionId }, data: { status: 'rejected' } });
      await tx.adaptiveForm.update({ where: { id: formId }, data: { status: hasPublishedVersion ? 'published' : 'rejected' } });
      await tx.adaptiveFormReview.create({ data: { versionId, reviewerId: actor.id, action: 'rejected', note: note || null } });
      return updated;
    });
  }

  async publishForm(formId: string, versionId: string, actor: StaffActor) {
    const form = await this.getForm(formId);
    const version = form.versions.find((item) => item.id === versionId);
    if (!version) throw new NotFoundException('Form version not found.');
    if (form.status === 'archived') throw new ConflictException('Archived forms cannot be published.');
    if (form.versions[0]?.id !== versionId) throw new ConflictException('Only the latest form version can be published.');
    if (version.status !== 'approved') throw new ConflictException('Only an approved version can be published.');
    return this.prisma.$transaction(async (tx) => {
      await tx.adaptiveFormDistribution.updateMany({ where: { version: { is: { formId } }, status: 'active' }, data: { status: 'closed', closedAt: new Date() } });
      await tx.adaptiveFormVersion.updateMany({ where: { formId, status: 'published' }, data: { status: 'archived' } });
      const updated = await tx.adaptiveFormVersion.update({ where: { id: versionId }, data: { status: 'published', publishedAt: new Date() } });
      await tx.adaptiveForm.update({ where: { id: formId }, data: { status: 'published' } });
      await tx.adaptiveFormReview.create({ data: { versionId, reviewerId: actor.id, action: 'published', note: null } });
      return updated;
    });
  }

  async archiveForm(formId: string, actor: StaffActor) {
    const form = await this.getForm(formId);
    if (form.status === 'archived') throw new ConflictException('This form is already archived.');
    const currentVersion = form.versions[0];
    return this.prisma.$transaction(async (tx) => {
      await tx.adaptiveFormDistribution.updateMany({
        where: { version: { is: { formId } }, status: 'active' },
        data: { status: 'closed', closedAt: new Date() },
      });
      const archived = await tx.adaptiveForm.update({ where: { id: formId }, data: { status: 'archived' } });
      if (currentVersion) await tx.adaptiveFormReview.create({ data: { versionId: currentVersion.id, reviewerId: actor.id, action: 'archived', note: null } });
      return archived;
    });
  }

  async deleteForm(formId: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.adaptiveForm.findUnique({
        where: { id: formId },
        select: { id: true },
      });
      if (!existing) throw new NotFoundException('Form not found.');

      const versions = await tx.adaptiveFormVersion.findMany({
        where: { formId },
        select: { id: true },
      });
      const versionIds = versions.map((version) => version.id);

      // Keep FeedbackBatch and FeedbackRecord data intact for Student 2.
      // Only remove Student 1's response metadata, contact details, links and versions.
      if (versionIds.length) {
        await tx.adaptiveFormResponse.deleteMany({ where: { versionId: { in: versionIds } } });
        await tx.adaptiveFormDistribution.deleteMany({ where: { versionId: { in: versionIds } } });
        await tx.adaptiveFormVersion.deleteMany({ where: { formId } });
      }

      await tx.adaptiveForm.delete({ where: { id: formId } });
      return { deleted: true, preservedStudent2Feedback: true };
    });
  }

  async createDistribution(formId: string, input: CreateDistributionInput, actor: StaffActor) {
    const form = await this.getForm(formId);
    if (form.status === 'archived') throw new ConflictException('Archived forms cannot be distributed.');
    if (form.status !== 'published') throw new ConflictException('Only a published form can be distributed.');
    const version = form.versions[0];
    if (!version || version.status !== 'published') throw new ConflictException('Publish the latest approved version before creating a distribution link.');
    const payload = adaptiveFeedbackFormSchema.parse(version.payload);
    const targetGroup = input.targetGroup ?? null;
    if (payload.stage === 'initial' && targetGroup) throw new BadRequestException('Form 1 uses one general public link; do not assign a respondent group.');
    if (payload.stage === 'follow_up' && (!targetGroup || !payload.targetGroups.includes(targetGroup))) {
      throw new BadRequestException('Choose one target group allowed by this follow-up form.');
    }
    const requestedDays = Number(input.expiresInDays ?? 30);
    const expiresInDays = Number.isFinite(requestedDays) ? Math.max(1, Math.min(90, Math.floor(requestedDays))) : 30;
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1000);

    const result = await this.prisma.$transaction(async (tx) => {
      const batch = await tx.feedbackBatch.create({
        data: {
          batchCode: 'FORM-' + randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase(),
          title: payload.title + (targetGroup ? ' · ' + targetGroup : ''),
          source: 'adaptive_form',
          surveyPeriod: now.toISOString().slice(0, 10),
          serviceDomain: form.serviceDomain,
          createdBy: actor.id,
          status: 'pending',
          stats: { totalFeedbacks: 0, processedFeedbacks: 0, progressPercent: 0 },
        },
      });
      const distribution = await tx.adaptiveFormDistribution.create({
        data: {
          versionId: version.id,
          tokenHash,
          tokenSuffix: token.slice(-6),
          targetGroup,
          status: 'active',
          expiresAt,
          feedbackBatchId: batch.id,
          createdBy: actor.id,
        },
      });
      return { distribution, batch };
    });
    return {
      distribution: result.distribution,
      feedbackBatch: { id: result.batch.id, batchCode: result.batch.batchCode },
      token,
      publicPath: '/form/' + token,
    };
  }

  async closeDistribution(formId: string, distributionId: string) {
    await this.getForm(formId);
    const distribution = await this.prisma.adaptiveFormDistribution.findFirst({ where: { id: distributionId, version: { is: { formId } } } });
    if (!distribution) throw new NotFoundException('Distribution not found.');
    return this.prisma.adaptiveFormDistribution.update({
      where: { id: distributionId },
      data: { status: 'closed', closedAt: new Date() },
    });
  }

  private async findActiveDistribution(token: string) {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const distribution = await this.prisma.adaptiveFormDistribution.findUnique({
      where: { tokenHash },
      include: { version: { include: { form: true } } },
    });
    if (!distribution || distribution.status !== 'active') throw new NotFoundException('This survey link is invalid or has been closed.');
    if (distribution.expiresAt && distribution.expiresAt.getTime() < Date.now()) {
      throw new ConflictException('This survey link has expired.');
    }
    if (distribution.version.status !== 'published' || distribution.version.form.status !== 'published') {
      throw new ConflictException('This survey is no longer available.');
    }
    return distribution;
  }

  async getPublicForm(token: string) {
    const distribution = await this.findActiveDistribution(token);
    await this.prisma.adaptiveFormDistribution.updateMany({
      where: { id: distribution.id, openedAt: null },
      data: { openedAt: new Date() },
    });
    const payload = adaptiveFeedbackFormSchema.parse(distribution.version.payload);
    return {
      title: payload.title,
      description: payload.description,
      stage: payload.stage,
      formId: payload.formId,
      language: payload.language,
      targetGroup: distribution.targetGroup,
      questions: payload.questions.map((question) => ({
        questionId: question.questionId,
        prompt: question.prompt,
        questionType: question.questionType,
        required: question.required,
        options: question.options,
      })),
    };
  }

  async submitPublicResponse(token: string, input: PublicAnswerInput) {
    const distribution = await this.findActiveDistribution(token);
    const payload = adaptiveFeedbackFormSchema.parse(distribution.version.payload);
    const answers = input.answers;
    const detailSchema = z.record(z.string(), z.object({
      otherText: z.string().max(1000).optional(),
      contactValue: z.string().max(255).optional(),
      consentToContact: z.boolean().optional(),
    }).strict());
    const parsedDetails = detailSchema.safeParse(input.additionalDetails ?? {});
    const additionalDetails = parsedDetails.success ? parsedDetails.data : null;
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
      throw new BadRequestException('Answers must be an object keyed by question ID.');
    }
    if (!additionalDetails) {
      throw new BadRequestException('Additional response details are invalid.');
    }

    const questionById = new Map(payload.questions.map((question) => [question.questionId, question]));
    const unknownAnswerIds = Object.keys(answers).filter((questionId) => !questionById.has(questionId));
    const unknownDetailIds = Object.keys(additionalDetails).filter((questionId) => !questionById.has(questionId));
    if (unknownAnswerIds.length || unknownDetailIds.length) {
      throw new BadRequestException('The response contains unknown question IDs.');
    }

    const eligibilityQuestion = payload.questions.find((question) => question.questionId === 'service_use_check');
    if (eligibilityQuestion && answers[eligibilityQuestion.questionId] !== eligibilityQuestion.options[0]) {
      throw new BadRequestException(
        payload.language === 'id'
          ? 'Survei ini hanya ditujukan bagi responden yang pernah menggunakan layanan terkait.'
          : 'This survey is only for respondents who have used the relevant service.',
      );
    }

    const answerRows: Array<{ questionId: string; value: Prisma.InputJsonValue }> = [];
    const textParts: string[] = [];
    const ratings: number[] = [];
    const otherDetailsForStorage: Record<string, string> = {};
    let followUpContactMethod: string | null = null;
    let followUpContact: string | null = null;
    let followUpContactConsent = false;

    for (const question of payload.questions) {
      const value = answers[question.questionId];
      const detail = additionalDetails[question.questionId] ?? {};
      const empty = value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
      if (empty && question.required) {
        throw new BadRequestException('Please answer the required question: ' + question.questionId);
      }
      if (empty) {
        if (detail.otherText?.trim() || detail.contactValue?.trim() || detail.consentToContact) {
          throw new BadRequestException('Additional details were supplied without selecting an answer.');
        }
        continue;
      }

      if (question.questionType === 'rating') {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 1 || value > 5) {
          throw new BadRequestException('Rating answers must be numbers from 1 to 5.');
        }
        ratings.push(value);
      } else if (question.questionType === 'single_choice') {
        if (typeof value !== 'string' || !question.options.includes(value)) {
          throw new BadRequestException('A selected option is not valid.');
        }
      } else if (question.questionType === 'multiple_choice') {
        if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || !question.options.includes(item))) {
          throw new BadRequestException('One or more selected options are not valid.');
        }
      } else {
        if (typeof value !== 'string') throw new BadRequestException('Text answers must be strings.');
        const limit = question.questionType === 'short_text' ? 500 : 5000;
        if (value.trim().length > limit) throw new BadRequestException('Text answer exceeds the ' + limit + ' character limit.');
        if (value.trim()) textParts.push(question.prompt + '\n' + value.trim());
      }

      const selectedOptions = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
      const selectedOther = selectedOptions.some((option) => isOtherOptionLabel(option));
      if (selectedOther) {
        const otherText = detail.otherText?.trim();
        if (!otherText) throw new BadRequestException('Please specify your Other answer.');
        if (otherText.length > 1000) throw new BadRequestException('The Other answer must be 1,000 characters or fewer.');
        otherDetailsForStorage[question.questionId] = otherText;
        textParts.push(question.prompt + '\n' + (payload.language === 'id' ? 'Lainnya: ' : 'Other: ') + otherText);
      } else if (detail.otherText?.trim()) {
        throw new BadRequestException('An Other detail was supplied without selecting the Other option.');
      }

      if (isContactPreferenceQuestion(question.prompt, question.options, question.questionId)) {
        const method = typeof value === 'string' ? value : '';
        if (method && !isNoContactOption(method)) {
          const contact = detail.contactValue?.trim() ?? '';
          if (!contact) throw new BadRequestException('Enter the contact detail for your selected follow-up method.');
          if (contact.length > 255) throw new BadRequestException('Contact details must be 255 characters or fewer.');
          if (detail.consentToContact !== true) {
            throw new BadRequestException('Please confirm that you agree to be contacted using the details you provided.');
          }
          if (/email|e-mail/i.test(method) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) {
            throw new BadRequestException('Enter a valid email address.');
          }
          if (/(whats.?app|telepon|phone|sms)/i.test(method) && contact.replace(/\D/g, '').length < 6) {
            throw new BadRequestException('Enter a valid phone or WhatsApp number.');
          }
          followUpContactMethod = method.slice(0, 30);
          followUpContact = contact;
          followUpContactConsent = true;
        } else if (detail.contactValue?.trim() || detail.consentToContact) {
          throw new BadRequestException('Contact details should only be supplied when a follow-up contact method is selected.');
        }
      } else if (detail.contactValue?.trim() || detail.consentToContact) {
        throw new BadRequestException('Contact details were supplied for a question that does not request contact information.');
      }

      answerRows.push({ questionId: question.questionId, value: value as Prisma.InputJsonValue });
    }

    if (!textParts.length) throw new BadRequestException('Please provide at least one written response.');
    const relatedFindingCode = payload.relatedFindingIds[0] ?? null;
    const formId = payload.formId;
    const feedbackId = 'FT-' + randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase();
    const commentText = textParts.join('\n\n');
    const averageRating = ratings.length ? ratings.reduce((sum, item) => sum + item, 0) / ratings.length : null;
    const storedAnswers = Object.keys(otherDetailsForStorage).length
      ? { ...answers, __otherDetails: otherDetailsForStorage }
      : answers;
    const submitted = await this.prisma.$transaction(async (tx) => {
      const feedback = await tx.feedbackRecord.create({
        data: {
          batchId: distribution.feedbackBatchId,
          feedbackId,
          feedbackIdGenerated: true,
          questionId: payload.questions.find((question) => question.questionType === 'long_text' || question.questionType === 'short_text')?.questionId ?? null,
          questionText: payload.questions.filter((question) => question.questionType === 'long_text' || question.questionType === 'short_text').map((question) => question.prompt).join(' | ').slice(0, 2000),
          respondentId: null,
          respondentGroups: distribution.targetGroup ? [distribution.targetGroup] as Prisma.InputJsonValue : Prisma.DbNull,
          commentText,
          submittedAt: new Date(),
          responseStage: payload.stage,
          formId,
          respondentGroup: distribution.targetGroup,
          relatedFindingCode,
          ratingScore: averageRating,
          ratingScaleMin: ratings.length ? 1 : null,
          ratingScaleMax: ratings.length ? 5 : null,
        },
      });
      const response = await tx.adaptiveFormResponse.create({
        data: {
          distributionId: distribution.id,
          versionId: distribution.versionId,
          respondentGroup: distribution.targetGroup,
          feedbackRecordId: feedback.id,
          submittedAt: new Date(),
          answers: storedAnswers as unknown as Prisma.InputJsonValue,
          followUpContactMethod,
          followUpContact,
          followUpContactConsent,
        },
      });
      await tx.adaptiveFormAnswer.createMany({
        data: answerRows.map((answer) => ({
          responseId: response.id,
          questionId: answer.questionId,
          value: answer.value,
        })),
      });
      await tx.adaptiveFormDistribution.update({
        where: { id: distribution.id },
        data: { responseCount: { increment: 1 } },
      });
      const batch = await tx.feedbackBatch.findUnique({ where: { id: distribution.feedbackBatchId }, select: { stats: true } });
      const oldStats = batch?.stats && typeof batch.stats === 'object' && !Array.isArray(batch.stats)
        ? batch.stats as Record<string, unknown>
        : {};
      const totalFeedbacks = Number(oldStats.totalFeedbacks ?? 0) + 1;
      await tx.feedbackBatch.update({
        where: { id: distribution.feedbackBatchId },
        data: { stats: { ...oldStats, totalFeedbacks, processedFeedbacks: 0, progressPercent: 0 } as Prisma.InputJsonValue },
      });
      return response;
    });
    return { submitted: true, responseId: submitted.id, message: 'Your response has been recorded.' };
  }
}
