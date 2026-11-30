import { lazy, Suspense } from 'react';
import { GuestDemo } from './demo/GuestDemo';

const HostedApp = lazy(() => import('./HostedApp'));
const hosted = Boolean(import.meta.env.VITE_SUPABASE_URL?.trim() && import.meta.env.VITE_SUPABASE_ANON_KEY?.trim());

export default function App() {
  if (!hosted) return <GuestDemo />;
  return (
    <Suspense fallback={<div className="min-h-screen grid place-items-center" role="status">Opening BOLO…</div>}>
      <HostedApp />
    </Suspense>
  );
}
