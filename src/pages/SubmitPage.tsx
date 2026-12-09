import { useRef, useState, type FormEvent } from 'react';
import { submissionStatusLabels } from '../types/submission';
import { MAX_RECORD_NUMBER, MAX_SUBMISSION_SOURCES, submissionSchema } from '../validation/submissionSchema';
import { submissionRequest } from './submissionApi';
import './Submissions.css';

export default function SubmitPage() {
  const [sourceFields, setSourceFields] = useState<number[]>([]);
  const nextSourceId = useRef(0);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<number>();
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const value = (name: string) => String(fields.get(name) ?? '').trim();
    const result = submissionSchema.safeParse({
      id: Number(value('id')),
      name: value('name'),
      party: value('party'),
      position: value('position'),
      state: value('state'),
      district: value('district'),
      image: value('image') || null,
      status: value('status'),
      cases: { sexualAssault: Number(value('sexualAssault')), other: Number(value('other')) },
      sources: sourceFields.map((id) => ({ title: value(`title-${id}`), url: value(`url-${id}`) })),
    });

    setError('');
    setReceipt(undefined);
    if (!result.success) {
      const issue = result.error.issues[0];
      setError(issue?.code === 'custom'
        ? issue.message
        : `Check the ${String(issue?.path[0] ?? 'submission')} field. ${issue?.message ?? ''}`);
      return;
    }

    setBusy(true);
    try {
      const { id } = await submissionRequest<{ id: number }>('/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(result.data),
      });
      form.reset();
      setSourceFields([]);
      setReceipt(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit the record.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="submission-page container">
      <a className="submission-back" href="/">← Back to politicians</a>
      <h1>Submit a politician record</h1>
      <p>Propose a new record or a correction. An admin reviews every submission before it appears publicly.</p>

      <form className="submission-panel" onSubmit={submit}>
        <fieldset className="submission-fields" disabled={busy}>
          <legend>Politician details</legend>
          <div className="submission-grid">
            <label>Politician ID
              <input name="id" type="number" min="1" max={MAX_RECORD_NUMBER} required aria-describedby="submission-id-help" />
              <small id="submission-id-help">Use the existing ID for a correction or an unused ID for a new record.</small>
            </label>
            <label>Name<input name="name" maxLength={255} required /></label>
            <label>Party<input name="party" maxLength={255} required /></label>
            <label>Position<input name="position" maxLength={500} required /></label>
            <label>State or union territory<input name="state" maxLength={150} required /></label>
            <label>District (optional)<input name="district" maxLength={150} /></label>
            <label className="submission-wide">Image URL or site path (optional)
              <input name="image" maxLength={2048} placeholder="https://…" />
            </label>
            <label className="submission-wide">Status
              <select name="status" defaultValue="" required>
                <option value="" disabled>Select a status</option>
                {Object.entries(submissionStatusLabels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          </div>
        </fieldset>

        <fieldset className="submission-fields" disabled={busy}>
          <legend>Case counts</legend>
          <div className="submission-grid">
            <label>Sexual assault cases
              <input name="sexualAssault" type="number" min="0" max={MAX_RECORD_NUMBER} defaultValue={0} required />
            </label>
            <label>Other criminal cases
              <input name="other" type="number" min="0" max={MAX_RECORD_NUMBER} defaultValue={0} required />
            </label>
          </div>
        </fieldset>

        <fieldset className="submission-fields" disabled={busy}>
          <legend>Sources</legend>
          <p>Add a source for any reported cases.</p>
          {sourceFields.map((id, index) => (
            <div className="submission-grid source-row" key={id}>
              <label>Source {index + 1} title<input name={`title-${id}`} maxLength={255} required /></label>
              <label>Source {index + 1} URL<input name={`url-${id}`} type="url" maxLength={2048} required /></label>
              <button type="button" className="submission-secondary" aria-label={`Remove source ${index + 1}`}
                onClick={() => setSourceFields((fields) => fields.filter((field) => field !== id))}>
                Remove
              </button>
            </div>
          ))}
          <button type="button" className="submission-secondary" disabled={sourceFields.length >= MAX_SUBMISSION_SOURCES}
            onClick={() => {
              const id = nextSourceId.current++;
              setSourceFields((fields) => [...fields, id]);
            }}>
            Add source
          </button>
        </fieldset>

        <div className="submission-actions">
          <button className="submission-primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit for review'}</button>
          {error && <p className="submission-error" role="alert">{error}</p>}
          {receipt !== undefined && <p className="submission-success" role="status">Submission #{receipt} is queued for review.</p>}
        </div>
      </form>
    </main>
  );
}
