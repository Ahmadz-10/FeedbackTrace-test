'use client';

import { useEffect, useMemo, useState } from 'react';
import type { AdaptiveFeedbackForm, AdaptiveFormQuestion, RespondentGroupCode } from '@feedbacktrace/contracts';
import { api } from '@/lib/api';
import { AppDialog } from '@/components/app-dialog';
import type { Language } from '@/lib/i18n';

type Finding = {
  findingId: string;
  reviewStatus: 'approved';
  aspectCode: string;
  issueTitle: string;
  issueSummary: string;
  uniqueFeedbackCount: number;
  sentimentDistribution: Record<string, number>;
};
type Distribution = {
  id: string;
  targetGroup: string | null;
  tokenSuffix: string;
  status: string;
  expiresAt: string | null;
  feedbackBatchId: number;
  responseCount: number;
  responses?: Array<{
    id: string;
    followUpContactMethod: string | null;
    followUpContact: string | null;
    followUpContactConsent: boolean;
    submittedAt: string;
  }>;
};
type FormVersion = {
  id: string;
  version: number;
  status: string;
  payload: AdaptiveFeedbackForm;
  modelId: string | null;
  promptVersion: string | null;
  createdAt: string;
  reviews?: Array<{ action: string; note: string | null; createdAt: string }>;
  distributions?: Distribution[];
};
type FormRecord = {
  id: string;
  formCode: string;
  stage: 'initial' | 'follow_up';
  serviceDomain: string;
  status: string;
  currentVersion: number;
  versions: FormVersion[];
  hasOpenedPublicLink?: boolean;
};

const INDICATORS = [
  { id: 'procedure_clarity', en: 'Procedure clarity', idLabel: 'Kejelasan prosedur' },
  { id: 'information_consistency', en: 'Information consistency', idLabel: 'Konsistensi informasi' },
  { id: 'service_speed', en: 'Service speed and waiting time', idLabel: 'Kecepatan layanan dan waktu tunggu' },
  { id: 'staff_responsiveness', en: 'Staff responsiveness', idLabel: 'Daya tanggap petugas' },
  { id: 'staff_professionalism', en: 'Staff professionalism', idLabel: 'Profesionalisme petugas' },
  { id: 'service_accessibility', en: 'Service accessibility', idLabel: 'Aksesibilitas layanan' },
  { id: 'digital_service_usability', en: 'Digital service usability', idLabel: 'Kemudahan layanan digital' },
  { id: 'requirement_clarity', en: 'Requirement clarity', idLabel: 'Kejelasan persyaratan' },
  { id: 'service_availability', en: 'Service availability', idLabel: 'Ketersediaan layanan' },
  { id: 'other', en: 'Other service experience', idLabel: 'Pengalaman layanan lainnya' },
] as const;

const GROUPS: Array<{ code: RespondentGroupCode; en: string; id: string }> = [
  { code: 'affected_students', en: 'Affected students', id: 'Mahasiswa terdampak' },
  { code: 'unaffected_users', en: 'Unaffected users', id: 'Pengguna tidak terdampak' },
  { code: 'potentially_affected_students', en: 'Potentially affected students', id: 'Mahasiswa berpotensi terdampak' },
  { code: 'previously_resolved_cases', en: 'Previously resolved cases', id: 'Kasus yang sebelumnya terselesaikan' },
];

function labelStatus(status: string, language: Language) {
  const map: Record<string, [string, string]> = {
    draft: ['Draft', 'Draf'], edited: ['Edited', 'Diedit'], approved: ['Approved', 'Disetujui'],
    published: ['Published', 'Dipublikasikan'], rejected: ['Rejected', 'Ditolak'],
    archived: ['Archived', 'Diarsipkan'], active: ['Active', 'Aktif'], closed: ['Closed', 'Ditutup'],
  };
  return map[status]?.[language === 'id' ? 1 : 0] ?? status;
}


function nextQuestionId(questions: AdaptiveFormQuestion[]): string {
  const highest = questions.reduce((max, question) => {
    const match = /^q(\d+)$/i.exec(question.questionId);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return 'Q' + (highest + 1);
}

function displayQuestionId(questionId: string): string {
  return questionId.replace(/^q(?=[0-9_-])/i, 'Q');
}

export function FormBuilderWorkspace({ language, onOpenBatch }: {
  language: Language;
  onOpenBatch?: (batchId: number) => Promise<void>;
}) {
  const id = language === 'id';
  const copy = id ? {
    eyebrow: 'MAHASISWA 1 · PEMBUATAN FORMULIR ADAPTIF',
    title: 'Formulir Umpan Balik Adaptif',
    description: 'Buat instrumen awal, tindak lanjuti temuan yang disetujui, kelola versi, dan bagikan tautan kepada responden.',
    initial: 'Formulir 1 · Survei Awal',
    followup: 'Formulir 2 · Pendalaman Adaptif',
    createInitial: 'Buat Formulir 1 dengan AI',
    createFollowup: 'Hasilkan formulir lanjutan',
    serviceDomain: 'Domain layanan',
    objective: 'Tujuan formulir',
    indicators: 'Indikator layanan yang disetujui',
    findings: 'Temuan Student 2 yang disetujui',
    groups: 'Kelompok sasaran',
    count: 'Jumlah formulir (maks. 3)',
    generate: 'Hasilkan',
    forms: 'Daftar formulir',
    version: 'Versi',
    editTitle: 'Judul formulir',
    descriptionField: 'Deskripsi',
    questions: 'Pertanyaan',
    save: 'Simpan sebagai versi baru',
    approve: 'Setujui versi',
    reject: 'Tolak versi',
    rejectDialogTitle: 'Tolak versi formulir ini?',
    rejectDialogDescription: 'Tambahkan catatan singkat agar alasan penolakan tercatat dalam riwayat peninjauan. Catatan boleh dikosongkan.',
    rejectNote: 'Catatan penolakan (opsional)',
    cancel: 'Batal',
    confirmReject: 'Tolak versi',
    publish: 'Publikasikan',
    distribute: 'Buat tautan publik',
    targetGroup: 'Kelompok untuk tautan Form 2',
    general: 'Semua responden (tautan umum)',
    links: 'Tautan distribusi',
    copyLink: 'Salin tautan',
    copied: 'Tautan disalin.',
    publicNotice: 'Responden membuka tautan melalui browser tanpa akun atau login.',
    groupNotice: 'Tautan Form 2 dibagikan khusus kepada kelompok yang dipilih. Tautan ini adalah akses berbasis tautan bersama, bukan verifikasi identitas anggota kelompok.',
    privacy: 'Nama dan NIM tidak diminta. Kontak bersifat opsional dan hanya diminta jika responden memilih metode informasi lanjutan serta menyetujui untuk dihubungi. Kontak disimpan terpisah dan tidak dikirim ke AI.',
    noForms: 'Belum ada formulir. Mulai dengan membuat Formulir 1.',
    noFindings: 'Belum ada temuan yang disetujui Student 2.',
    select: 'Pilih formulir untuk melihat detail dan mengelolanya.',
    loading: 'Memuat...',
    loadError: 'Tidak dapat memuat data formulir.',
    noSelection: 'Pilih minimal satu temuan dan satu kelompok sasaran.',
    review: 'Persetujuan staf wajib dilakukan sebelum formulir dipublikasikan.',
    analyze: 'Buka batch di Student 2',
    responseCount: 'Respons masuk',
    expiry: 'Berlaku sampai',
    status: 'Status',
    archive: 'Arsipkan',
    minimize: 'Perkecil tampilan',
    expand: 'Perbesar tampilan',
    deleteForm: 'Hapus form',
    deleteDialogTitle: 'Hapus formulir ini secara permanen?',
    deleteDialogDescription: 'Versi formulir, tautan publik, respons, dan detail kontak yang tersimpan pada formulir ini akan dihapus. Rekaman umpan balik yang telah diteruskan ke Student 2 tetap dipertahankan.',
    deleteOpenedDialogTitle: 'Konfirmasi kedua: tautan publik pernah dibuka',
    deleteOpenedDialogDescription: 'Sistem mencatat bahwa tautan publik formulir ini pernah diakses. Penghapusan akan mencabut tautan dan menghapus data respons formulir secara permanen. Pastikan Anda memang ingin melanjutkan.',
    confirmDelete: 'Hapus permanen',
    confirmDeleteAgain: 'Ya, lanjutkan penghapusan',
    deleteSuccess: 'Form berhasil dihapus.',
    textType: 'Tipe pertanyaan',
    required: 'Wajib dijawab',
    options: 'Opsi jawaban (pisahkan dengan koma)',
    mapping: 'Terhubung ke indikator/temuan',
    followupRationale: 'Alasan pendalaman',
    eligibility: 'Kriteria kelompok sasaran',
    editQuestion: 'Teks pertanyaan',
    createLinkHint: 'Publikasikan versi terlebih dahulu agar tautan dapat dibuat.',
    form1Limit: 'Hanya satu Formulir 1 umum yang aktif pada prototipe.',
    countHint: 'Setiap formulir lanjutan dibuat sebagai Form 2A, 2B, lalu 2C.',
  } : {
    eyebrow: 'STUDENT 1 · ADAPTIVE FORM GENERATION',
    title: 'Adaptive Feedback Forms',
    description: 'Create the initial instrument, follow up approved findings, manage versions, and share respondent links.',
    initial: 'Form 1 · Initial Survey',
    followup: 'Form 2 · Adaptive Follow-up',
    createInitial: 'Generate Form 1 with AI',
    createFollowup: 'Generate follow-up form(s)',
    serviceDomain: 'Service domain',
    objective: 'Form objective',
    indicators: 'Approved service indicators',
    findings: 'Approved Student 2 findings',
    groups: 'Target groups',
    count: 'Number of forms (max. 3)',
    generate: 'Generate',
    forms: 'Forms',
    version: 'Version',
    editTitle: 'Form title',
    descriptionField: 'Description',
    questions: 'Questions',
    save: 'Save as a new version',
    approve: 'Approve version',
    reject: 'Reject version',
    rejectDialogTitle: 'Reject this form version?',
    rejectDialogDescription: 'Add a short note so the reason is recorded in the review history. The note is optional.',
    rejectNote: 'Rejection note (optional)',
    cancel: 'Cancel',
    confirmReject: 'Reject version',
    publish: 'Publish',
    distribute: 'Create public link',
    targetGroup: 'Group for Form 2 link',
    general: 'All respondents (general link)',
    links: 'Distribution links',
    copyLink: 'Copy link',
    copied: 'Link copied.',
    publicNotice: 'Respondents open the link in a browser without an account or login.',
    groupNotice: 'A Form 2 link is shared with the selected target group. This is shared-link access, not individual group-membership verification.',
    privacy: 'Names and student IDs are not requested. Contact details are optional and requested only when respondents choose a follow-up contact method and consent to being contacted. Contact details are stored separately and are not sent to AI.',
    noForms: 'No forms yet. Start by generating Form 1.',
    noFindings: 'No Student 2 findings have been approved yet.',
    select: 'Select a form to view details and manage it.',
    loading: 'Loading...',
    loadError: 'Unable to load form data.',
    noSelection: 'Select at least one finding and one target group.',
    review: 'Staff approval is required before a form can be published.',
    analyze: 'Open batch in Student 2',
    responseCount: 'Responses',
    expiry: 'Expires',
    status: 'Status',
    archive: 'Archive',
    minimize: 'Minimize view',
    expand: 'Expand view',
    deleteForm: 'Delete form',
    deleteDialogTitle: 'Permanently delete this form?',
    deleteDialogDescription: 'This form’s versions, public links, responses, and stored contact details will be deleted. Feedback records already transferred to Student 2 will be preserved.',
    deleteOpenedDialogTitle: 'Second confirmation: the public link was opened',
    deleteOpenedDialogDescription: 'The system recorded that this form’s public link was accessed. Deletion will revoke the link and permanently remove the form responses. Confirm that you want to continue.',
    confirmDelete: 'Delete permanently',
    confirmDeleteAgain: 'Yes, continue deleting',
    deleteSuccess: 'Form deleted successfully.',
    textType: 'Question type',
    required: 'Required',
    options: 'Answer options (comma separated)',
    mapping: 'Linked indicator/finding',
    followupRationale: 'Reason for investigation',
    eligibility: 'Target-group eligibility criteria',
    editQuestion: 'Question text',
    createLinkHint: 'Publish a version first to create a public link.',
    form1Limit: 'Only one general Form 1 is supported in this prototype.',
    countHint: 'Follow-up forms are created as Form 2A, then 2B, then 2C.',
  };

  const [forms, setForms] = useState<FormRecord[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [selected, setSelected] = useState<FormRecord | null>(null);
  const [payload, setPayload] = useState<AdaptiveFeedbackForm | null>(null);
  const [selectedIndicators, setSelectedIndicators] = useState<string[]>(INDICATORS.map((item) => item.id));
  const [selectedFindings, setSelectedFindings] = useState<string[]>([]);
  const [selectedGroups, setSelectedGroups] = useState<RespondentGroupCode[]>(['affected_students']);
  const [distributionGroup, setDistributionGroup] = useState<RespondentGroupCode | ''>('');
  const [formCount, setFormCount] = useState(1);
  const [serviceDomain, setServiceDomain] = useState('Layanan Unit / Administrasi Akademik');
  const [objective, setObjective] = useState('Mengidentifikasi pengalaman mahasiswa saat menggunakan layanan administrasi akademik, termasuk kejelasan prosedur, waktu tunggu, aksesibilitas, dan tindak lanjut petugas.');
  const [rationale, setRationale] = useState('Menelusuri lebih lanjut kondisi, frekuensi, dampak, dan proses penyelesaian masalah yang telah disetujui staf.');
  const [eligibility, setEligibility] = useState('Mahasiswa yang menggunakan layanan terkait dan termasuk kelompok sasaran yang dipilih. Tautan dibagikan oleh staf kepada kelompok tersebut.');
  const [shareLinks, setShareLinks] = useState<Array<{ url: string; group: string | null; batchId: number; formId: string; distributionId: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [detailsCollapsed, setDetailsCollapsed] = useState(false);
  const [deleteDialogStep, setDeleteDialogStep] = useState<'closed' | 'first' | 'second'>('closed');
  const [deleteTarget, setDeleteTarget] = useState<FormRecord | null>(null);

  const latestVersion = selected?.versions[0] ?? null;
  const savedDistributions = selected?.versions.flatMap((version) => version.distributions ?? [])
    .sort((a, b) => new Date(b.expiresAt ?? 0).getTime() - new Date(a.expiresAt ?? 0).getTime()) ?? [];
  const isArchived = selected?.status === 'archived';
  const hasInitial = forms.some((form) => form.stage === 'initial' && form.status !== 'archived');

  async function reload() {
    const [nextForms, approved] = await Promise.all([
      api<FormRecord[]>('/api/v1/forms'),
      api<{ findings: Finding[] }>('/api/v1/feedback-intelligence/findings/approved-for-form-generation'),
    ]);
    setForms(nextForms);
    setFindings(approved.findings ?? []);
  }

  useEffect(() => {
    let alive = true;
    Promise.all([
      api<FormRecord[]>('/api/v1/forms'),
      api<{ findings: Finding[] }>('/api/v1/feedback-intelligence/findings/approved-for-form-generation'),
    ]).then(([nextForms, approved]) => {
      if (!alive) return;
      setForms(nextForms);
      setFindings(approved.findings ?? []);
    }).catch((reason: unknown) => {
      if (alive) setError(reason instanceof Error ? reason.message : copy.loadError);
    });
    return () => { alive = false; };
  }, []);

  async function selectForm(formId: string) {
    setLoading(true);
    setError('');
    try {
      const form = await api<FormRecord>('/api/v1/forms/' + encodeURIComponent(formId));
      setSelected(form);
      setPayload(form.versions[0]?.payload ?? null);
      setDetailsCollapsed(false);
      setDistributionGroup(form.versions[0]?.payload.targetGroups[0] ?? '');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : copy.loadError);
    } finally {
      setLoading(false);
    }
  }

  async function perform(action: () => Promise<unknown>, success: string, refreshSelection = true): Promise<boolean> {
    const selectedId = refreshSelection ? selected?.id : undefined;
    setLoading(true); setError(''); setMessage('');
    try {
      await action();
      await reload();
      if (selectedId) await selectForm(selectedId);
      setMessage(success);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : copy.loadError);
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function generateInitial() {
    await perform(async () => {
      const created = await api<FormRecord>('/api/v1/forms/generate', {
        method: 'POST',
        body: JSON.stringify({
          stage: 'initial',
          language: id ? 'id' : 'en',
          serviceDomain,
          objective,
          indicators: selectedIndicators,
          maximumQuestions: 12,
        }),
      });
      setSelected(created);
      setPayload(created.versions[0]?.payload ?? null);
    }, id ? 'Draf Formulir 1 berhasil dibuat.' : 'Form 1 draft created.', false);
  }

  async function generateFollowup() {
    if (!selectedFindings.length || !selectedGroups.length) {
      setError(copy.noSelection);
      return;
    }
    await perform(async () => {
      const result = await api<{ forms: FormRecord[] }>('/api/v1/forms/follow-ups/generate', {
        method: 'POST',
        body: JSON.stringify({
          stage: 'follow_up',
          language: id ? 'id' : 'en',
          serviceDomain,
          objective: id
            ? 'Mendalami temuan Student 2 yang telah disetujui melalui pertanyaan diagnostik yang netral dan dapat ditindaklanjuti.'
            : 'Investigate staff-approved Student 2 findings using neutral, actionable diagnostic questions.',
          indicators: [],
          maximumQuestions: 8,
          count: formCount,
          followUpCriteria: {
            findingIds: selectedFindings,
            aspectCodes: [...new Set(findings.filter((finding) => selectedFindings.includes(finding.findingId)).map((finding) => finding.aspectCode))],
            targetGroups: selectedGroups,
            rationale,
            eligibilityDescription: eligibility,
          },
        }),
      });
      const first = result.forms[0];
      if (first) {
        setSelected(first);
        setPayload(first.versions[0]?.payload ?? null);
      }
    }, id ? 'Draf formulir lanjutan berhasil dibuat.' : 'Follow-up draft(s) created.', false);
  }

  function updateQuestion(index: number, patch: Partial<AdaptiveFormQuestion>) {
    setPayload((current) => current ? ({
      ...current,
      questions: current.questions.map((question, questionIndex) => questionIndex === index ? { ...question, ...patch } : question),
    }) : current);
  }

  async function saveVersion() {
    if (!selected || !latestVersion || !payload) return;
    await perform(async () => {
      const version = await api<FormVersion>('/api/v1/forms/' + selected.id + '/versions/' + latestVersion.id, {
        method: 'PATCH',
        body: JSON.stringify({ payload }),
      });
      const fresh = await api<FormRecord>('/api/v1/forms/' + selected.id);
      setSelected(fresh);
      setPayload(fresh.versions[0]?.payload ?? version.payload);
    }, id ? 'Versi baru berhasil disimpan.' : 'New version saved.');
  }

  async function review(action: 'approve' | 'reject', note = ''): Promise<boolean> {
    if (!selected || !latestVersion) return false;
    return perform(async () => {
      await api('/api/v1/forms/' + selected.id + '/' + action, {
        method: 'POST',
        body: JSON.stringify({ versionId: latestVersion.id, ...(action === 'reject' ? { note } : {}) }),
      });
    }, action === 'approve' ? (id ? 'Formulir disetujui.' : 'Form approved.') : (id ? 'Formulir ditolak.' : 'Form rejected.'));
  }

  async function rejectVersion() {
    const saved = await review('reject', rejectNote.trim());
    if (saved) {
      setRejectDialogOpen(false);
      setRejectNote('');
    }
  }

  async function publish() {
    if (!selected || !latestVersion) return;
    await perform(async () => {
      await api('/api/v1/forms/' + selected.id + '/publish', {
        method: 'POST',
        body: JSON.stringify({ versionId: latestVersion.id }),
      });
    }, id ? 'Formulir berhasil dipublikasikan.' : 'Form published.');
  }

  async function createLink() {
    if (!selected) return;
    await perform(async () => {
      const result = await api<{ token: string; publicPath: string; distribution: { id: string }; feedbackBatch: { id: number } }>('/api/v1/forms/' + selected.id + '/distributions', {
        method: 'POST',
        body: JSON.stringify({ targetGroup: selected.stage === 'follow_up' ? distributionGroup : null, expiresInDays: 30 }),
      });
      const url = window.location.origin + result.publicPath;
      setShareLinks((current) => [{ url, group: selected.stage === 'follow_up' ? distributionGroup : null, batchId: result.feedbackBatch.id, formId: selected.id, distributionId: result.distribution.id }, ...current]);
    }, id ? 'Tautan publik berhasil dibuat.' : 'Public link created.');
  }

  async function closeDistribution(distributionId: string) {
    if (!selected) return;
    await perform(async () => {
      await api('/api/v1/forms/' + selected.id + '/distributions/' + distributionId + '/close', { method: 'POST' });
    }, id ? 'Tautan distribusi ditutup.' : 'Distribution link closed.');
  }

  async function deleteForm(form: FormRecord) {
    setLoading(true);
    setError('');
    try {
      // Refresh the form immediately before showing confirmation so link access
      // recorded after the list was loaded is not missed.
      const currentForm = await api<FormRecord>('/api/v1/forms/' + encodeURIComponent(form.id));
      setForms((current) => current.map((item) => item.id === form.id
        ? { ...item, hasOpenedPublicLink: currentForm.hasOpenedPublicLink }
        : item));
      setDeleteTarget(currentForm);
      setDeleteDialogStep('first');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : copy.loadError);
    } finally {
      setLoading(false);
    }
  }

  async function confirmDeleteForm() {
    if (!deleteTarget) return;
    setLoading(true);
    setError('');
    setMessage('');
    try {
      // Check once more at confirmation time; a public link may have been opened
      // while the dialog was visible.
      const currentForm = await api<FormRecord>('/api/v1/forms/' + encodeURIComponent(deleteTarget.id));
      setDeleteTarget(currentForm);
      if (deleteDialogStep === 'first' && currentForm.hasOpenedPublicLink) {
        setDeleteDialogStep('second');
        return;
      }

      await api('/api/v1/forms/' + encodeURIComponent(currentForm.id), { method: 'DELETE' });
      setDeleteDialogStep('closed');
      setDeleteTarget(null);
      if (selected?.id === currentForm.id) {
        setSelected(null);
        setPayload(null);
        setDetailsCollapsed(false);
      }
      setMessage(copy.deleteSuccess);
      try {
        await reload();
      } catch {
        setError(copy.loadError);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : copy.loadError);
    } finally {
      setLoading(false);
    }
  }

  function closeDeleteDialog() {
    if (loading) return;
    setDeleteDialogStep('closed');
    setDeleteTarget(null);
    setError('');
  }

  async function submitBatchToStudent2(batchId: number, distributionId?: string) {
    if (isArchived) return;
    const completed = await perform(async () => {
      const distribution = savedDistributions.find((item) => item.id === distributionId);
      if (selected?.id && distributionId && distribution?.status === 'active') {
        await api('/api/v1/forms/' + selected.id + '/distributions/' + distributionId + '/close', { method: 'POST' });
      }
      const batch = await api<{ status: string }>('/api/v1/feedback-intelligence/batches/' + batchId);
      if (!['queueing', 'processing', 'completed', 'partially_completed'].includes(batch.status)) {
        await api('/api/v1/feedback-intelligence/batches/' + batchId + '/analyze', { method: 'POST' });
      }
    }, id ? 'Batch siap dibuka di Student 2.' : 'Batch is ready to open in Student 2.');
    if (completed && onOpenBatch) await onOpenBatch(batchId);
  }

  const selectableFindings = useMemo(() => findings, [findings]);

  return <>
    <div className="page-heading">
      <div><p className="eyebrow">{copy.eyebrow}</p><h1>{copy.title}</h1><p className="muted">{copy.description}</p></div>
    </div>
    {error && <div className="alert error">{error}</div>}
    {message && <div className="alert success">{message}</div>}
    <section className="form-workspace-grid">
      <div>
        <section className="panel">
          <header><h2>{copy.initial}</h2></header>
          <div className="panel-content">
            <p className="muted">{copy.form1Limit} {copy.review}</p>
            <label className="form-workspace-field">{copy.serviceDomain}
              <input value={serviceDomain} onChange={(event) => setServiceDomain(event.target.value)} maxLength={120} />
            </label>
            <label className="form-workspace-field">{copy.objective}
              <textarea value={objective} onChange={(event) => setObjective(event.target.value)} rows={3} maxLength={2000} />
            </label>
            <div className="form-group-title">{copy.indicators}</div>
            <div className="form-choice-grid">
              {INDICATORS.map((indicator) => <label key={indicator.id} className="form-check">
                <input type="checkbox" checked={selectedIndicators.includes(indicator.id)} onChange={(event) => setSelectedIndicators((current) => event.target.checked ? [...current, indicator.id] : current.filter((value) => value !== indicator.id))} />
                <span>{id ? indicator.idLabel : indicator.en}</span>
              </label>)}
            </div>
            <button className="primary" disabled={loading || hasInitial || !selectedIndicators.length} onClick={() => void generateInitial()}>{loading ? copy.loading : copy.createInitial}</button>
          </div>
        </section>

        <section className="panel">
          <header><h2>{copy.followup}</h2></header>
          <div className="panel-content">
            <p className="muted">{copy.review} {copy.countHint}</p>
            <div className="form-group-title">{copy.findings}</div>
            {selectableFindings.length === 0 ? <p className="muted">{copy.noFindings}</p> : <div className="form-finding-list">
              {selectableFindings.map((finding) => <label className="form-check form-finding" key={finding.findingId}>
                <input type="checkbox" checked={selectedFindings.includes(finding.findingId)} onChange={(event) => setSelectedFindings((current) => event.target.checked ? [...current, finding.findingId] : current.filter((value) => value !== finding.findingId))} />
                <span><b>{finding.findingId} · {finding.issueTitle}</b><small>{finding.aspectCode} · {finding.uniqueFeedbackCount} {id ? 'masukan' : 'feedback records'}</small><small>{finding.issueSummary}</small></span>
              </label>)}
            </div>}
            <div className="form-group-title">{copy.groups}</div>
            <div className="form-choice-grid">
              {GROUPS.map((group) => <label className="form-check" key={group.code}>
                <input type="checkbox" checked={selectedGroups.includes(group.code)} onChange={(event) => setSelectedGroups((current) => event.target.checked ? [...current, group.code] : current.filter((value) => value !== group.code))} />
                <span>{id ? group.id : group.en}</span>
              </label>)}
            </div>
            <div className="form-field-grid">
              <label className="form-workspace-field">{copy.count}
                <select value={formCount} onChange={(event) => setFormCount(Number(event.target.value))}>
                  <option value={1}>1</option><option value={2}>2</option><option value={3}>3</option>
                </select>
              </label>
            </div>
            <label className="form-workspace-field">{copy.followupRationale}
              <textarea value={rationale} onChange={(event) => setRationale(event.target.value)} rows={2} />
            </label>
            <label className="form-workspace-field">{copy.eligibility}
              <textarea value={eligibility} onChange={(event) => setEligibility(event.target.value)} rows={2} />
            </label>
            <button className="primary" disabled={loading || !selectableFindings.length} onClick={() => void generateFollowup()}>{loading ? copy.loading : copy.generate}</button>
          </div>
        </section>
      </div>

      <section className="panel">
        <header><h2>{copy.forms}</h2></header>
        <div className="panel-content">
          {forms.length === 0 ? <p className="muted">{copy.noForms}</p> : <div className="form-record-list">
            {forms.map((form) => <div className="form-record-item" key={form.id}>
              <button className={'form-record-card' + (selected?.id === form.id ? ' selected' : '')} type="button" onClick={() => void selectForm(form.id)}>
                <span className="form-record-top"><b>{form.stage === 'initial' ? 'FORM 1' : form.versions[0]?.payload.formId}</b><span className={'status ' + form.status}>{labelStatus(form.status, language)}</span></span>
                <strong>{form.versions[0]?.payload.title ?? form.formCode}</strong>
                <small>{form.serviceDomain} · {copy.version} {form.currentVersion}</small>
              </button>
              <button type="button" className="form-record-delete" disabled={loading} onClick={() => void deleteForm(form)}>{copy.deleteForm}</button>
            </div>)}
          </div>}
        </div>
      </section>
    </section>

    {selected && payload && latestVersion && <>
      <section className="panel">
        <header className="form-editor-header">
          <div><h2>{payload.formId} · {payload.stage === 'initial' ? copy.initial : copy.followup}</h2><p className="muted">{copy.version} {latestVersion.version} · <span className={'status ' + latestVersion.status}>{labelStatus(latestVersion.status, language)}</span> · {latestVersion.modelId ?? 'manual'}</p></div>
          <div className="form-editor-header-actions">
            <span className="status">{copy.status}: {labelStatus(selected.status, language)}</span>
            <button type="button" className="form-button-secondary" disabled={loading} onClick={() => setDetailsCollapsed((current) => !current)}>{detailsCollapsed ? copy.expand : copy.minimize}</button>
          </div>
        </header>
        {!detailsCollapsed && <div className="panel-content">
          <label className="form-workspace-field">{copy.editTitle}
            <input disabled={isArchived} value={payload.title} onChange={(event) => setPayload({ ...payload, title: event.target.value })} maxLength={255} />
          </label>
          <label className="form-workspace-field">{copy.descriptionField}
            <textarea disabled={isArchived} value={payload.description} onChange={(event) => setPayload({ ...payload, description: event.target.value })} rows={2} maxLength={2000} />
          </label>
          <div className="form-group-title">{copy.questions}</div>
          <div className="form-action-row form-question-add-row"><button type="button" className="secondary form-add-question-button" disabled={isArchived} onClick={() => setPayload({ ...payload, questions: [...payload.questions, {
            questionId: nextQuestionId(payload.questions),
            prompt: id ? 'Pertanyaan baru' : 'New question',
            questionType: 'long_text',
            required: true,
            options: [],
            relatedFindingIds: payload.stage === 'follow_up' ? payload.relatedFindingIds.slice(0, 1) : [],
            indicatorIds: payload.stage === 'initial' ? payload.questions[0]?.indicatorIds ?? [] : [],
            diagnosticPurpose: payload.stage === 'follow_up' ? 'Staff-defined diagnostic question.' : undefined,
          }] })}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>
            {id ? 'Tambah pertanyaan' : 'Add question'}
          </button></div>
          <div className="form-question-list">
            {payload.questions.map((question, index) => <article className="form-question-card" key={question.questionId}>
              <div className="form-question-top"><b>{index + 1}. {displayQuestionId(question.questionId)}</b><span className="status">{question.questionType}</span></div>
              <label className="form-workspace-field">{copy.editQuestion}
                <textarea disabled={isArchived} value={question.prompt} onChange={(event) => updateQuestion(index, { prompt: event.target.value })} rows={2} />
              </label>
              <div className="form-field-grid">
                <label className="form-workspace-field">{copy.textType}
                  <select disabled={isArchived} value={question.questionType} onChange={(event) => updateQuestion(index, { questionType: event.target.value as AdaptiveFormQuestion['questionType'], options: ['single_choice', 'multiple_choice'].includes(event.target.value) ? question.options : [] })}>
                    <option value="rating">Rating</option><option value="single_choice">Single choice</option><option value="multiple_choice">Multiple choice</option><option value="short_text">Short text</option><option value="long_text">Long text</option>
                  </select>
                </label>
                <label className="form-check form-required"><input type="checkbox" disabled={isArchived} checked={question.required} onChange={(event) => updateQuestion(index, { required: event.target.checked })} /><span>{copy.required}</span></label>
              </div>
              {['single_choice', 'multiple_choice'].includes(question.questionType) && <label className="form-workspace-field">{copy.options}
                <input disabled={isArchived} value={question.options.join(', ')} onChange={(event) => updateQuestion(index, { options: event.target.value.split(',').map((option) => option.trim()).filter(Boolean) })} />
              </label>}
              {payload.stage === 'initial'
                ? <label className="form-workspace-field">{id ? 'ID indikator (pisahkan dengan koma)' : 'Indicator IDs (comma separated)'}<input disabled={isArchived} value={question.indicatorIds.join(', ')} onChange={(event) => updateQuestion(index, { indicatorIds: event.target.value.split(',').map((value) => value.trim()).filter(Boolean) })} /></label>
                : <label className="form-workspace-field">{id ? 'ID temuan terkait (pisahkan dengan koma)' : 'Related finding IDs (comma separated)'}<input disabled={isArchived} value={question.relatedFindingIds.join(', ')} onChange={(event) => updateQuestion(index, { relatedFindingIds: event.target.value.split(',').map((value) => value.trim()).filter(Boolean) })} /></label>}
              <div className="form-action-row form-question-actions">
                <button type="button" className="secondary form-question-action" disabled={isArchived || index === 0} aria-label={id ? 'Pindahkan pertanyaan ke atas' : 'Move question up'} title={id ? 'Pindahkan ke atas' : 'Move up'} onClick={() => setPayload({ ...payload, questions: payload.questions.map((item, itemIndex, items) => itemIndex === index - 1 ? items[index] : itemIndex === index ? items[index - 1] : item) })}>
                  <span className="form-question-action-icon" aria-hidden="true">↑</span>
                  {id ? 'Naikkan' : 'Move up'}
                </button>
                <button type="button" className="secondary form-question-action" disabled={isArchived || index === payload.questions.length - 1} aria-label={id ? 'Pindahkan pertanyaan ke bawah' : 'Move question down'} title={id ? 'Pindahkan ke bawah' : 'Move down'} onClick={() => setPayload({ ...payload, questions: payload.questions.map((item, itemIndex, items) => itemIndex === index + 1 ? items[index] : itemIndex === index ? items[index + 1] : item) })}>
                  <span className="form-question-action-icon" aria-hidden="true">↓</span>
                  {id ? 'Turunkan' : 'Move down'}
                </button>
                <button type="button" className="secondary form-question-action form-question-delete" disabled={isArchived || payload.questions.length <= 1} aria-label={id ? 'Hapus pertanyaan' : 'Delete question'} onClick={() => setPayload({ ...payload, questions: payload.questions.filter((_, itemIndex) => itemIndex !== index) })}>
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 6h11m-9.5 0 .6 10h5.8L13 6M8 6V4.5h4V6m-3 2.5v5m2-5v5" /></svg>
                  {id ? 'Hapus' : 'Remove'}
                </button>
              </div>
              {question.diagnosticPurpose && <small className="muted">{question.diagnosticPurpose}</small>}
            </article>)}
          </div>
          {isArchived && <div className="form-archived-notice">{id ? 'Formulir ini telah diarsipkan dan bersifat hanya-baca. Buat Formulir 1 baru untuk siklus survei berikutnya.' : 'This form is archived and read-only. Generate a new Form 1 for the next survey cycle.'}</div>}
          <p className="muted">{copy.review}</p>
          {latestVersion.reviews && latestVersion.reviews.length > 0 && <div className="form-review-history">
            <b>{id ? 'Riwayat peninjauan' : 'Review history'}</b>
            {latestVersion.reviews.map((review, index) => <small key={index}>{review.action} · {new Date(review.createdAt).toLocaleString(id ? 'id-ID' : 'en-US')}{review.note ? ' · ' + review.note : ''}</small>)}
          </div>}
          <div className="form-action-row form-review-actions">
            <button className="primary" disabled={loading || isArchived} onClick={() => void saveVersion()}>{copy.save}</button>
            <button className="primary" disabled={loading || isArchived || !['draft', 'edited'].includes(latestVersion.status)} onClick={() => void review('approve')}>{copy.approve}</button>
            <button className="danger" disabled={loading || isArchived || !['draft', 'edited'].includes(latestVersion.status)} onClick={() => { setError(''); setRejectNote(''); setRejectDialogOpen(true); }}>{copy.reject}</button>
            <button className="primary" disabled={loading || isArchived || latestVersion.status !== 'approved'} onClick={() => void publish()}>{copy.publish}</button>
            <button className="danger" disabled={loading || isArchived} onClick={() => void perform(() => api('/api/v1/forms/' + selected.id + '/archive', { method: 'POST' }), id ? 'Formulir diarsipkan.' : 'Form archived.')}>{copy.archive}</button>
          </div>
        </div>}
      </section>

      {!detailsCollapsed && <section className="panel">
        <header><h2>{copy.links}</h2></header>
        <div className="panel-content">
          <p className="muted">{copy.publicNotice}</p>
          {selected.stage === 'follow_up' && <>
            <p className="muted">{copy.groupNotice}</p>
            <label className="form-workspace-field">{copy.targetGroup}
              <select value={distributionGroup} onChange={(event) => setDistributionGroup(event.target.value as RespondentGroupCode | '')}>
                <option value="">—</option>
                {payload.targetGroups.map((group) => <option value={group} key={group}>{GROUPS.find((item) => item.code === group)?.[id ? 'id' : 'en'] ?? group}</option>)}
              </select>
            </label>
          </>}
          <p className="muted">{copy.privacy}</p>
          <button className="primary form-distribute-button" disabled={loading || isArchived || selected.status !== 'published' || latestVersion.status !== 'published' || (selected.stage === 'follow_up' && !distributionGroup)} onClick={() => void createLink()}>{copy.distribute}</button>
          {selected.status !== 'published' && <p className="muted">{copy.createLinkHint}</p>}
          {shareLinks.filter((link) => link.formId === selected.id).map((link) => <div className="form-link-card" key={link.url}>
            <b>{link.group ? (GROUPS.find((item) => item.code === link.group)?.[id ? 'id' : 'en'] ?? link.group) : copy.general}</b>
            <a className="form-public-link" href={link.url} target="_blank" rel="noreferrer">{link.url}</a>
            <div className="form-distribution-actions">
              <a className="form-button-secondary" href={link.url} target="_blank" rel="noreferrer">{id ? 'Buka tautan' : 'Open link'}</a>
              <button type="button" className="form-button-secondary" onClick={() => void navigator.clipboard.writeText(link.url).then(() => setMessage(copy.copied))}>{copy.copyLink}</button>
            </div>
          </div>)}
          {savedDistributions.map((distribution) => <div className="form-link-card" key={distribution.id}>
            <b>{distribution.targetGroup ? (GROUPS.find((item) => item.code === distribution.targetGroup)?.[id ? 'id' : 'en'] ?? distribution.targetGroup) : copy.general}</b>
            <span className={'status ' + distribution.status}>{labelStatus(distribution.status, language)} · {distribution.responseCount} {copy.responseCount.toLowerCase()}</span>
            <small>{copy.expiry}: {distribution.expiresAt ? new Date(distribution.expiresAt).toLocaleString(id ? 'id-ID' : 'en-US') : '—'} · Token …{distribution.tokenSuffix}</small>
            {distribution.responses && distribution.responses.length > 0 && <div className="form-contact-list">
              <b>{id ? 'Kontak yang menyetujui informasi lanjutan' : 'Respondents who consented to follow-up contact'}</b>
              {distribution.responses.map((response) => <div className="form-contact-row" key={response.id}>
                <span><b>{response.followUpContactMethod}</b><small>{new Date(response.submittedAt).toLocaleString(id ? 'id-ID' : 'en-US')}</small></span>
                <strong>{response.followUpContact}</strong>
              </div>)}
              <small>{id ? 'Informasi kontak hanya ditampilkan kepada staf dan tidak dikirim ke AI.' : 'Contact details are only shown to staff and are never sent to AI.'}</small>
            </div>}
            <div className="form-distribution-actions">
              <button type="button" className="form-button-secondary" disabled={isArchived || distribution.status !== 'active'} onClick={() => void closeDistribution(distribution.id)}>{id ? 'Tutup tautan' : 'Close link'}</button>
              <button type="button" className="form-button-primary" disabled={distribution.responseCount === 0} onClick={() => void submitBatchToStudent2(distribution.feedbackBatchId, distribution.id)}>{copy.analyze} · #{distribution.feedbackBatchId}</button>
            </div>
          </div>)}
        </div>
      </section>}
    </>}
    {!selected && <section className="panel"><div className="panel-content"><p className="muted">{copy.select}</p></div></section>}
    <AppDialog
      open={rejectDialogOpen}
      eyebrow={id ? 'TINJAUAN FORMULIR' : 'FORM REVIEW'}
      title={copy.rejectDialogTitle}
      description={copy.rejectDialogDescription}
      tone="danger"
      confirmLabel={copy.confirmReject}
      cancelLabel={copy.cancel}
      busy={loading}
      onClose={() => { if (!loading) { setRejectDialogOpen(false); setRejectNote(''); setError(''); } }}
      onConfirm={() => void rejectVersion()}
    >
      {error && <p className="alert error app-dialog-error">{error}</p>}
      <label className="form-workspace-field app-dialog-field">{copy.rejectNote}
        <textarea value={rejectNote} onChange={(event) => setRejectNote(event.target.value)} rows={3} maxLength={1000} />
      </label>
    </AppDialog>
    <AppDialog
      open={deleteDialogStep !== 'closed'}
      eyebrow={id ? 'PENGELOLAAN FORMULIR' : 'FORM MANAGEMENT'}
      title={deleteDialogStep === 'second' ? copy.deleteOpenedDialogTitle : copy.deleteDialogTitle}
      description={deleteDialogStep === 'second' ? copy.deleteOpenedDialogDescription : copy.deleteDialogDescription}
      tone="danger"
      confirmLabel={deleteDialogStep === 'second' ? copy.confirmDeleteAgain : copy.confirmDelete}
      cancelLabel={copy.cancel}
      busy={loading}
      onClose={closeDeleteDialog}
      onConfirm={() => void confirmDeleteForm()}
    >
      {deleteTarget && <p className="app-dialog-field"><strong>{deleteTarget.versions[0]?.payload.title ?? deleteTarget.formCode}</strong></p>}
      {error && <p className="alert error app-dialog-error">{error}</p>}
    </AppDialog>
  </>;
}
