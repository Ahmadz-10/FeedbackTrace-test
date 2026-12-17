'use client';

import { type FormEvent, useEffect, useState } from 'react';
import { api, getToken, setToken } from '@/lib/api';
import { formatTranslation, translate, translateToken, type Language, type TranslationKey } from '@/lib/i18n';
import { BatchTable, FindingTable, Pagination, Panel, Stat } from '@/components/student-feedback-intelligence-workspace';
import { FormBuilderWorkspace } from '@/components/form-builder-workspace';
import { AppDialog } from '@/components/app-dialog';
import { ActionCenterPanel, type ActionCenterData } from '@/components/action-center-panel';
import type { ActionCenterAiSummary } from '@/types/action-center';

type User = { id: number; name: string; email: string; role: string };
type PageResponse<T> = { items: T[]; page: number; pageSize: number; total: number; totalPages: number };
type WorkspaceStats = { batches: number; feedbackRecords: number; findings: number; pendingReview: number; activeBatches: number };
type Batch = { id: number; batchCode: string; title: string | null; status: string; surveyPeriod?: string | null; serviceDomain?: string | null; taxonomyVersion?: string; stats?: { totalFeedbacks?: number; processedFeedbacks?: number; analyzedFeedbacks?: number; skippedFeedbacks?: number; failedFeedbacks?: number; progressPercent?: number } | null; errorMessage?: string | null; _count: { records: number; findings: number } };
type Evidence = { quote: string; startChar: number | null; endChar: number | null; status: string };
type Mention = {
  aspectCode: string; proposedAspectLabel: string | null; sentiment: string;
  reasonCategory: string; reasonType: string; reasonDescription: string | null; evidence: Evidence[];
};
type DiagnosticValue = { status: 'stated' | 'not_stated'; value?: string; evidenceQuote?: string; reviewRequired?: boolean };
type DiagnosticFindings = Partial<Record<'condition' | 'frequency' | 'impact' | 'reason' | 'resolution_status', DiagnosticValue>>;
type FindingRelationship = {
  type: 'confirmed' | 'expanded' | 'contradicted' | 'resolved' | 'not_confirmed' | 'new';
  explanation: string; evidenceQuote: string | null; reviewRequired: boolean;
  reviewStatus?: 'accepted' | 'reclassified' | 'rejected'; reviewNote?: string | null;
};
type RelationshipReview = {
  id: number; action: string; previousType: string; newType: string; note: string | null;
  createdAt: string; reviewer: { id: number; name: string } | null;
};
type FeedbackRecord = {
  id: number; feedbackId: string; feedbackIdGenerated: boolean; questionId: string | null;
  questionText?: string | null; diagnosticDimension?: string | null; respondentId?: string | null;
  respondentGroups?: string[] | null; groupEligibleCounts?: Record<string, number> | null; commentText: string;
  submittedAt: string | null; responseStage: string | null; formId: string | null; respondentGroup: string | null;
  ratingScore: number | null; ratingScaleMin: number | null; ratingScaleMax: number | null; relatedFindingCode: string | null; qualityFlags: string[] | null;
  analysis: {
    status: string; qualityFlags: string[] | null; modelId: string | null; errorMessage: string | null;
    diagnosticFindings?: DiagnosticFindings | null; findingRelationship?: FindingRelationship | null;
    relationshipReviews?: RelationshipReview[];
    aspectMentions: Mention[];
  } | null;
};
type BatchDetails = Batch & { records: FeedbackRecord[]; findings: Finding[] };
type Finding = {
  id: number; findingCode: string; issueTitle: string; issueSummary: string; aspectCode: string;
  findingType: string; reviewStatus: string; uniqueFeedbackCount: number; mentionCount: number;
  sentimentDistribution: Record<string, number>; minorityViews: Array<{ feedback_id?: string; sentiment?: string; summary?: string }>;
};
type ProblemIdentification = {
  totalApprovedFindings: number;
  followUpCriteriaCount: number;
  items: Array<{
    findingId: string;
    issueTitle: string;
    issueSummary: string;
    aspectCode: string;
    findingType: string;
    status: string;
    targetCriteria: {
      findingIds: string[];
      aspectCodes: string[];
      targetGroups: string[];
      rationale: string;
      eligibilityDescription: string;
    } | null;
    sourceFeedbackIds: string[];
    supportingEvidenceIds: number[];
    respondentGroupCounts: Record<string, number>;
  }>;
  note: string;
};

type FollowUpAssessment = {
  totalFollowUpResponses: number;
  linkedAssessmentCount: number;
  linkedAssessments: Array<{
    initialFinding: { findingCode: string; issueTitle: string; issueSummary: string; aspectCode: string; findingType: string };
    followUpResponseCount: number;
    formCounts: Record<string, number>;
    respondentGroupCounts: Record<string, {
      total: number; uniqueRespondents: number | null; responsesWithoutRespondentId: number; sentimentDistribution: Record<string, number>; unclassified: number;
      noResponses: boolean; sampleSizeWarning: boolean; sampleSizeUnavailable: boolean; eligibleCount: number | null;
      eligibilityCountConflict: boolean; responsesWithoutEligibleCount: number;
      responseCoverageUnavailable: boolean; responseCoveragePercent: number | null;
      diagnosticDimensions: Record<string, { stated: number; notStated: number; values: Record<string, number> }>;
    }>;
    sentimentDistribution: Record<string, number>;
    unclassifiedResponseCount: number;
    observedFollowUpSignal: string;
    diagnosticSummary: Record<string, { statedCount: number; notStatedCount: number; values: Record<string, number> }>;
    relationshipDistribution: Record<string, number>;
    relationshipReviewRequiredCount: number;
    relationshipReviewedCount: number;
    sourceFeedbackIds: string[];
    supportingEvidenceIds: number[];
    additionalAspects: Array<{ aspectCode: string; uniqueFeedbackCount: number; sentimentDistribution: Record<string, number> }>;
    interpretation: string;
  }>;
  unlinkedFollowUp: { count: number; feedbackIds: string[] };
  unresolvedLinks: { count: number; references: string[]; feedbackIds: string[] };
};

type IntegratedAssessment = {
  initialBatch: { id: number; batchCode: string; title: string | null };
  followUpBatch: { id: number; batchCode: string; title: string | null };
  approvedInitialFindingCount: number;
  proposedFollowUpCriteriaCount: number;
  findingsWithCriteriaButNoLinkedResponses: string[];
  totalFollowUpResponses: number;
  responsesLinkedToSelectedInitialBatch: number;
  responsesLinkedToOtherInitialFindings: number;
  unlinkedFollowUpResponses: number;
  unresolvedFindingReferences: number;
  followUpLinkCoveragePercent: number | null;
  comparedInitialFindings: Array<{
    initialFinding: { findingCode: string; aspectCode: string };
    followUpResponseCount: number;
    additionalAspects: Array<{ aspectCode: string; uniqueFeedbackCount: number }>;
    initialContext: {
      issueTitle: string | null; issueSummary: string | null; aspectCode: string;
      findingType: string | null; sourceFeedbackIds: string[]; supportingEvidenceIds: number[];
      respondentGroupCounts: Record<string, number>; minorityViews: unknown[]; ratingContext: unknown;
      targetCriteria: { targetGroups: string[]; rationale: string; eligibilityDescription: string } | null;
    };
    evidenceTraceability: {
      initialFeedbackIds: string[]; initialEvidenceIds: number[];
      followUpFeedbackIds: string[]; followUpEvidenceIds: number[];
    };
    diagnosticSummary?: Record<string, { statedCount: number; notStatedCount: number; values: Record<string, number> }>;
    relationshipDistribution?: Record<string, number>;
    relationshipReviewRequiredCount?: number;
    relationshipReviewedCount?: number;
    respondentGroupCounts?: FollowUpAssessment['linkedAssessments'][number]['respondentGroupCounts'];
    [key: string]: unknown;
  }>;
  newlyObservedAspectCodes: string[];
  synthesis: {
    relationshipDistribution: Record<string, number>;
    relationshipReviewRequiredCount: number;
    relationshipReviewedCount: number;
    groupsWithResponseCoverage: number;
    smallSampleGroupCount: number;
    note: string;
  };
  notes: string[];
};

type FindingDetails = Finding & {
  feedbackLinks: Array<{ feedbackRecord: FeedbackRecord }>;
  reviews: Array<{ action: string; note: string | null; createdAt: string; reviewer: { name: string } | null }>;
};

function formLabel(formId: string | null, language: Language) {
  const labels: Record<string, [string, string]> = {
    'FORM-1': ['Initial survey (Form 1)', 'Survei awal (Form 1)'],
    'FORM-2A': ['Follow-up survey (Form 2A)', 'Survei lanjutan (Form 2A)'],
    'FORM-2B': ['Follow-up survey (Form 2B)', 'Survei lanjutan (Form 2B)'],
    'FORM-2C': ['Follow-up survey (Form 2C)', 'Survei lanjutan (Form 2C)'],
  };
  if (!formId) return language === 'id' ? 'Tidak dicantumkan' : 'Not supplied';
  return labels[formId]?.[language === 'id' ? 1 : 0] ?? formId;
}

function LanguageSwitcher({ language, onChange }: { language: Language; onChange: (language: Language) => void }) {
  return <label className="language-switcher">
    <span>{translate('language', language)}</span>
    <select value={language} onChange={(event) => onChange(event.target.value as Language)} aria-label={translate('language', language)}>
      <option value="en">English</option>
      <option value="id">Bahasa Indonesia</option>
    </select>
  </label>;
}

function BrandGlyph() {
  return <svg viewBox="0 0 48 48" role="img" aria-label="FeedbackTrace logo">
    <circle cx="20" cy="19" r="13" fill="none" stroke="currentColor" strokeWidth="4" />
    <path d="M29.5 28.5 41 40" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
    <path d="M13 16h14M13 21h10" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M13 26h7" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>;
}

export default function HomePage() {
  const [token, setTokenState] = useState<string | null>(null);
  const [language, setLanguage] = useState<Language>('id');
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [page, setPage] = useState<'overview' | 'forms' | 'batches' | 'batch-detail' | 'findings'>('overview');
  const [batches, setBatches] = useState<Batch[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [overviewStats, setOverviewStats] = useState<WorkspaceStats>({ batches: 0, feedbackRecords: 0, findings: 0, pendingReview: 0, activeBatches: 0 });
  const [actionCenter, setActionCenter] = useState<ActionCenterData | null>(null);
  const [actionCenterSummary, setActionCenterSummary] = useState<ActionCenterAiSummary | null>(null);
  const [actionCenterLoading, setActionCenterLoading] = useState(false);
  const [batchSearch, setBatchSearch] = useState('');
  const [batchStatus, setBatchStatus] = useState('');
  const [batchPage, setBatchPage] = useState(1);
  const [batchTotalPages, setBatchTotalPages] = useState(1);
  const [batchTotal, setBatchTotal] = useState(0);
  const [findingSearch, setFindingSearch] = useState('');
  const [findingStatus, setFindingStatus] = useState('');
  const [findingAspect, setFindingAspect] = useState('');
  const [findingPage, setFindingPage] = useState(1);
  const [findingTotalPages, setFindingTotalPages] = useState(1);
  const [findingTotal, setFindingTotal] = useState(0);
  const [selectedBatch, setSelectedBatch] = useState<BatchDetails | null>(null);
  const [selectedFinding, setSelectedFinding] = useState<FindingDetails | null>(null);
  const [selectedFollowUpAssessment, setSelectedFollowUpAssessment] = useState<FollowUpAssessment | null>(null);
  const [selectedProblemIdentification, setSelectedProblemIdentification] = useState<ProblemIdentification | null>(null);
  const [selectedIntegratedAssessment, setSelectedIntegratedAssessment] = useState<IntegratedAssessment | null>(null);
  const [integratedFollowUpBatchId, setIntegratedFollowUpBatchId] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editNote, setEditNote] = useState('');
  const [relationshipReviewBusyId, setRelationshipReviewBusyId] = useState<number | null>(null);
  const [relationshipTypeOverride, setRelationshipTypeOverride] = useState<FindingRelationship['type']>('not_confirmed');
  const [csv, setCsv] = useState<File | null>(null);
  const [batchTitle, setBatchTitle] = useState('');
  const [surveyPeriod, setSurveyPeriod] = useState('');
  const [serviceDomain, setServiceDomain] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [batchToDelete, setBatchToDelete] = useState<Batch | null>(null);
  const [deleteDialogError, setDeleteDialogError] = useState('');

  const t = (key: TranslationKey) => translate(key, language);
  const tb = (english: string, indonesian: string) => language === 'id' ? indonesian : english;

  function changeLanguage(nextLanguage: Language) {
    setLanguage(nextLanguage);
  }

  async function loadWorkspace(options: { batchPage?: number; findingPage?: number } = {}) {
    const nextBatchPage = options.batchPage ?? batchPage;
    const nextFindingPage = options.findingPage ?? findingPage;
    const batchParams = new URLSearchParams({ page: String(nextBatchPage), pageSize: '10' });
    if (batchSearch.trim()) batchParams.set('search', batchSearch.trim());
    if (batchStatus) batchParams.set('status', batchStatus);
    const findingParams = new URLSearchParams({ page: String(nextFindingPage), pageSize: '10' });
    if (findingSearch.trim()) findingParams.set('search', findingSearch.trim());
    if (findingStatus) findingParams.set('reviewStatus', findingStatus);
    if (findingAspect.trim()) findingParams.set('aspectCode', findingAspect.trim());
    const [batchResult, findingResult, summary, actionCenterResult] = await Promise.all([
      api<PageResponse<Batch>>('/api/v1/feedback-intelligence/batches?' + batchParams.toString()),
      api<PageResponse<Finding>>('/api/v1/feedback-intelligence/findings?' + findingParams.toString()),
      api<WorkspaceStats>('/api/v1/feedback-intelligence/overview'),
      api<ActionCenterData>('/api/v1/feedback-intelligence/action-center'),
    ]);
    setBatches(batchResult.items);
    setBatchPage(batchResult.page);
    setBatchTotalPages(batchResult.totalPages);
    setBatchTotal(batchResult.total);
    setFindings(findingResult.items);
    setFindingPage(findingResult.page);
    setFindingTotalPages(findingResult.totalPages);
    setFindingTotal(findingResult.total);
    setOverviewStats(summary);
    setActionCenter(actionCenterResult);
  }


  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    const existing = getToken();
    if (!existing) return;
    setTokenState(existing);
    api<User>('/api/v1/auth/me').then(setUser).catch(() => {
      setToken(null);
      setTokenState(null);
    });
  }, []);

  useEffect(() => {
    if (!token || !user) return;
    loadWorkspace().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : t('unableToLoadWorkspace')));
  }, [token, user]);

  const hasActiveBatches = overviewStats.activeBatches > 0 || Boolean(selectedBatch && ['queueing', 'pending', 'processing'].includes(selectedBatch.status));

  useEffect(() => {
    if (!token || !user || !hasActiveBatches) return;
    const refresh = async () => {
      try {
        await loadWorkspace();
        if (selectedBatch && ['queueing', 'pending', 'processing'].includes(selectedBatch.status)) {
          const detail = await api<BatchDetails>('/api/v1/feedback-intelligence/batches/' + selectedBatch.id + '/results');
          setSelectedBatch(detail);
        }
      } catch {
        // Keep the last successfully loaded workspace visible during transient polling errors.
      }
    };
    const timer = window.setInterval(() => { void refresh(); }, 3000);
    return () => window.clearInterval(timer);
  }, [token, user, hasActiveBatches, selectedBatch?.id, selectedBatch?.status]);

  const stats = overviewStats;
  const selectedRatingSummary = selectedBatch?.records.reduce((summary, record) => {
    if (record.ratingScore === null || record.ratingScore === undefined) return summary;
    const minimum = record.ratingScaleMin ?? 1;
    const maximum = record.ratingScaleMax ?? 5;
    if (!Number.isFinite(record.ratingScore) || maximum <= minimum) return summary;
    summary.count += 1;
    summary.normalizedTotal += ((record.ratingScore - minimum) / (maximum - minimum)) * 100;
    return summary;
  }, { count: 0, normalizedTotal: 0 }) ?? { count: 0, normalizedTotal: 0 };

  async function login(event: FormEvent) {
    event.preventDefault();
    setLoading(true); setError('');
    try {
      const result = await api<{ accessToken: string; user: User }>('/api/v1/auth/login', {
        method: 'POST', body: JSON.stringify({ email, password }),
      });
      setToken(result.accessToken);
      setTokenState(result.accessToken);
      setUser(result.user);
      setPassword('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('signInFailed'));
    } finally { setLoading(false); }
  }

  function logout() {
    setToken(null); setTokenState(null); setUser(null);
    setBatches([]); setFindings([]); setOverviewStats({ batches: 0, feedbackRecords: 0, findings: 0, pendingReview: 0, activeBatches: 0 }); setSelectedBatch(null); setSelectedFinding(null); setSelectedFollowUpAssessment(null); setSelectedProblemIdentification(null); setSelectedIntegratedAssessment(null); setIntegratedFollowUpBatchId('');
  }

  async function openBatch(batch: Batch) {
    setLoading(true); setError(''); setMessage('');
    try {
      const [detail, followUpAssessment, problemIdentification] = await Promise.all([
        api<BatchDetails>('/api/v1/feedback-intelligence/batches/' + batch.id + '/results'),
        api<FollowUpAssessment>('/api/v1/feedback-intelligence/batches/' + batch.id + '/follow-up-assessment'),
        api<ProblemIdentification>('/api/v1/feedback-intelligence/batches/' + batch.id + '/problem-identification'),
      ]);
      setSelectedBatch(detail);
      setSelectedFollowUpAssessment(followUpAssessment);
      setSelectedProblemIdentification(problemIdentification);
      setSelectedIntegratedAssessment(null);
      setIntegratedFollowUpBatchId('');
      setPage('batch-detail');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('unableToLoadBatch'));
    } finally { setLoading(false); }
  }

  async function openBatchById(batchId: number) {
    try {
      const batch = await api<Batch>('/api/v1/feedback-intelligence/batches/' + batchId);
      await openBatch(batch);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('unableToLoadBatch'));
    }
  }


  async function generateActionCenterSummary() {
    setActionCenterLoading(true);
    setError('');
    try {
      const summary = await api<ActionCenterAiSummary>('/api/v1/feedback-intelligence/action-center/summarize', { method: 'POST' });
      setActionCenterSummary(summary);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : tb('Unable to generate AI summary.', 'Tidak dapat membuat rangkuman AI.'));
    } finally {
      setActionCenterLoading(false);
    }
  }

  async function openActionCenterFinding(finding: import('@/types/action-center').ActionCenterItem) {
    await openFinding({ findingCode: finding.findingCode } as Finding);
  }

  async function openFinding(finding: Finding) {
    setSelectedFinding(null); setLoading(true); setError(''); setMessage('');
    try {
      const detail = await api<FindingDetails>('/api/v1/feedback-intelligence/findings/' + encodeURIComponent(finding.findingCode));
      setSelectedFinding(detail);
      setEditTitle(detail.issueTitle);
      setEditSummary(detail.issueSummary);
      setEditNote('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('unableToLoadFinding'));
    } finally { setLoading(false); }
  }

  async function runIntegratedAssessment() {
    if (!selectedBatch || !integratedFollowUpBatchId) return;
    setLoading(true); setError(''); setMessage('');
    try {
      const result = await api<IntegratedAssessment>(
        '/api/v1/feedback-intelligence/batches/' + selectedBatch.id
          + '/integrated-assessment/' + encodeURIComponent(integratedFollowUpBatchId),
      );
      setSelectedIntegratedAssessment(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : tb('Unable to load integrated assessment.', 'Tidak dapat memuat penilaian terintegrasi.'));
    } finally {
      setLoading(false);
    }
  }

  async function importBatch(event: FormEvent) {
    event.preventDefault();
    if (!csv) { setError(t('selectCsvFirst')); return; }
    if (csv.size > 10 * 1024 * 1024) { setError(t('csvSizeLimit')); return; }
    setLoading(true); setError(''); setMessage('');
    try {
      const form = new FormData();
      form.set('file', csv);
      if (batchTitle.trim()) form.set('title', batchTitle.trim());
      if (surveyPeriod.trim()) form.set('surveyPeriod', surveyPeriod.trim());
      if (serviceDomain.trim()) form.set('serviceDomain', serviceDomain.trim());
      form.set('source', 'csv_import');
      const result = await api<{ batchCode: string; feedbackCount: number; status: string; queueError?: string }>('/api/v1/feedback-intelligence/batches', { method: 'POST', body: form });
      setMessage(result.status === 'failed'
        ? formatTranslation(t('importedQueueError'), { count: result.feedbackCount, code: result.batchCode, error: result.queueError ?? '' })
        : formatTranslation(t('importedQueued'), { count: result.feedbackCount, code: result.batchCode }));
      setCsv(null); setBatchTitle(''); setSurveyPeriod(''); setServiceDomain('');
      await loadWorkspace({ batchPage: 1 });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('csvImportFailed'));
    } finally { setLoading(false); }
  }

  async function review(action: 'approve' | 'reject' | 'edit') {
    if (!selectedFinding) return;
    setLoading(true); setError(''); setMessage('');
    try {
      const body = action === 'edit'
        ? { action, issueTitle: editTitle, issueSummary: editSummary, note: editNote }
        : { action, note: editNote || 'Reviewed in FeedbackTrace Node.js workspace.' };
      await api('/api/v1/feedback-intelligence/findings/' + encodeURIComponent(selectedFinding.findingCode) + '/review', {
        method: 'POST', body: JSON.stringify(body),
      });
      setMessage(formatTranslation(t('findingUpdated'), {
        code: selectedFinding.findingCode,
        action: translateToken(action, language),
      }));
      setSelectedFinding(null);
      await loadWorkspace({ findingPage: 1 });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('reviewFailed'));
    } finally { setLoading(false); }
  }

  async function reviewFollowUpRelationship(
    feedbackRecordId: number,
    action: 'accept' | 'reclassify' | 'reject',
  ) {
    if (!selectedBatch) return;
    setRelationshipReviewBusyId(feedbackRecordId); setError(''); setMessage('');
    try {
      const body = action === 'reclassify'
        ? { action, relationshipType: relationshipTypeOverride, note: 'Reviewed and reclassified by staff.' }
        : { action, note: 'Reviewed by staff in FeedbackTrace.' };
      await api('/api/v1/feedback-intelligence/feedback-records/' + feedbackRecordId + '/relationship-review', {
        method: 'POST', body: JSON.stringify(body),
      });
      const detail = await api<BatchDetails>('/api/v1/feedback-intelligence/batches/' + selectedBatch.id + '/results');
      setSelectedBatch(detail);
      const assessment = await api<FollowUpAssessment>('/api/v1/feedback-intelligence/batches/' + selectedBatch.id + '/follow-up-assessment');
      setSelectedFollowUpAssessment(assessment);
      setMessage(tb('Follow-up relationship review saved.', 'Peninjauan hubungan temuan berhasil disimpan.'));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : tb('Unable to save relationship review.', 'Tidak dapat menyimpan peninjauan hubungan temuan.'));
    } finally { setRelationshipReviewBusyId(null); }
  }

  async function retryBatch(batchId: number) {
    setLoading(true); setError(''); setMessage('');
    try {
      const result = await api<{ jobId: string; alreadyQueued?: boolean }>('/api/v1/feedback-intelligence/batches/' + batchId + '/analyze', { method: 'POST' });
      setMessage(result.alreadyQueued ? t('analysisAlreadyQueued') : t('analysisRequeued'));
      await loadWorkspace();
      const detail = await api<BatchDetails>('/api/v1/feedback-intelligence/batches/' + batchId + '/results');
      setSelectedBatch(detail);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('retryQueueFailed'));
    } finally { setLoading(false); }
  }

  function deleteBatch(batch: Batch) {
    setDeleteDialogError('');
    setBatchToDelete(batch);
  }

  async function confirmDeleteBatch() {
    if (!batchToDelete) return;
    const batch = batchToDelete;
    setLoading(true); setError(''); setMessage(''); setDeleteDialogError('');
    try {
      const result = await api<{ deletedRecords: number; deletedFindings: number }>(
        '/api/v1/feedback-intelligence/batches/' + batch.id,
        { method: 'DELETE' },
      );
      if (selectedBatch?.id === batch.id) {
        setSelectedBatch(null);
        setPage('batches');
      }
      setBatchToDelete(null);
      setMessage(formatTranslation(t('deletedBatch'), {
        code: batch.batchCode,
        records: result.deletedRecords,
        findings: result.deletedFindings,
      }));
      try {
        await loadWorkspace({ batchPage: 1 });
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : t('unableToLoadWorkspace'));
      }
    } catch (reason) {
      setDeleteDialogError(reason instanceof Error ? reason.message : t('deleteFailed'));
    } finally { setLoading(false); }
  }


  if (!token || !user) {
    return <main className="login-shell">
      <section className="login-intro">
        <div className="login-brand"><span className="brand-mark"><BrandGlyph /></span><span>Feedback<strong>Trace</strong></span></div>
        <p className="eyebrow">{t('fromStudentVoices')}</p>
        <h1>{t('loginSlogan')}</h1>
        <p>{t('loginDescription')}</p>
        <div className="login-steps">
          <span><b>01</b> {t('analyzeFeedback')}</span>
          <span><b>02</b> {t('reviewEvidence')}</span>
          <span><b>03</b> {t('prioritizeAction')}</span>
        </div>
      </section>
      <form className="login-card" onSubmit={login}>
        <div className="login-card-heading"><span className="brand-mark"><BrandGlyph /></span><div><p className="eyebrow">{t('staffWorkspace')}</p><h2>{t('welcomeBack')}</h2></div></div>
        <p className="muted">{t('signInDescription')}</p>
        {error && <div className="alert error">{error}</div>}
        <label>{t('email')}<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>{t('password')}<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <button className="primary full" disabled={loading}>{loading ? t('signingIn') : t('signIn')}</button>
        <small className="muted">{t('setupStaffHint')}</small>
      </form>
    </main>;
  }

  const pageTitle = page === 'overview' ? t('dashboard')
    : page === 'forms' ? t('adaptiveForms')
    : page === 'batches' ? t('feedbackBatches')
    : page === 'findings' ? t('feedbackAnalysis')
    : t('batchDetails');

  const sentimentTotals = (actionCenter?.sentimentDistribution ?? []).reduce((totals, item) => {
    const key = item.sentiment.toLowerCase();
    if (key === 'positive' || key === 'positif') totals.positive += item.count;
    else if (key === 'neutral' || key === 'netral') totals.neutral += item.count;
    else if (key === 'negative' || key === 'negatif') totals.negative += item.count;
    else if (key === 'mixed' || key === 'campuran') totals.mixed += item.count;
    return totals;
  }, { positive: 0, neutral: 0, negative: 0, mixed: 0 });
  const sentimentTotal = sentimentTotals.positive + sentimentTotals.neutral + sentimentTotals.negative + sentimentTotals.mixed;
  const positiveEnd = sentimentTotal ? sentimentTotals.positive / sentimentTotal * 100 : 0;
  const neutralEnd = sentimentTotal ? positiveEnd + sentimentTotals.neutral / sentimentTotal * 100 : 0;
  const negativeEnd = sentimentTotal ? neutralEnd + sentimentTotals.negative / sentimentTotal * 100 : 0;
  const sentimentBackground = sentimentTotal
    ? `conic-gradient(#1689eb 0% ${positiveEnd}%, #aebdce ${positiveEnd}% ${neutralEnd}%, #f59b21 ${neutralEnd}% ${negativeEnd}%, #866ad9 ${negativeEnd}% 100%)`
    : 'conic-gradient(#d9e5f2 0% 100%)';
  const aspectCounts = (actionCenter?.topThemes ?? [])
    .map((item) => [translateToken(item.aspectCode, language), item.count] as [string, number])
    .slice(0, 4);
  const maxAspectCount = Math.max(1, ...aspectCounts.map(([, count]) => count));

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setPage('overview'); }}>
        <span className="brand-mark"><BrandGlyph /></span>
        <span><b>Feedback<span>Trace</span></b><small>{t('brandTagline')}</small></span>
      </a>
      <p className="nav-label">{t('mainMenu')}</p>
      {(['overview', 'forms', 'batches', 'findings'] as const).map((item) =>
        <button key={item} className={'nav-item ' + (page === item || (item === 'batches' && page === 'batch-detail') ? 'active' : '')}
          onClick={() => { setPage(item); setSelectedFinding(null); setSelectedBatch(null); }}>
          {item === 'forms' ? t('adaptiveForms') :
            ({ overview: t('dashboard'), batches: t('feedbackBatches'), findings: t('feedbackAnalysis') } as const)[item]}
        </button>)}

      <div className="sidebar-note"><span className="sidebar-note-dot" /><div><b>FeedbackTrace AI</b><small>{t('evidenceLedImprovement')}</small></div></div>
      <div className="sidebar-bottom"><div><b>{user.name}</b><small>{translateToken(user.role, language)}</small></div><button className="quiet" onClick={logout}>{t('signOut')}</button></div>
    </aside>
    <main className="main">
      <header className="topbar">
        <div className="breadcrumbs"><span>FeedbackTrace</span><b>/</b><strong>{pageTitle}</strong></div>
        <div className="topbar-controls"><LanguageSwitcher language={language} onChange={changeLanguage} /><div className="topbar-user"><span className="user-avatar">{user.name.slice(0, 1).toUpperCase()}</span><span className="user-label">{user.email}</span></div></div>
      </header>
      <section className="content">
        {message && <div className="alert success">{message}</div>}
        {error && <div className="alert error">{error}</div>}
        {page === 'overview' && <>
          <section className="welcome-banner">
            <div className="welcome-copy">
              <p className="eyebrow">{t('studentFeedbackIntelligence')}</p>
              <h1>{t('overviewHeadline')}</h1>
              <p>{t('overviewDescription')}</p>
              <button className="primary" onClick={() => setPage('batches')}>{t('importStudentFeedback')} <span aria-hidden="true">→</span></button>
            </div>
            <div className="welcome-visual" aria-hidden="true"><div className="welcome-orbit orbit-one" /><div className="welcome-orbit orbit-two" /><div className="welcome-bubble"><span /><span /><span /></div><div className="welcome-spark">✦</div></div>
          </section>

          <div className="overview-section-heading"><div><p className="eyebrow">{t('workspaceSnapshot')}</p><h2>{t('feedbackAtGlance')}</h2></div><span className="live-indicator">{t('liveWorkspaceData')}</span></div>
          <div className="stat-grid overview-stats">
            <Stat label={t('totalBatches')} value={stats.batches}  language={language} />
            <Stat label={t('totalFeedback')} value={stats.feedbackRecords}  language={language} />
            <Stat label={t('consolidatedFindings')} value={stats.findings}  language={language} />
            <Stat label={t('awaitingStaffReview')} value={stats.pendingReview}  language={language} />
          </div>

          <div className="analytics-grid">
            <section className="analytics-card">
              <header><div><p className="eyebrow">{t('sentimentOverview')}</p><h2>{t('studentSentiment')}</h2></div><span className="chart-context">{tb('Whole archive', 'Seluruh arsip')}</span></header>
              <div className="sentiment-layout">
                <div className="donut-chart" style={{ background: sentimentBackground }}><div className="donut-hole"><strong>{sentimentTotal.toLocaleString(language === 'id' ? 'id-ID' : 'en-US')}</strong><span>{t('mentions')}</span></div></div>
                <div className="sentiment-legend">
                  <div><i className="legend-dot positive" /><span>{t('positive')}</span><b>{sentimentTotals.positive.toLocaleString(language === 'id' ? 'id-ID' : 'en-US')}</b></div>
                  <div><i className="legend-dot neutral" /><span>{t('neutral')}</span><b>{sentimentTotals.neutral.toLocaleString(language === 'id' ? 'id-ID' : 'en-US')}</b></div>
                  <div><i className="legend-dot negative" /><span>{t('negative')}</span><b>{sentimentTotals.negative.toLocaleString(language === 'id' ? 'id-ID' : 'en-US')}</b></div>
                  <div><i className="legend-dot mixed" /><span>{tb('Mixed', 'Campuran')}</span><b>{sentimentTotals.mixed.toLocaleString(language === 'id' ? 'id-ID' : 'en-US')}</b></div>
                </div>
              </div>
              {sentimentTotal === 0 && <p className="empty-chart">{tb('No sentiment classifications yet. Check the analysis coverage above before interpreting this chart.', 'Belum ada klasifikasi sentimen. Periksa cakupan analisis sebelum membaca grafik ini.')}</p>}
              <p className="chart-footnote">{tb('Counts are calculated from all AI-classified feedback mentions across the archive, not from the current findings page.', 'Jumlah dihitung dari seluruh aspek feedback yang telah diklasifikasikan AI di semua batch, bukan hanya halaman temuan saat ini.')}</p>
            </section>
            <section className="analytics-card">
              <header><div><p className="eyebrow">{t('serviceThemes')}</p><h2>{t('mostRepresentedAspects')}</h2></div><span className="chart-context">{tb('Whole archive', 'Seluruh arsip')}</span></header>
              {aspectCounts.length ? <div className="aspect-chart">{aspectCounts.map(([label, count]) =>
                <div className="aspect-bar-row" key={label}>
                  <span title={label}>{label}</span><div className="aspect-track"><div className="aspect-bar" style={{ width: (count / maxAspectCount * 100) + '%' }} /></div><b>{count}</b>
                </div>)}</div> : <p className="empty-chart">{tb('No classified aspects are available yet. The chart will populate after feedback analysis finishes.', 'Belum ada aspek yang berhasil diklasifikasikan. Grafik akan terisi setelah analisis feedback selesai.')}</p>}
              <p className="chart-footnote">{tb('Counts represent classified aspect mentions across all imported feedback.', 'Jumlah menunjukkan aspek yang diklasifikasikan dari seluruh feedback yang diimpor.')}</p>
            </section>
          </div>

          <ActionCenterPanel data={actionCenter} summary={actionCenterSummary} loading={actionCenterLoading}
            onGenerateSummary={() => void generateActionCenterSummary()} onOpenFinding={(finding) => void openActionCenterFinding(finding)} language={language} />

          <div className="overview-section-heading workflow-heading"><div><p className="eyebrow">{t('fromFeedbackToAction')}</p><h2>{t('howItWorks')}</h2></div></div>
          <div className="workflow-grid">
            <button className="workflow-card" onClick={() => setPage('batches')}>
              <span className="workflow-number">01</span><span className="workflow-icon speech-icon">•••</span>
              <b>{t('analyzeFeedback')}</b><p>{language === 'id' ? 'AI mengidentifikasi aspek layanan, sentimen, dan alasan di balik masukan mahasiswa.' : 'AI identifies service aspects, sentiment, and the reasons behind student feedback.'}</p>
              <span className="workflow-task student-feedback-intelligence">{t('studentFeedbackIntelligenceName')}</span>
            </button>
            <button className="workflow-card" onClick={() => setPage('findings')}>
              <span className="workflow-number">02</span><span className="workflow-icon chart-icon">↗</span>
              <b>{t('prioritizeServiceIssues')}</b><p>{t('prioritizeDescription')}</p>
              <span className="workflow-task student-2-problem-identification">{t('student2ProblemIdentification')}</span>
            </button>
            <button className="workflow-card" onClick={() => setPage('forms')}>
              <span className="workflow-number">03</span><span className="workflow-icon idea-icon">✦</span>
              <b>{t('developRecommendations')}</b><p>{t('recommendationsDescription')}</p>
              <span className="workflow-task student-1-adaptive-form-generation">{t('student1AdaptiveFormGeneration')}</span>
            </button>
          </div>

          <section className="value-strip">
            <h2>{t('whyFeedbackTrace')}</h2>
            <div><b>{t('understandStudentVoices')}</b><span>{t('structuredFeedbackInsight')}</span></div>
            <div><b>{t('preserveOriginalEvidence')}</b><span>{t('traceableSourceComments')}</span></div>
            <div><b>{t('setServicePriorities')}</b><span>{t('focusImportantIssues')}</span></div>
            <div><b>{t('supportBetterDecisions')}</b><span>{t('clearImprovementDirection')}</span></div>
          </section>

          <Panel title={t('latestFeedbackBatches')}><BatchTable batches={batches.slice(0, 6)} onSelect={openBatch} onDelete={deleteBatch} language={language} /></Panel>
          <Panel title={t('recentFindings')}><FindingTable findings={findings.slice(0, 6)} onSelect={openFinding} language={language} /></Panel>
        </>}
        {page === 'batches' && <>
          <div className="page-heading"><div><p className="eyebrow">{t('studentFeedbackIntelligenceInputProcessing')}</p><h1>{t('feedbackBatches')}</h1><p className="muted">{t('uploadQueueDescription')}</p></div></div>
          <Panel title={t('importFeedbackCsv')}>
            <form className="import-form" onSubmit={importBatch}>
              <label>{t('batchTitle')}<input value={batchTitle} onChange={(e) => setBatchTitle(e.target.value)} placeholder={t('batchTitlePlaceholder')} /></label>
              <label>{tb('Survey period', 'Periode survei')}<input value={surveyPeriod} onChange={(e) => setSurveyPeriod(e.target.value)} placeholder={tb('e.g. 2026/2027 Odd Semester', 'Contoh: 2026/2027 Ganjil')} maxLength={50} /></label>
              <label>{tb('Service domain', 'Domain layanan')}<input value={serviceDomain} onChange={(e) => setServiceDomain(e.target.value)} placeholder={tb('e.g. Layanan Unit', 'Contoh: Layanan Unit')} maxLength={120} /></label>
              <label>{t('csvFile')}<input type="file" accept=".csv,text/csv" onChange={(e) => setCsv(e.target.files?.[0] ?? null)} required /></label>
              <p className="muted">{t('csvRequiredNote')} {tb('Optional CSV columns: rating_score, rating_scale_min, rating_scale_max, response_stage, form_id, respondent_group, related_finding_code. response_stage identifies initial/follow-up; form_id identifies Form 1 or Form 2A/2B/2C; respondent_group identifies the response group. For follow-up responses, related_finding_code can link the response to an approved initial finding.', 'Kolom CSV opsional: rating_score, rating_scale_min, rating_scale_max, response_stage, form_id, respondent_group, related_finding_code. response_stage menandai survei awal/lanjutan; form_id menunjukkan Form 1 atau Form 2A/2B/2C; respondent_group menunjukkan kelompok responden. Untuk respons lanjutan, related_finding_code dapat menghubungkan respons dengan temuan awal yang telah disetujui.')}</p>
              <p className="muted">{tb('Survey period and service domain are optional batch-level context. Rating descriptions depend on the scale labels used in the original questionnaire.', 'Periode survei dan domain layanan merupakan informasi tambahan untuk satu batch. Arti rating mengikuti keterangan skala pada kuesioner asli.')}</p>
              <button className="primary" disabled={loading || !csv}>{loading ? t('importing') : t('importAndQueue')}</button>
            </form>
          </Panel>
          <Panel title={t('allBatches')}>
            <div className="filter-row">
              <label>{t('search')}<input value={batchSearch} onChange={(e) => setBatchSearch(e.target.value)} placeholder={t('batchSearchPlaceholder')} /></label>
              <label>{t('status')}<select value={batchStatus} onChange={(e) => setBatchStatus(e.target.value)}><option value="">{t('allStatuses')}</option><option value="queueing">{t('queueing')}</option><option value="pending">{t('pending')}</option><option value="processing">{t('processing')}</option><option value="completed">{t('completed')}</option><option value="partially_completed">{t('partial')}</option><option value="failed">{t('failed')}</option></select></label>
              <button className="primary" disabled={loading} onClick={() => void loadWorkspace({ batchPage: 1 })}>{t('applyFilters')}</button>
            </div>
            <BatchTable batches={batches} onSelect={openBatch} onDelete={deleteBatch} language={language} />
            <Pagination page={batchPage} totalPages={batchTotalPages} total={batchTotal} onChange={(next) => void loadWorkspace({ batchPage: next })} language={language} />
          </Panel>
        </>}
        {page === 'batch-detail' && selectedBatch && <>
          <div className="page-heading">
            <div><p className="eyebrow">STUDENT 2 · {selectedBatch.batchCode}</p><h1>{selectedBatch.title || selectedBatch.batchCode}</h1><p className="muted">{t('batchStatus')}: {translateToken(selectedBatch.status, language)}{selectedBatch.surveyPeriod ? ' · ' + selectedBatch.surveyPeriod : ''}{selectedBatch.serviceDomain ? ' · ' + selectedBatch.serviceDomain : ''}</p></div>
            <div className="actions">
              {['failed', 'partially_completed'].includes(selectedBatch.status) && <button className="primary" disabled={loading} onClick={() => retryBatch(selectedBatch.id)}>{t('retryAnalysis')}</button>}
              {!['queueing', 'pending', 'processing'].includes(selectedBatch.status) && <button className="danger" disabled={loading} onClick={() => void deleteBatch(selectedBatch)}>{t('deleteBatch')}</button>}
              <button onClick={() => { setSelectedBatch(null); setPage('batches'); }}>{t('backToBatches')}</button>
            </div>
          </div>
          {selectedBatch.stats && <div className="progress-panel">
            <div className="progress-caption"><b>{t('analysisProgress')}</b><span>{selectedBatch.stats.progressPercent ?? 0}%</span></div>
            <div className="progress-track"><div className="progress-fill" style={{ width: (selectedBatch.stats.progressPercent ?? 0) + '%' }} /></div>
            <small>{selectedBatch.stats.processedFeedbacks ?? 0} / {selectedBatch.stats.totalFeedbacks ?? selectedBatch.records.length} {t('recordsProcessed')}</small>
            {selectedBatch.errorMessage && <p className="muted">{selectedBatch.errorMessage}</p>}
          </div>}
          <div className="stat-grid">
            <Stat label={t('feedbackRecords')} value={selectedBatch.records.length}  language={language} />
            <Stat label={t('consolidatedFindings')} value={selectedBatch.findings.length}  language={language} />
            <Stat label={t('analyzed')} value={selectedBatch.records.filter((record) => record.analysis?.status === 'analyzed').length} language={language} />
            <Stat label={t('failedOrSkipped')} value={selectedBatch.records.filter((record) => ['failed', 'skipped'].includes(record.analysis?.status ?? '')).length} language={language} />
            <Stat label={tb('Rated responses', 'Respons dengan rating')} value={selectedRatingSummary.count}  language={language} />
            <Stat label={tb('Avg. normalized scale position (0–100)', 'Rata-rata posisi skala ternormalisasi (0–100)')} value={selectedRatingSummary.count ? Math.round(selectedRatingSummary.normalizedTotal / selectedRatingSummary.count) : 0}  language={language} />
          </div>
          {selectedRatingSummary.count > 0 && <p className="muted">{tb('The normalized average maps each declared rating range to 0–100 for display. It is not a satisfaction percentage. The meaning and direction of each score must be read from the original questionnaire labels.', 'Rata-rata ternormalisasi memetakan setiap rentang rating ke 0–100 untuk ditampilkan. Nilai ini bukan persentase kepuasan. Arti dan arah skor harus mengikuti label pada kuesioner asli.')}</p>}
          {selectedBatch.records.some((record) => record.responseStage === 'initial' || record.formId === 'FORM-1') && batches.some((batch) => batch.id !== selectedBatch.id) && <Panel title={tb('Two-stage integrated assessment', 'Penilaian terintegrasi dua tahap')}>
            <p className="muted">{tb('Choose a separately imported Form 2 batch to compare against this initial batch. Follow-up responses must reference an approved initial finding through related_finding_code.', 'Pilih batch Form 2 yang diimpor terpisah untuk dibandingkan dengan batch awal ini. Respons lanjutan harus merujuk temuan awal yang disetujui melalui related_finding_code.')}</p>
            <div className="filter-row">
              <label>{tb('Follow-up batch', 'Batch tindak lanjut')}
                <select value={integratedFollowUpBatchId} onChange={(event) => setIntegratedFollowUpBatchId(event.target.value)}>
                  <option value="">{tb('Select a batch', 'Pilih batch')}</option>
                  {batches.filter((batch) => batch.id !== selectedBatch.id).map((batch) => <option value={String(batch.id)} key={batch.id}>{batch.batchCode} · {batch.title || batch._count.records + ' ' + t('records')}</option>)}
                </select>
              </label>
              <button className="primary" disabled={loading || !integratedFollowUpBatchId} onClick={() => void runIntegratedAssessment()}>{tb('Compare two stages', 'Bandingkan dua tahap')}</button>
            </div>
            {selectedIntegratedAssessment && <div className="feedback-detail">
              <div className="stat-grid">
                <Stat label={tb('Approved initial findings', 'Temuan awal disetujui')} value={selectedIntegratedAssessment.approvedInitialFindingCount}  language={language} />
                <Stat label={tb('Follow-up responses', 'Respons lanjutan')} value={selectedIntegratedAssessment.totalFollowUpResponses}  language={language} />
                <Stat label={tb('Linked to this initial batch', 'Terhubung ke batch awal ini')} value={selectedIntegratedAssessment.responsesLinkedToSelectedInitialBatch}  language={language} />
                {selectedIntegratedAssessment.followUpLinkCoveragePercent !== null && <Stat label={tb('Link coverage (%)', 'Cakupan tautan (%)')} value={selectedIntegratedAssessment.followUpLinkCoveragePercent}  language={language} />}
              </div>
              {selectedIntegratedAssessment.followUpLinkCoveragePercent === null && <p className="muted">{tb('Link coverage is unavailable because this follow-up batch has no responses.', 'Cakupan tautan belum dapat dihitung karena batch tindak lanjut belum memiliki respons.')}</p>}
              <p className="muted">{tb('Follow-up responses linked to other initial findings', 'Respons yang tertaut ke temuan awal lain')}: {selectedIntegratedAssessment.responsesLinkedToOtherInitialFindings} · {tb('Unlinked', 'Belum tertaut')}: {selectedIntegratedAssessment.unlinkedFollowUpResponses} · {tb('Unresolved references', 'Referensi tidak ditemukan')}: {selectedIntegratedAssessment.unresolvedFindingReferences}</p>
              {selectedIntegratedAssessment.findingsWithCriteriaButNoLinkedResponses.length > 0 && <p className="muted">{tb('Approved findings with proposed criteria but no linked follow-up responses', 'Temuan dengan kriteria tindak lanjut tetapi belum memiliki respons tertaut')}: {selectedIntegratedAssessment.findingsWithCriteriaButNoLinkedResponses.join(', ')}</p>}
              <p className="muted">{tb('Integrated relationship classifications', 'Klasifikasi hubungan terintegrasi')}: {Object.entries(selectedIntegratedAssessment.synthesis.relationshipDistribution).map(([label, count]) => `${translateToken(label, language)} ${count}`).join(' · ') || '—'} · {tb('Awaiting staff review', 'Menunggu tinjauan staf')}: {selectedIntegratedAssessment.synthesis.relationshipReviewRequiredCount} · {tb('Reviewed', 'Telah ditinjau')}: {selectedIntegratedAssessment.synthesis.relationshipReviewedCount}</p>
              <p className="muted">{tb('Groups with valid response coverage', 'Kelompok dengan cakupan respons valid')}: {selectedIntegratedAssessment.synthesis.groupsWithResponseCoverage} · {tb('Small-sample group warnings', 'Peringatan sampel kecil')}: {selectedIntegratedAssessment.synthesis.smallSampleGroupCount}</p>
              <small className="muted">{selectedIntegratedAssessment.synthesis.note}</small>
              {selectedIntegratedAssessment.comparedInitialFindings.map((item) => <article className="feedback-detail" key={item.initialFinding.findingCode}>
                <div className="evidence-heading"><b>{item.initialFinding.findingCode} · {item.initialContext.issueTitle || item.initialFinding.aspectCode}</b><span>{item.followUpResponseCount} {tb('responses', 'respons')}</span></div>
                <p className="muted">{item.initialContext.issueSummary || ''}</p>
                <p className="muted">{tb('Initial stage', 'Tahap awal')}: {item.evidenceTraceability.initialFeedbackIds.length} {tb('source comments', 'komentar sumber')} · {item.evidenceTraceability.initialEvidenceIds.length} {tb('evidence records', 'bukti')} · {tb('Follow-up stage', 'Tahap lanjutan')}: {item.evidenceTraceability.followUpFeedbackIds.length} {tb('source comments', 'komentar sumber')} · {item.evidenceTraceability.followUpEvidenceIds.length} {tb('evidence records', 'bukti')}</p>
                <p className="muted">{tb('Initial respondent groups', 'Kelompok responden awal')}: {Object.entries(item.initialContext.respondentGroupCounts).map(([group, count]) => `${translateToken(group, language)}: ${count}`).join(' · ') || '—'}</p>
                {item.initialContext.targetCriteria && <p className="muted">{tb('Follow-up target groups', 'Kelompok sasaran tindak lanjut')}: {item.initialContext.targetCriteria.targetGroups.map((group) => translateToken(group, language)).join(', ')}</p>}
                {item.initialContext.minorityViews.length > 0 && <p className="muted">{tb('Minority views retained', 'Pandangan minoritas dipertahankan')}: {item.initialContext.minorityViews.length}</p>}
                <p className="muted">{tb('Diagnostic summary', 'Ringkasan diagnosis')}: {Object.entries(item.diagnosticSummary || {}).map(([dimension, value]) => `${translateToken(dimension, language)} ${value.statedCount}/${value.statedCount + value.notStatedCount}`).join(' · ') || '—'}</p>
                {item.additionalAspects.length > 0 && <p className="muted">{tb('Additional aspects', 'Aspek tambahan')}: {item.additionalAspects.map((aspect) => `${translateToken(aspect.aspectCode, language)} (${aspect.uniqueFeedbackCount})`).join(' · ')}</p>}
              </article>)}
              <small className="muted">{selectedIntegratedAssessment.notes.join(' ')}</small>
            </div>}
          </Panel>}
          {selectedProblemIdentification && selectedProblemIdentification.totalApprovedFindings > 0 && <Panel title={tb('Problem identification and follow-up criteria', 'Identifikasi masalah dan kriteria tindak lanjut')}>
            <p className="muted">{tb('Only staff-approved findings are included. Target groups are derived from source responses and are suggestions for investigation, not contact authorization.', 'Hanya temuan yang telah disetujui staf yang ditampilkan. Kelompok sasaran diambil dari respons sumber dan merupakan saran investigasi, bukan izin untuk menghubungi responden.')}</p>
            <div className="stat-grid">
              <Stat label={tb('Approved findings', 'Temuan disetujui')} value={selectedProblemIdentification.totalApprovedFindings}  language={language} />
              <Stat label={tb('Follow-up criteria', 'Kriteria tindak lanjut')} value={selectedProblemIdentification.followUpCriteriaCount}  language={language} />
            </div>
            {selectedProblemIdentification.items.map((item) => <article className="feedback-detail" key={item.findingId}>
              <div className="evidence-heading"><b>{item.findingId} · {item.issueTitle}</b><span>{translateToken(item.findingType, language)}</span><span>{translateToken(item.status, language)}</span></div>
              <p className="muted">{item.issueSummary}</p>
              {item.targetCriteria ? <>
                <p className="muted">{tb('Suggested investigation groups', 'Kelompok investigasi yang disarankan')}: {item.targetCriteria.targetGroups.map((group) => translateToken(group, language)).join(', ')}</p>
                <p className="muted">{item.targetCriteria.rationale}</p>
                <small className="muted">{item.targetCriteria.eligibilityDescription}</small>
              </> : <p className="muted">{tb('No target criteria generated. Check respondent-group metadata or review the finding type.', 'Kriteria sasaran belum dibuat. Periksa metadata kelompok responden atau tinjau jenis temuan.')}</p>}
              <small className="muted">{tb('Source feedback', 'Masukan sumber')}: {item.sourceFeedbackIds.join(', ') || '—'} · {tb('Evidence IDs', 'ID bukti')}: {item.supportingEvidenceIds.join(', ') || '—'}</small>
            </article>)}
            <p className="muted">{selectedProblemIdentification.note}</p>
          </Panel>}
          {selectedFollowUpAssessment && selectedFollowUpAssessment.totalFollowUpResponses > 0 && <Panel title={tb('Follow-up assessment', 'Penilaian umpan balik lanjutan')}>
            <p className="muted">{tb('Responses are compared with the approved initial finding they reference. Sentiment is a descriptive signal, not proof that an issue was resolved.', 'Respons dibandingkan dengan temuan awal yang telah disetujui dan dirujuk. Sentimen merupakan sinyal deskriptif, bukan bukti bahwa masalah telah selesai.')}</p>
            {selectedFollowUpAssessment.linkedAssessments.map((assessment) => <article className="feedback-detail" key={assessment.initialFinding.findingCode}>
              <div className="evidence-heading"><b>{assessment.initialFinding.findingCode} · {assessment.initialFinding.issueTitle}</b><span>{assessment.followUpResponseCount} {tb('follow-up responses', 'respons lanjutan')}</span><span>{translateToken(assessment.observedFollowUpSignal, language)}</span></div>
              <p className="muted">{tb('Sentiment', 'Sentimen')}: {Object.entries(assessment.sentimentDistribution).map(([label, count]) => `${translateToken(label, language)} ${count}`).join(' · ')}</p>
              <p className="muted">{tb('Relationship classifications', 'Klasifikasi hubungan temuan')}: {Object.entries(assessment.relationshipDistribution).map(([label, count]) => `${translateToken(label, language)} ${count}`).join(' · ')} · {tb('Awaiting review', 'Menunggu peninjauan')}: {assessment.relationshipReviewRequiredCount} · {tb('Reviewed', 'Telah ditinjau')}: {assessment.relationshipReviewedCount}</p>
              <p className="muted">{tb('Question-aware diagnostics', 'Diagnosis berdasarkan pertanyaan')}: {Object.entries(assessment.diagnosticSummary).map(([dimension, value]) => `${translateToken(dimension, language)}: ${value.statedCount} ${tb('stated', 'disebutkan')} / ${value.notStatedCount} ${tb('not stated', 'tidak disebutkan')}`).join(' · ')}</p>
              <p className="muted">{tb('Respondent groups', 'Kelompok responden')}: {Object.entries(assessment.respondentGroupCounts).map(([group, value]) => {
                const parts = [`${translateToken(group, language)}: ${value.total} ${tb('responses', 'respons')}`];
                if (value.uniqueRespondents !== null) parts.push(`${value.uniqueRespondents} ${tb('unique respondents', 'responden unik')}`);
                if (value.sampleSizeUnavailable) parts.push(`${value.responsesWithoutRespondentId} ${tb('responses lack respondent IDs; unique count unavailable', 'respons tidak memiliki ID responden; jumlah unik tidak tersedia')}`);
                if (value.noResponses) parts.push(tb('no responses', 'tidak ada respons'));
                if (value.sampleSizeWarning) parts.push(tb('small sample', 'sampel kecil'));
                if (value.responseCoveragePercent !== null) parts.push(`${value.responseCoveragePercent}% ${tb('coverage', 'cakupan')}`);
                if (value.responseCoverageUnavailable) parts.push(`${value.responsesWithoutEligibleCount} ${tb('responses missing eligible counts; coverage unavailable', 'respons tanpa jumlah populasi; cakupan tidak tersedia')}`);
                if (value.eligibilityCountConflict) parts.push(tb('inconsistent eligibility denominators or coverage > 100%', 'jumlah populasi tidak konsisten atau cakupan > 100%'));
                const groupDiagnostics = Object.entries(value.diagnosticDimensions)
                  .filter(([, summary]) => summary.stated > 0 || summary.notStated > 0 || Object.keys(summary.values || {}).length > 0)
                  .map(([dimension, summary]) => {
                    const values = Object.entries(summary.values || {}).map(([diagnosticValue, count]) => `${diagnosticValue} (${count})`).join(', ');
                    return `${translateToken(dimension, language)}: ${summary.stated} ${tb('stated', 'disebutkan')} / ${summary.notStated} ${tb('not stated', 'tidak disebutkan')}${values ? ' — ' + values : ''}`;
                  });
                if (groupDiagnostics.length) parts.push(tb('Diagnostics', 'Diagnosis') + ': ' + groupDiagnostics.join(' | '));
                return parts.join(' · ');
              }).join(' | ')}</p>
              {assessment.additionalAspects.length > 0 && <p className="muted">{tb('Additional aspects identified', 'Aspek tambahan yang ditemukan')}: {assessment.additionalAspects.map((item) => `${translateToken(item.aspectCode, language)} (${item.uniqueFeedbackCount})`).join(' · ')}</p>}
              <small className="muted">{tb('Evidence IDs', 'ID bukti')}: {assessment.supportingEvidenceIds.join(', ') || '—'}</small>
              <p className="muted">{assessment.interpretation}</p>
            </article>)}
            {selectedFollowUpAssessment.unlinkedFollowUp.count > 0 && <p className="muted">{tb('Unlinked follow-up responses', 'Respons lanjutan yang belum terhubung')}: {selectedFollowUpAssessment.unlinkedFollowUp.count}. {tb('They remain available in the batch but are not compared against an initial finding.', 'Respons tetap tersimpan di batch, tetapi belum dibandingkan dengan temuan awal.')}</p>}
            {selectedFollowUpAssessment.unresolvedLinks.count > 0 && <p className="muted">{tb('Unresolved finding references', 'Referensi temuan yang tidak ditemukan')}: {selectedFollowUpAssessment.unresolvedLinks.count}</p>}
          </Panel>}
          <Panel title={t('originalFeedbackAndEvidence')}>
            {selectedBatch.records.map((record) => <article className="feedback-detail" key={record.id}>
              <div className="evidence-heading"><b>{record.feedbackId}{record.feedbackIdGenerated ? ' · ' + t('generated') : ''}</b><span>{record.questionId ?? t('questionNotSupplied')}</span><span className={'status ' + (record.analysis?.status ?? 'pending')}>{translateToken(record.analysis?.status ?? 'pending', language)}</span></div>
              <div className="evidence-heading">
                <span>{tb('Stage', 'Tahap')}: {record.responseStage ? translateToken(record.responseStage, language) : tb('Not supplied', 'Tidak dicantumkan')}</span>
                <span>{tb('Source form', 'Sumber formulir')}: {formLabel(record.formId, language)}</span>
                <span>{tb('Respondent group', 'Kelompok responden')}: {record.respondentGroup ? translateToken(record.respondentGroup, language) : tb('Not supplied', 'Tidak dicantumkan')}</span>
                {record.ratingScore !== null && <b>{tb('Rating score', 'Skor rating')}: {record.ratingScore} ({record.ratingScaleMin ?? 1}–{record.ratingScaleMax ?? 5})</b>}
              </div>
              {record.relatedFindingCode && <p className="muted">{tb('Related initial finding', 'Temuan awal terkait')}: {record.relatedFindingCode}</p>}
              {record.questionText && <p className="muted">{tb('Question', 'Pertanyaan')}: {record.questionText}{record.diagnosticDimension ? ` · ${tb('Diagnostic focus', 'Fokus diagnosis')}: ${translateToken(record.diagnosticDimension, language)}` : ''}</p>}
              {record.analysis?.diagnosticFindings && <div className="detail-list"><b>{tb('Follow-up diagnostic details', 'Rincian diagnosis tindak lanjut')}</b>
                {Object.entries(record.analysis.diagnosticFindings).map(([dimension, value]) => <p className="muted" key={dimension}>
                  {translateToken(dimension, language)}: {value?.status === 'stated' ? value.value : tb('Not stated', 'Tidak disebutkan')}
                  {value?.reviewRequired ? ` · ${tb('Review evidence', 'Tinjau bukti')}` : ''}
                  {value?.evidenceQuote ? ` · “${value.evidenceQuote}”` : ''}
                </p>)}
              </div>}
              {record.analysis?.findingRelationship && <div className="detail-list">
                <b>{tb('Initial-finding relationship', 'Hubungan dengan temuan awal')}: {translateToken(record.analysis.findingRelationship.type, language)}</b>
                <p className="muted">{record.analysis.findingRelationship.explanation}</p>
                {record.analysis.findingRelationship.evidenceQuote && <blockquote className="evidence-quote">“{record.analysis.findingRelationship.evidenceQuote}”</blockquote>}
                <p className="muted">{record.analysis.findingRelationship.reviewStatus
                  ? tb('Staff review: ', 'Peninjauan staf: ') + translateToken(record.analysis.findingRelationship.reviewStatus, language)
                  : tb('Staff review required.', 'Memerlukan peninjauan staf.')}</p>
                {record.analysis.relationshipReviews && record.analysis.relationshipReviews.length > 0 && <div className="detail-list">
                  <b>{tb('Relationship review history', 'Riwayat peninjauan hubungan')}</b>
                  {record.analysis.relationshipReviews.map((review) => <p className="muted" key={review.id}>
                    {new Date(review.createdAt).toLocaleString(language === 'id' ? 'id-ID' : 'en-US', { timeZone: 'Asia/Jakarta' })} · {review.reviewer?.name || tb('Staff account', 'Akun staf')} · {translateToken(review.action, language)} · {translateToken(review.previousType, language)} → {translateToken(review.newType, language)}{review.note ? ` · ${review.note}` : ''}
                  </p>)}
                </div>}
                {!record.analysis.findingRelationship.reviewStatus && <div className="actions">
                  <button className="secondary" disabled={relationshipReviewBusyId === record.id || loading} onClick={() => void reviewFollowUpRelationship(record.id, 'accept')}>{tb('Accept', 'Terima')}</button>
                  <button className="secondary" disabled={relationshipReviewBusyId === record.id || loading} onClick={() => void reviewFollowUpRelationship(record.id, 'reject')}>{tb('Mark not confirmed', 'Tandai belum terkonfirmasi')}</button>
                  <select value={relationshipTypeOverride} onChange={(event) => setRelationshipTypeOverride(event.target.value as FindingRelationship['type'])} aria-label={tb('Reclassify relationship', 'Ubah klasifikasi hubungan')}>
                    {['confirmed', 'expanded', 'contradicted', 'resolved', 'not_confirmed', 'new'].map((type) => <option key={type} value={type}>{translateToken(type, language)}</option>)}
                  </select>
                  <button className="secondary" disabled={relationshipReviewBusyId === record.id || loading} onClick={() => void reviewFollowUpRelationship(record.id, 'reclassify')}>{tb('Save reclassification', 'Simpan klasifikasi')}</button>
                </div>}
              </div>}
              <p className="source-comment">{record.commentText || t('emptyComment')}</p>
              {record.analysis?.errorMessage && <p className="muted">{record.analysis.errorMessage}</p>}
              {record.analysis?.aspectMentions.map((mention, index) => <div className="mention-detail" key={record.id + '-' + index}>
                <div className="evidence-heading"><b>{translateToken(mention.proposedAspectLabel || mention.aspectCode, language)}</b><span>{translateToken(mention.sentiment, language)}</span><span>{translateToken(mention.reasonCategory, language)}</span></div>
                <p className="muted">{mention.reasonDescription || t('noReasonDescription')}</p>
                {mention.evidence.map((item, evidenceIndex) => <blockquote className="evidence-quote" key={evidenceIndex}>
                  “{item.quote}” <small>{translateToken(item.status, language)} · {item.startChar ?? '—'}–{item.endChar ?? '—'}</small>
                </blockquote>)}
              </div>)}
            </article>)}
          </Panel>
        </>}
        {page === 'findings' && <>
          <div className="page-heading"><div><p className="eyebrow">{t('studentFeedbackIntelligenceHumanValidation')}</p><h1>{t('findingReview')}</h1><p className="muted">{t('approvedEligible')}</p></div></div>
          {selectedFinding && <Panel title={selectedFinding.findingCode}>
            <h3>{selectedFinding.issueTitle}</h3><p>{selectedFinding.issueSummary}</p>
            <p className="muted">{t('aspect')}: {translateToken(selectedFinding.aspectCode, language)} · {t('support')}: {selectedFinding.uniqueFeedbackCount} {t('feedback')} / {selectedFinding.mentionCount} {t('mentions')}</p>
            <div className="evidence-heading">{Object.entries(selectedFinding.sentimentDistribution ?? {}).map(([label, count]) => <span key={label}>{translateToken(label, language)}: {count}</span>)}</div>
            {selectedFinding.minorityViews?.length > 0 && <div className="detail-list"><b>{t('minorityViews')}</b>{selectedFinding.minorityViews.map((view, index) => <p key={index} className="muted">{view.feedback_id || t('feedbackFallback')} · {translateToken(view.sentiment || 'different_view', language)} · {view.summary || t('alternativeViewRetained')}</p>)}</div>}
            <div className="detail-list"><b>{t('supportingOriginalFeedback')}</b>
              {selectedFinding.feedbackLinks.map((link) => <article className="feedback-detail" key={link.feedbackRecord.id}>
                <div className="evidence-heading"><b>{link.feedbackRecord.feedbackId}{link.feedbackRecord.feedbackIdGenerated ? ' · generated' : ''}</b><span>{link.feedbackRecord.questionId ?? 'Question not supplied'}</span></div>
                <p className="source-comment">{link.feedbackRecord.commentText}</p>
                {link.feedbackRecord.analysis?.aspectMentions.flatMap((mention) => mention.evidence).map((item, index) =>
                  <blockquote className="evidence-quote" key={index}>“{item.quote}” <small>{translateToken(item.status, language)}</small></blockquote>)}
              </article>)}
            </div>
            {selectedFinding.reviewStatus === 'pending_review' ? <>
              <div className="import-form">
                <label>{t('editedIssueTitle')}<input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={255} /></label>
                <label>{t('editedIssueSummary')}<textarea value={editSummary} onChange={(e) => setEditSummary(e.target.value)} rows={3} maxLength={2000} /></label>
                <label>{t('staffNote')}<textarea value={editNote} onChange={(e) => setEditNote(e.target.value)} rows={2} maxLength={2000} /></label>
              </div>
              <div className="actions">
                <button className="primary" disabled={loading || !editTitle.trim() || !editSummary.trim()} onClick={() => review('edit')}>{t('saveEdits')}</button>
                <button className="primary" disabled={loading} onClick={() => review('approve')}>{t('approveFinding')}</button>
                <button className="danger" disabled={loading} onClick={() => review('reject')}>{t('rejectFinding')}</button>
                <button onClick={() => setSelectedFinding(null)}>{t('close')}</button>
              </div>
            </> : <p className="muted">{t('alreadyReviewedHistory')} {selectedFinding.reviews.map((item) => translateToken(item.action, language) + ' · ' + (item.reviewer?.name ?? 'unknown reviewer')).join(' · ') || t('noActionsRecorded')}</p>}
          </Panel>}
          <Panel title={t('consolidatedFindings')}>
            <div className="filter-row">
              <label>{t('search')}<input value={findingSearch} onChange={(e) => setFindingSearch(e.target.value)} placeholder={t('findingSearchPlaceholder')} /></label>
              <label>{t('reviewStatus')}<select value={findingStatus} onChange={(e) => setFindingStatus(e.target.value)}><option value="">{t('allStatuses')}</option><option value="pending_review">{t('pendingReview')}</option><option value="approved">{t('approved')}</option><option value="rejected">{t('rejected')}</option></select></label>
              <label>{t('aspect')}<input value={findingAspect} onChange={(e) => setFindingAspect(e.target.value)} placeholder={t('aspectPlaceholder')} /></label>
              <button className="primary" disabled={loading} onClick={() => void loadWorkspace({ findingPage: 1 })}>{t('applyFilters')}</button>
            </div>
            <FindingTable findings={findings} onSelect={openFinding} language={language} />
            <Pagination page={findingPage} totalPages={findingTotalPages} total={findingTotal} onChange={(next) => void loadWorkspace({ findingPage: next })} language={language} />
          </Panel>
        </>}
        {page === 'forms' && <FormBuilderWorkspace language={language} onOpenBatch={openBatchById} />}
      </section>
      <AppDialog
        open={Boolean(batchToDelete)}
        eyebrow={tb('PERMANENT ACTION', 'TINDAKAN PERMANEN')}
        title={t('deleteBatchDialogTitle')}
        description={formatTranslation(t('deleteBatchDialogDescription'), { code: batchToDelete?.batchCode ?? '' })}
        tone="danger"
        confirmLabel={t('deletePermanently')}
        cancelLabel={t('cancelAction')}
        busy={loading}
        onClose={() => { if (!loading) { setBatchToDelete(null); setDeleteDialogError(''); } }}
        onConfirm={() => void confirmDeleteBatch()}
      >
        <div className="app-dialog-warning">{t('deleteBatchDialogWarning')}</div>
        {deleteDialogError && <p className="alert error app-dialog-error">{deleteDialogError}</p>}
      </AppDialog>
    </main>
  </div>;
}

