import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/cormorant-garamond/500-italic.css';
import '@fontsource/cormorant-garamond/600-italic.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/storefront.css';
import './styles/admin.css';
import './styles/legacy.css';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './context/ToastContext';
import { StorefrontProvider } from './context/StorefrontContext';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { analyticsHostAllowed } from './lib/analyticsHost';

const root = document.getElementById('root');
if (!root) throw new Error('Root element is missing from index.html');

function scheduleAnalytics() {
  if (!analyticsHostAllowed()) return;
  const start = () => {
    void import('./lib/analytics').then(({ initAnalytics }) => initAnalytics());
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(start, { timeout: 3000 });
  } else {
    window.setTimeout(start, 1500);
  }
}

scheduleAnalytics();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // PWA is a progressive enhancement; the site works without it.
    });
  });
}

createRoot(root).render(
  <StrictMode>
    <ToastProvider>
      <StorefrontProvider>
        <AuthProvider>
          <CartProvider>
            <BrowserRouter>
              <ErrorBoundary>
                <App />
              </ErrorBoundary>
            </BrowserRouter>
          </CartProvider>
        </AuthProvider>
      </StorefrontProvider>
    </ToastProvider>
  </StrictMode>
);
