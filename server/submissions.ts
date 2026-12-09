import { mapRow, sql } from './db.js';
import type { PendingSubmission, PoliticianSubmission, SubmissionQueue } from '../src/types/submission.js';

const PAGE_SIZE = 25;

export async function queueSubmission(proposal: PoliticianSubmission) {
  const [submission] = await sql`
    INSERT INTO politician_submissions (politician_id, proposal, original)
    SELECT ${proposal.id}, ${JSON.stringify(proposal)}::jsonb,
      (SELECT to_jsonb(p) FROM politicians p WHERE p.id = ${proposal.id})
    RETURNING id
  `;
  return submission.id as number;
}

export async function listSubmissions(after: number): Promise<SubmissionQueue> {
  const rows = await sql`
    SELECT s.id, s.created_at, s.proposal, s.original,
           s.original IS DISTINCT FROM to_jsonb(p) AS stale
    FROM politician_submissions s
    LEFT JOIN politicians p ON p.id = s.politician_id
    WHERE s.state = 'pending' AND s.id > ${after}
    ORDER BY s.id
    LIMIT ${PAGE_SIZE + 1}
  `;
  const submissions = rows.slice(0, PAGE_SIZE).map((row): PendingSubmission => ({
    id: row.id,
    createdAt: new Date(row.created_at).toISOString(),
    proposal: row.proposal,
    original: row.original ? mapRow(row.original) : null,
    stale: row.stale,
  }));
  return {
    submissions,
    nextAfter: rows.length > PAGE_SIZE ? submissions[PAGE_SIZE - 1].id : null,
  };
}

export async function rejectSubmission(id: number) {
  const rows = await sql`
    UPDATE politician_submissions
    SET state = 'rejected', reviewed_at = NOW()
    WHERE id = ${id} AND state = 'pending'
    RETURNING id
  `;
  return rows.length > 0;
}

export async function approveSubmission(id: number) {
  // Lock the queued proposal and mark it approved only if its write succeeds.
  const rows = await sql`
    WITH pending AS (
      SELECT politician_id, proposal, original
      FROM politician_submissions
      WHERE id = ${id} AND state = 'pending'
      FOR UPDATE
    ), proposed AS (
      SELECT politician_id, original, fields.*,
             (cases->>'sexualAssault')::int AS sexual_assault_cases,
             (cases->>'other')::int AS other_cases
      FROM pending
      CROSS JOIN LATERAL jsonb_to_record(proposal) AS fields (
        name text, party text, position text, image text, state text, district text,
        status politician_status, cases jsonb, sources jsonb
      )
    ), inserted AS (
      INSERT INTO politicians (
        id, name, party, position, image, state, district, status,
        sexual_assault_cases, other_cases, sources
      )
      SELECT politician_id, name, party, position, image, state, district, status,
             sexual_assault_cases, other_cases, sources
      FROM proposed WHERE original IS NULL
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    ), updated AS (
      UPDATE politicians p
      SET name = proposed.name, party = proposed.party, position = proposed.position,
          image = proposed.image, state = proposed.state, district = proposed.district,
          status = proposed.status, sexual_assault_cases = proposed.sexual_assault_cases,
          other_cases = proposed.other_cases, sources = proposed.sources,
          case_details = p.case_details - ARRAY[
            CASE WHEN proposed.sexual_assault_cases = 0 THEN 'sexualAssault' END,
            CASE WHEN proposed.other_cases = 0 THEN 'other' END
          ]::text[]
      FROM proposed
      WHERE p.id = proposed.politician_id AND to_jsonb(p) = proposed.original
      RETURNING p.id
    )
    UPDATE politician_submissions
    SET state = 'approved', reviewed_at = NOW()
    WHERE id = ${id}
      AND (EXISTS (SELECT FROM inserted) OR EXISTS (SELECT FROM updated))
    RETURNING id
  `;
  return rows.length > 0;
}
