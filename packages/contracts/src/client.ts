import type { z } from 'zod';

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Options = { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; token?: string };

async function call(url: string, { method = 'GET', body, token }: Options) {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(token && { authorization: `Bearer ${token}` }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, 'Could not reach Job Tracker. Check that it is running and try again.');
  }
  if (response.ok) return response;
  const reply = (await response.json().catch(() => null)) as { message?: unknown } | null;
  throw new ApiError(
    response.status,
    typeof reply?.message === 'string' ? reply.message : 'Something went wrong. Try again.',
  );
}

/** Calls the API and checks that the reply has the expected shape. */
export async function request<T>(url: string, schema: z.ZodType<T>, options: Options = {}): Promise<T> {
  const response = await call(url, options);
  return schema.parse(await response.json());
}

/** Calls an endpoint whose reply has no content. */
export async function send(url: string, options: Options): Promise<void> {
  await call(url, options);
}

export const messageOf = (error: unknown) =>
  error instanceof ApiError ? error.message : 'Something went wrong. Try again.';
