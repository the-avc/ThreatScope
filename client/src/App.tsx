import { useEffect, useState } from 'react';
import { apiGet } from './lib/api';
import type { HealthResponse } from './types/api';

type HealthState =
  { kind: 'loading' } | { kind: 'ok'; data: HealthResponse } | { kind: 'error'; message: string };

export default function App() {
  const [health, setHealth] = useState<HealthState>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    apiGet<HealthResponse>('/api/health', controller.signal)
      .then((data) => setHealth({ kind: 'ok', data }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setHealth({ kind: 'error', message: err instanceof Error ? err.message : String(err) });
      });
    return () => controller.abort();
  }, []);

  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-semibold text-white">ThreatScope</h1>
      <section className="mt-6 rounded border border-slate-800 bg-slate-900 p-4">
        <h2 className="text-sm uppercase tracking-wide text-slate-400">API health</h2>
        {health.kind === 'loading' && <p className="mt-2">Checking…</p>}
        {health.kind === 'ok' && (
          <p className="mt-2 text-emerald-400">
            Server status: <code>{health.data.status}</code>
          </p>
        )}
        {health.kind === 'error' && (
          <p role="alert" className="mt-2 text-rose-400">
            Could not reach the API: {health.message}
          </p>
        )}
      </section>
      <footer className="mt-8 text-xs text-slate-500">Data: Cloudflare Radar (CC BY-NC 4.0)</footer>
    </main>
  );
}
