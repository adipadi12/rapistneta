import { useState, type FormEvent } from 'react';
import type { Politician, PoliticianStatus } from '../types';
import { submissionStatusLabels, type SubmissionQueue } from '../types/submission';
import { webUrl } from '../validation/submissionSchema';
import { submissionRequest } from './submissionApi';
import './Submissions.css';

const queuePath = '/api/admin/submissions';

function RecordDetails({ record, heading }: { record: Politician; heading: string }) {
  const entries = [
    ['ID', record.id],
    ['Name', record.name],
    ['Party', record.party],
    ['Position', record.position],
    ['State or union territory', record.state],
    ['District', record.district || '—'],
    ['Image', record.image || '—'],
    ['Status', submissionStatusLabels[record.status as PoliticianStatus] ?? record.status],
    ['Sexual assault cases', record.cases.sexualAssault],
    ['Other criminal cases', record.cases.other],
  ];

  return (
    <section className="review-record">
      <h3>{heading}</h3>
      <dl>
        {entries.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
        <div>
          <dt>Sources</dt>
          <dd>
            {record.sources?.length ? (
              <ul>
                {record.sources.map(({ title, url }, index) => (
                  <li key={index}>
                    {webUrl.safeParse(url).success
                      ? <a href={url} target="_blank" rel="noopener noreferrer">{title}</a>
                      : title}
                    <small>{url}</small>
                  </li>
                ))}
              </ul>
            ) : '—'}
          </dd>
        </div>
      </dl>
    </section>
  );
}

export default function AdminSubmissionsPage() {
  const [accessKey, setAccessKey] = useState('');
  const [queue, setQueue] = useState<SubmissionQueue | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load(key: string, after = 0) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await submissionRequest<SubmissionQueue>(`${queuePath}?after=${after}`, {
        headers: { Authorization: `Bearer ${key}` },
      });
      setAccessKey(key);
      setQueue((current) => ({
        submissions: after ? [...(current?.submissions ?? []), ...result.submissions] : result.submissions,
        nextAfter: result.nextAfter,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the review queue.');
    } finally {
      setBusy(false);
    }
  }

  async function review(id: number, action: 'approve' | 'reject') {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await submissionRequest(queuePath, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action }),
      });
      setQueue((current) => current && ({
        ...current,
        submissions: current.submissions.filter((submission) => submission.id !== id),
      }));
      setNotice(action === 'approve' ? `Submission #${id} published.` : `Submission #${id} rejected.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not review the submission.');
    } finally {
      setBusy(false);
    }
  }

  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void load(String(new FormData(event.currentTarget).get('accessKey') ?? '').trim());
  }

  return (
    <main className="submission-page container">
      <a className="submission-back" href="/">← Back to politicians</a>
      <h1>Review submissions</h1>
      {!queue ? (
        <form className="submission-panel submission-login" onSubmit={signIn}>
          <label>Admin access key<input name="accessKey" type="password" autoComplete="current-password" required /></label>
          <button className="submission-primary" disabled={busy}>{busy ? 'Opening…' : 'Open review queue'}</button>
          {error && <p className="submission-error" role="alert">{error}</p>}
        </form>
      ) : (
        <section className="review-queue">
          <div className="submission-actions">
            <button className="submission-secondary" disabled={busy} onClick={() => void load(accessKey)}>Refresh queue</button>
            <button className="submission-secondary" disabled={busy} onClick={() => {
              setQueue(null);
              setAccessKey('');
              setError('');
              setNotice('');
            }}>Sign out</button>
          </div>
          {notice && <p className="submission-success" role="status">{notice}</p>}
          {error && <p className="submission-error" role="alert">{error}</p>}
          {queue.submissions.length === 0 && queue.nextAfter === null && <p>No submissions are waiting for review.</p>}
          {queue.submissions.map(({ id, createdAt, proposal, original, stale }) => (
            <details className="review-item" key={id}>
              <summary>
                <strong>{proposal.name}</strong>
                <span> · {original ? 'Correction' : 'New record'} · #{id} · {new Date(createdAt).toLocaleDateString()}</span>
              </summary>
              <div className="review-content">
                <div className="submission-grid">
                  <RecordDetails record={proposal} heading="Proposed record" />
                  {original && <RecordDetails record={original} heading="Public record at submission" />}
                </div>
                {stale && <p className="submission-error">The public record changed. Ask for a fresh submission before publishing.</p>}
                <div className="submission-actions">
                  <button className="submission-primary" disabled={busy || stale}
                    onClick={() => void review(id, 'approve')}>Approve and publish</button>
                  <button className="submission-secondary" disabled={busy}
                    onClick={() => void review(id, 'reject')}>Reject</button>
                </div>
              </div>
            </details>
          ))}
          {queue.nextAfter !== null && (
            <button className="submission-secondary" disabled={busy}
              onClick={() => void load(accessKey, queue.nextAfter ?? 0)}>Load more</button>
          )}
        </section>
      )}
    </main>
  );
}
