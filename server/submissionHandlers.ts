import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { MAX_RECORD_NUMBER, submissionSchema } from '../src/validation/submissionSchema.js';
import { approveSubmission, listSubmissions, queueSubmission, rejectSubmission } from './submissions.js';

const MAX_BODY_BYTES = 64 * 1024;
const reviewSchema = z.strictObject({
  id: z.number().int().positive().max(MAX_RECORD_NUMBER),
  action: z.enum(['approve', 'reject']),
});

type ApiRequest = IncomingMessage & { body?: unknown };

class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function respond(res: ServerResponse, status: number, data: object) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readJson(req: ApiRequest): Promise<unknown> {
  if (req.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'Send an application/json request.');
  }
  if (Number(req.headers['content-length']) > MAX_BODY_BYTES) {
    throw new RequestError(413, 'The submission is too large.');
  }

  // Vercel can provide a parsed body. Express reaches this handler before its JSON middleware.
  if (req.body !== undefined) return req.body;

  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const buffer = Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > MAX_BODY_BYTES) {
      req.resume();
      throw new RequestError(413, 'The submission is too large.');
    }
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RequestError(400, 'The request body must contain valid JSON.');
  }
}

function requireAdmin(req: IncomingMessage) {
  const key = process.env.ADMIN_REVIEW_KEY;
  if (!key || key.length < 32) {
    throw new RequestError(503, 'Admin review is unavailable. Configure ADMIN_REVIEW_KEY on the server.');
  }
  const authorization = req.headers.authorization ?? '';
  const actual = createHash('sha256').update(authorization).digest();
  const expected = createHash('sha256').update(`Bearer ${key}`).digest();
  if (!timingSafeEqual(actual, expected)) {
    throw new RequestError(401, 'Enter a valid admin access key.');
  }
}

function handleError(res: ServerResponse, err: unknown) {
  if (err instanceof RequestError) {
    respond(res, err.status, { error: err.message });
    return;
  }
  console.error('[submission API]', err);
  respond(res, 500, { error: 'The submission service is temporarily unavailable.' });
}

export async function submissionsHandler(req: ApiRequest, res: ServerResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return respond(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const result = submissionSchema.safeParse(await readJson(req));
    if (!result.success) {
      const issue = result.error.issues[0];
      return respond(res, 400, { error: `${issue.path.join('.') || 'Submission'} — ${issue.message}` });
    }
    const id = await queueSubmission(result.data);
    respond(res, 201, { id });
  } catch (err) {
    handleError(res, err);
  }
}

export async function adminSubmissionsHandler(req: ApiRequest, res: ServerResponse) {
  try {
    requireAdmin(req);
    if (req.method === 'GET') {
      const after = Number(new URL(req.url ?? '/', 'http://localhost').searchParams.get('after') ?? 0);
      if (!Number.isInteger(after) || after < 0 || after > MAX_RECORD_NUMBER) {
        throw new RequestError(400, 'Invalid queue cursor.');
      }
      return respond(res, 200, await listSubmissions(after));
    }
    if (req.method === 'POST') {
      const result = reviewSchema.safeParse(await readJson(req));
      if (!result.success) {
        throw new RequestError(400, 'Provide a submission ID and a valid review action.');
      }
      const { id, action } = result.data;
      const reviewed = await (action === 'approve' ? approveSubmission(id) : rejectSubmission(id));
      if (!reviewed) {
        throw new RequestError(409, 'This submission was already reviewed or its public record changed. Refresh the queue.');
      }
      return respond(res, 200, { id });
    }
    res.setHeader('Allow', 'GET, POST');
    respond(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    handleError(res, err);
  }
}
