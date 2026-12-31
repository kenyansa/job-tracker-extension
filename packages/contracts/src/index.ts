import { z } from 'zod';

export const statuses = ['saved', 'applied', 'interview', 'offer', 'rejected'] as const;
export const Status = z.enum(statuses);
export type Status = z.infer<typeof Status>;

const text = (max: number) => z.string().trim().max(max);

const jobFields = {
  title: text(200).min(1, 'Enter a job title.'),
  company: text(200),
  location: text(200),
  salary: text(200),
  // Only web links: the dashboard shows this as a link, and a javascript: address would run code.
  url: z
    .url({ protocol: /^https?$/, error: 'Enter a link that starts with http:// or https://.' })
    .max(2048)
    .nullable(),
  status: Status,
  notes: text(5000),
};

export const NewJob = z.strictObject({
  title: jobFields.title,
  company: jobFields.company.default(''),
  location: jobFields.location.default(''),
  salary: jobFields.salary.default(''),
  url: jobFields.url.default(null),
  status: jobFields.status.default('saved'),
  notes: jobFields.notes.default(''),
});
export type NewJob = z.infer<typeof NewJob>;

export const JobPatch = z
  .strictObject(jobFields)
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, 'Nothing to change.');
export type JobPatch = z.infer<typeof JobPatch>;

export const Job = z.object({ id: z.uuid(), ...jobFields, createdAt: z.string(), updatedAt: z.string() });
export type Job = z.infer<typeof Job>;
export const JobList = z.object({ jobs: z.array(Job) });
export const SavedJob = z.object({ job: Job, created: z.boolean() });

const email = z.email('Enter a valid email address.').max(254).toLowerCase();
const password = z.string().min(12, 'Use at least 12 characters.').max(200);
export const Credentials = z.strictObject({ email, password });
export const ForgotPassword = z.strictObject({ email });
export const ResetPassword = z.strictObject({ token: z.string().max(100), password });
export const Registration = Credentials.extend({ inviteCode: z.string().trim().max(200).default('') });
export const SignUpRules = z.object({ inviteRequired: z.boolean() });
export const DeleteAccount = z.strictObject({ password: z.string().min(1, 'Enter your password.').max(200) });
export const Me = z.object({ email: z.string() });

export const PairingCode = z.object({ code: z.string(), expiresAt: z.string() });
export const ConnectRequest = z.strictObject({ code: z.string().min(1, 'Enter the code.').max(20) });
export const Connected = z.object({ token: z.string(), email: z.string() });
export const Connection = z.object({
  id: z.uuid(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});
export type Connection = z.infer<typeof Connection>;
export const ConnectionList = z.object({ connections: z.array(Connection) });
