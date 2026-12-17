'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'next/navigation';
type PublicQuestion = { questionId: string; prompt: string; questionType: 'single_choice' | 'multiple_choice' | 'rating' | 'short_text' | 'long_text'; required: boolean; options: string[] };
import { api } from '@/lib/api';

type PublicForm = {
  title: string;
  description: string;
  stage: 'initial' | 'follow_up';
  formId: string;
  targetGroup: string | null;
  questions: PublicQuestion[];
};

export default function PublicSurveyPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [form, setForm] = useState<PublicForm | null>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    let active = true;
    api<PublicForm>('/api/v1/public/forms/' + encodeURIComponent(token))
      .then((result) => { if (active) setForm(result); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Tautan survei tidak dapat dibuka.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  function setAnswer(questionId: string, value: unknown) {
    setAnswers((current) => ({ ...current, [questionId]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    setSubmitting(true); setError('');
    try {
      await api('/api/v1/public/forms/' + encodeURIComponent(token) + '/responses', {
        method: 'POST',
        body: JSON.stringify({ answers }),
      });
      setSubmitted(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Jawaban tidak dapat dikirim. Periksa isian dan coba kembali.');
    } finally {
      setSubmitting(false);
    }
  }

  const groupLabel: Record<string, string> = {
    affected_students: 'Mahasiswa terdampak',
    unaffected_users: 'Pengguna tidak terdampak',
    potentially_affected_students: 'Mahasiswa berpotensi terdampak',
    previously_resolved_cases: 'Kasus yang sebelumnya terselesaikan',
  };

  return <main className="public-form-shell">
    <div className="public-form-brand"><span className="brand-mark">F</span><div><b>Feedback<span>Trace</span></b><small>STUDENT FEEDBACK · QUALITY ASSURANCE</small></div></div>
    <section className="public-form-card">
      {loading ? <p className="muted">Memuat formulir...</p> : submitted ? <>
        <div className="public-form-success">✓</div>
        <p className="eyebrow">RESPONS TERCATAT</p>
        <h1>Terima kasih atas masukan Anda.</h1>
        <p className="muted">Respons telah berhasil disimpan dan akan digunakan untuk proses evaluasi layanan. Anda dapat menutup halaman ini.</p>
      </> : !form ? <>
        <p className="eyebrow">FEEDBACKTRACE</p>
        <h1>Formulir tidak tersedia</h1>
        <p className="muted">{error || 'Tautan ini tidak valid, sudah ditutup, atau telah kedaluwarsa.'}</p>
      </> : <>
        <p className="eyebrow">{form.stage === 'initial' ? 'SURVEI AWAL · FORM 1' : 'SURVEI LANJUTAN · ' + form.formId}</p>
        <h1>{form.title}</h1>
        <p className="muted">{form.description}</p>
        {form.targetGroup && <div className="public-form-group">{groupLabel[form.targetGroup] ?? form.targetGroup}</div>}
        <p className="public-form-privacy">Survei ini tidak meminta nama, NIM, email, atau nomor telepon. Mohon berikan jawaban berdasarkan pengalaman Anda sendiri.</p>
        {error && <div className="alert error">{error}</div>}
        <form onSubmit={(event) => void submit(event)}>
          {form.questions.map((question, index) => <fieldset className="public-question" key={question.questionId}>
            <legend>{index + 1}. {question.prompt}{question.required && <span className="public-required"> *</span>}</legend>
            {question.questionType === 'rating' && <div className="public-rating-options">
              {[1, 2, 3, 4, 5].map((value) => <label key={value}>
                <input type="radio" name={question.questionId} value={value} checked={answers[question.questionId] === value} onChange={() => setAnswer(question.questionId, value)} />
                <span>{value}</span>
              </label>)}
              <small>1 = Sangat tidak puas · 5 = Sangat puas</small>
            </div>}
            {question.questionType === 'single_choice' && <div className="public-choice-options">
              {question.options.map((option) => <label key={option}>
                <input type="radio" name={question.questionId} value={option} checked={answers[question.questionId] === option} onChange={() => setAnswer(question.questionId, option)} />
                <span>{option}</span>
              </label>)}
            </div>}
            {question.questionType === 'multiple_choice' && <div className="public-choice-options">
              {question.options.map((option) => {
                const values = Array.isArray(answers[question.questionId]) ? answers[question.questionId] as string[] : [];
                return <label key={option}>
                  <input type="checkbox" checked={values.includes(option)} onChange={(event) => setAnswer(question.questionId, event.target.checked ? [...values, option] : values.filter((value) => value !== option))} />
                  <span>{option}</span>
                </label>;
              })}
            </div>}
            {question.questionType === 'short_text' && <input className="public-text-input" maxLength={500} value={String(answers[question.questionId] ?? '')} onChange={(event) => setAnswer(question.questionId, event.target.value)} placeholder="Tulis jawaban Anda..." />}
            {question.questionType === 'long_text' && <textarea className="public-text-input" rows={5} maxLength={5000} value={String(answers[question.questionId] ?? '')} onChange={(event) => setAnswer(question.questionId, event.target.value)} placeholder="Ceritakan pengalaman Anda secara lebih rinci..." />}
          </fieldset>)}
          <p className="muted">* Pertanyaan wajib dijawab. Jawaban teks dibatasi hingga 5.000 karakter.</p>
          <button className="primary full" disabled={submitting}>{submitting ? 'Mengirim...' : 'Kirim jawaban'}</button>
        </form>
      </>}
    </section>
    <footer className="public-form-footer">FeedbackTrace · Listen, Understand, Improve</footer>
  </main>;
}
