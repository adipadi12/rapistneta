import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

const SubmitPage = lazy(() => import('./pages/SubmitPage'));
const AdminSubmissionsPage = lazy(() => import('./pages/AdminSubmissionsPage'));

const path = window.location.pathname.replace(/\/$/, '');
const Page = path === '/submit' ? SubmitPage : path === '/admin' ? AdminSubmissionsPage : App;

if (path === '/submit') document.title = 'Submit a politician record | RapistNeta';
if (path === '/admin') document.title = 'Review submissions | RapistNeta';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<p className="container" role="status">Loading…</p>}>
      <Page />
    </Suspense>
  </StrictMode>
);
