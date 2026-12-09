import { z } from 'zod';
import { criminalCaseCountsSchema, politicianStatusSchema, sourceSchema } from './politicianSchema';

export const MAX_RECORD_NUMBER = 2_147_483_647;
export const MAX_SUBMISSION_SOURCES = 10;

const count = criminalCaseCountsSchema.shape.other.max(MAX_RECORD_NUMBER);
export const webUrl = z.url({ protocol: /^https?$/ }).max(2048);
const imageUrl = webUrl.or(z.string().max(2048).regex(/^\/(?![\/\\])[^\\\s]*$/));

export const submissionSchema = z.strictObject({
  id: z.number().int().positive().max(MAX_RECORD_NUMBER),
  name: z.string().trim().min(1).max(255),
  party: z.string().trim().min(1).max(255),
  position: z.string().trim().min(1).max(500),
  image: imageUrl.nullable(),
  state: z.string().trim().min(1).max(150),
  district: z.string().trim().max(150),
  status: politicianStatusSchema,
  cases: z.strictObject({ sexualAssault: count, other: count }),
  sources: sourceSchema.extend({
    title: sourceSchema.shape.title.trim().min(1).max(255),
    url: webUrl,
  }).array().max(MAX_SUBMISSION_SOURCES),
}).superRefine(({ status, cases, sources }, ctx) => {
  const expectedStatus = cases.sexualAssault > 0 ? 'rapist' : cases.other > 0 ? 'garbage' : 'clean';
  if (status !== expectedStatus) {
    ctx.addIssue({ code: 'custom', path: ['status'], message: 'Choose a status that matches the case counts.' });
  }
  if (expectedStatus !== 'clean' && sources.length === 0) {
    ctx.addIssue({ code: 'custom', path: ['sources'], message: 'Add a source for the reported cases.' });
  }
});
