'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'next/navigation';
import {
  isContactPreferenceQuestion,
  isNoContactOption,
  isOtherOptionLabel,
} from '@feedbacktrace/contracts';
import { api } from '@/lib/api';

type PublicQuestion = {
  questionId: string;
  prompt: string;
  questionType: 'single_choice' | 'multiple_choice' | 'rating' | 'short_text' | 'long_text';
  required: boolean;
  options: string[];
};
type AdditionalDetail = {
  otherText?: string;
  contactValue?: string;
  consentToContact?: boolean;
};
type PublicForm = {
  title: string;
  description: string;
  stage: 'initial' | 'follow_up';
  formId: string;
  language?: 'id' | 'en';
  targetGroup: string | null;
  questions: PublicQuestion[];
};

export default function PublicSurveyPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [form, setForm] = useState<PublicForm | null>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [additionalDetails, setAdditionalDetails] = useState<Record<string, AdditionalDetail>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const isIndonesian = (form?.language ?? 'id') === 'id';
  const copy = isIndonesian ? {
    loading: 'Memuat formulir...',
    unavailable: 'Formulir tidak tersedia',
    invalidLink: 'Tautan ini tidak valid, sudah ditutup, atau telah kedaluwarsa.',
    initial: 'SURVEI AWAL · FORM 1',
    followUp: 'SURVEI LANJUTAN',
    thanksEyebrow: 'RESPONS TERCATAT',
    thanksTitle: 'Terima kasih atas masukan Anda.',
    thanksBody: 'Respons telah berhasil disimpan dan akan digunakan untuk proses evaluasi layanan. Anda dapat menutup halaman ini.',
    privacy: 'Survei ini tidak meminta nama atau NIM. Kontak hanya diminta secara opsional apabila Anda memilih metode untuk menerima informasi lanjutan dan menyetujui untuk dihubungi. Informasi kontak disimpan terpisah dan tidak dikirim ke AI.',
    requiredMark: '* Wajib dijawab',
    ratingHint: '1 = Sangat tidak puas · 5 = Sangat puas',
    shortPlaceholder: 'Tulis jawaban Anda...',
    longPlaceholder: 'Ceritakan pengalaman Anda secara lebih rinci...',
    otherLabel: 'Mohon jelaskan pilihan lainnya',
    otherPlaceholder: 'Tulis jawaban lainnya...',
    contactLabel: 'Kontak untuk menerima informasi lanjutan',
    emailPlaceholder: 'Masukkan alamat email Anda',
    phonePlaceholder: 'Masukkan nomor WhatsApp atau telepon Anda',
    consent: 'Saya setuju dihubungi melalui metode dan kontak yang saya berikan.',
    eligibilityTitle: 'Survei ini hanya ditujukan bagi responden yang pernah menggunakan layanan terkait.',
    eligibilityBody: 'Berdasarkan jawaban Anda, Anda tidak perlu melanjutkan pengisian formulir ini.',
    validationOther: 'Mohon jelaskan pilihan Lainnya.',
    validationContact: 'Masukkan kontak dan setujui untuk dihubungi, atau pilih tidak perlu dihubungi.',
    submit: 'Kirim jawaban',
    submitting: 'Mengirim...',
    footer: 'FeedbackTrace · Listen, Understand, Improve',
  } : {
    loading: 'Loading survey...',
    unavailable: 'Survey unavailable',
    invalidLink: 'This link is invalid, closed, or expired.',
    initial: 'INITIAL SURVEY · FORM 1',
    followUp: 'FOLLOW-UP SURVEY',
    thanksEyebrow: 'RESPONSE RECORDED',
    thanksTitle: 'Thank you for your feedback.',
    thanksBody: 'Your response has been saved and will be used to evaluate the service. You may close this page.',
    privacy: 'This survey does not ask for your name or student ID. Contact details are optional and requested only if you choose a follow-up contact method and consent to being contacted. Contact details are stored separately and are not sent to AI.',
    requiredMark: '* Required questions',
    ratingHint: '1 = Very dissatisfied · 5 = Very satisfied',
    shortPlaceholder: 'Write your answer...',
    longPlaceholder: 'Describe your experience in more detail...',
    otherLabel: 'Please specify your other answer',
    otherPlaceholder: 'Enter your other answer...',
    contactLabel: 'Contact details for follow-up information',
    emailPlaceholder: 'Enter your email address',
    phonePlaceholder: 'Enter your WhatsApp or phone number',
    consent: 'I agree to be contacted using the method and contact details I provided.',
    eligibilityTitle: 'This survey is only for respondents who have used the relevant service.',
    eligibilityBody: 'Based on your answer, you do not need to continue with this survey.',
    validationOther: 'Please specify your Other answer.',
    validationContact: 'Enter your contact details and consent to being contacted, or choose not to receive follow-up contact.',
    submit: 'Submit response',
    submitting: 'Submitting...',
    footer: 'FeedbackTrace · Listen, Understand, Improve',
  };

  useEffect(() => {
    let active = true;
    api<PublicForm>('/api/v1/public/forms/' + encodeURIComponent(token))
      .then((result) => { if (active) setForm(result); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Survey link unavailable.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  function setAnswer(questionId: string, value: unknown) {
    const question = form?.questions.find((item) => item.questionId === questionId);
    const selected = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : typeof value === 'string' ? [value] : [];
    const hasOther = selected.some(isOtherOptionLabel);
    const isContactQuestion = question ? isContactPreferenceQuestion(question.prompt, question.options, question.questionId) : false;
    const hasNoContact = isContactQuestion && selected.some(isNoContactOption);
    setAnswers((current) => ({ ...current, [questionId]: value }));
    setAdditionalDetails((current) => {
      const existing = { ...current[questionId] };
      if (!hasOther) delete existing.otherText;
      if (hasNoContact) {
        delete existing.contactValue;
        delete existing.consentToContact;
      }
      const next = { ...current };
      if (Object.keys(existing).length) next[questionId] = existing;
      else delete next[questionId];
      return next;
    });
    setError('');
  }

  function setDetail(questionId: string, patch: Partial<AdditionalDetail>) {
    setAdditionalDetails((current) => ({
      ...current,
      [questionId]: { ...current[questionId], ...patch },
    }));
    setError('');
  }

  const eligibilityQuestion = form?.questions.find((question) => question.questionId === 'service_use_check');
  const notEligible = Boolean(
    eligibilityQuestion &&
    answers[eligibilityQuestion.questionId] !== undefined &&
    answers[eligibilityQuestion.questionId] !== eligibilityQuestion.options[0],
  );

  function selectedOptions(question: PublicQuestion): string[] {
    const value = answers[question.questionId];
    if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
    return typeof value === 'string' ? [value] : [];
  }

  function requiresContact(question: PublicQuestion): boolean {
    if (!isContactPreferenceQuestion(question.prompt, question.options, question.questionId)) return false;
    const method = answers[question.questionId];
    return typeof method === 'string' && !isNoContactOption(method);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || notEligible) return;

    for (const question of form.questions) {
      const selected = selectedOptions(question);
      const hasOther = selected.some(isOtherOptionLabel);
      if (hasOther && !additionalDetails[question.questionId]?.otherText?.trim()) {
        setError(copy.validationOther);
        document.getElementById('other-' + question.questionId)?.focus();
        return;
      }
      if (requiresContact(question)) {
        const detail = additionalDetails[question.questionId];
        if (!detail?.contactValue?.trim() || detail.consentToContact !== true) {
          setError(copy.validationContact);
          document.getElementById('contact-' + question.questionId)?.focus();
          return;
        }
      }
    }

    setSubmitting(true);
    setError('');
    try {
      await api('/api/v1/public/forms/' + encodeURIComponent(token) + '/responses', {
        method: 'POST',
        body: JSON.stringify({ answers, additionalDetails }),
      });
      setSubmitted(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Your response could not be submitted. Check the required fields and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const groupLabel: Record<string, string> = {
    affected_students: isIndonesian ? 'Mahasiswa terdampak' : 'Affected students',
    unaffected_users: isIndonesian ? 'Pengguna tidak terdampak' : 'Unaffected users',
    potentially_affected_students: isIndonesian ? 'Mahasiswa berpotensi terdampak' : 'Potentially affected students',
    previously_resolved_cases: isIndonesian ? 'Kasus yang sebelumnya terselesaikan' : 'Previously resolved cases',
  };

  return <main className="public-form-shell">
    <div className="public-form-brand">
      <span className="brand-mark">F</span>
      <div><b>Feedback<span>Trace</span></b><small>STUDENT FEEDBACK · QUALITY ASSURANCE</small></div>
    </div>
    <section className="public-form-card">
      {loading ? <div className="public-form-loading"><span className="public-loading-spinner" /><p>{copy.loading}</p></div> : submitted ? <>
        <div className="public-form-success">✓</div>
        <p className="eyebrow">{copy.thanksEyebrow}</p>
        <h1>{copy.thanksTitle}</h1>
        <p className="public-form-description">{copy.thanksBody}</p>
      </> : !form ? <>
        <p className="eyebrow">FEEDBACKTRACE</p>
        <h1>{copy.unavailable}</h1>
        <p className="public-form-description">{error || copy.invalidLink}</p>
      </> : <>
        <div className="public-form-topline">
          <p className="eyebrow">{form.stage === 'initial' ? copy.initial : copy.followUp + ' · ' + form.formId}</p>
          <span className="public-form-chip">{form.stage === 'initial' ? 'FORM 1' : form.formId}</span>
        </div>
        <h1>{form.title}</h1>
        <p className="public-form-description">{form.description}</p>
        {form.targetGroup && <div className="public-form-group">{groupLabel[form.targetGroup] ?? form.targetGroup}</div>}
        <div className="public-form-privacy">
          <span className="public-privacy-icon" aria-hidden="true">i</span>
          <p>{copy.privacy}</p>
        </div>
        {error && <div className="alert error public-form-error" role="alert">{error}</div>}
        <form className="public-survey-form" onSubmit={(event) => void submit(event)} noValidate>
          {form.questions.map((question, index) => {
            const selected = selectedOptions(question);
            const hasOther = selected.some(isOtherOptionLabel);
            const contactQuestion = isContactPreferenceQuestion(question.prompt, question.options, question.questionId);
            const showContact = requiresContact(question);
            const method = typeof answers[question.questionId] === 'string' ? String(answers[question.questionId]) : '';
            const isEmail = /e-?mail/i.test(method);
            const isEligibility = question.questionId === 'service_use_check';

            return <fieldset className="public-question-card" key={question.questionId}>
              <legend>
                <span className="public-question-number">{String(index + 1).padStart(2, '0')}</span>
                <span className="public-question-prompt">{question.prompt}{question.required && <span className="public-required"> *</span>}</span>
              </legend>

              {question.questionType === 'rating' && <div className="public-rating-options">
                <div className="public-rating-scale">
                  {[1, 2, 3, 4, 5].map((value) => <label className={answers[question.questionId] === value ? 'selected' : ''} key={value}>
                    <input type="radio" name={question.questionId} value={value} checked={answers[question.questionId] === value} onChange={() => setAnswer(question.questionId, value)} />
                    <span>{value}</span>
                  </label>)}
                </div>
                <small>{copy.ratingHint}</small>
              </div>}

              {question.questionType === 'single_choice' && <div className="public-choice-options">
                {question.options.map((option) => <label className={answers[question.questionId] === option ? 'public-choice-option selected' : 'public-choice-option'} key={option}>
                  <input type="radio" name={question.questionId} value={option} checked={answers[question.questionId] === option} onChange={() => setAnswer(question.questionId, option)} />
                  <span className="public-option-mark" aria-hidden="true" />
                  <span className="public-option-text">{option}</span>
                </label>)}
              </div>}

              {question.questionType === 'multiple_choice' && <div className="public-choice-options">
                {question.options.map((option) => {
                  const values = Array.isArray(answers[question.questionId]) ? answers[question.questionId] as string[] : [];
                  const checked = values.includes(option);
                  return <label className={checked ? 'public-choice-option selected multiple' : 'public-choice-option multiple'} key={option}>
                    <input type="checkbox" checked={checked} onChange={(event) => setAnswer(question.questionId, event.target.checked ? [...values, option] : values.filter((value) => value !== option))} />
                    <span className="public-option-mark" aria-hidden="true" />
                    <span className="public-option-text">{option}</span>
                  </label>;
                })}
              </div>}

              {question.questionType === 'short_text' && <input className="public-text-input" maxLength={500} value={String(answers[question.questionId] ?? '')} onChange={(event) => setAnswer(question.questionId, event.target.value)} placeholder={copy.shortPlaceholder} />}
              {question.questionType === 'long_text' && <textarea className="public-text-input" rows={4} maxLength={5000} value={String(answers[question.questionId] ?? '')} onChange={(event) => setAnswer(question.questionId, event.target.value)} placeholder={copy.longPlaceholder} />}

              {hasOther && <label className="public-conditional-field" htmlFor={'other-' + question.questionId}>
                <span>{copy.otherLabel} <b>*</b></span>
                <textarea id={'other-' + question.questionId} rows={3} maxLength={1000} value={additionalDetails[question.questionId]?.otherText ?? ''} onChange={(event) => setDetail(question.questionId, { otherText: event.target.value })} placeholder={copy.otherPlaceholder} />
              </label>}

              {showContact && <div className="public-contact-panel">
                <label className="public-conditional-field" htmlFor={'contact-' + question.questionId}>
                  <span>{copy.contactLabel} <b>*</b></span>
                  <input
                    id={'contact-' + question.questionId}
                    className="public-text-input"
                    type={isEmail ? 'email' : 'text'}
                    autoComplete={isEmail ? 'email' : 'tel'}
                    maxLength={255}
                    value={additionalDetails[question.questionId]?.contactValue ?? ''}
                    onChange={(event) => setDetail(question.questionId, { contactValue: event.target.value })}
                    placeholder={isEmail ? copy.emailPlaceholder : copy.phonePlaceholder}
                    required
                  />
                </label>
                <label className="public-consent-option">
                  <input type="checkbox" checked={additionalDetails[question.questionId]?.consentToContact === true} onChange={(event) => setDetail(question.questionId, { consentToContact: event.target.checked })} />
                  <span>{copy.consent}</span>
                </label>
              </div>}

              {isEligibility && notEligible && <div className="public-eligibility-notice" role="status">
                <b>{copy.eligibilityTitle}</b>
                <p>{copy.eligibilityBody}</p>
              </div>}
              {contactQuestion && !showContact && method && !isNoContactOption(method) && <p className="public-contact-hint">{copy.contactLabel}</p>}
            </fieldset>;
          })}
          <div className="public-form-submit-area">
            <p className="public-form-required-note">{copy.requiredMark}</p>
            <button className="primary full public-submit-button" disabled={submitting || notEligible}>
              {submitting ? copy.submitting : copy.submit}
            </button>
            {notEligible && <p className="public-submit-hint">{copy.eligibilityBody}</p>}
          </div>
        </form>
      </>}
    </section>
    <footer className="public-form-footer">{copy.footer}</footer>
  </main>;
}
