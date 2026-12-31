import type { ReactNode } from 'react';

/** The page around every form that is shown before signing in. */
export function Welcome({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-6 p-6">
      <header className="grid gap-3">
        <img src="/icon.svg" alt="" className="size-12" />
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-muted">{text}</p>
      </header>
      {children}
    </main>
  );
}
