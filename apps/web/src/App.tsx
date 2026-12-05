import { lazy, Suspense, useEffect, useRef } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { ContactDock } from './components/ContactDock';
import { InstallPrompt } from './components/InstallPrompt';
import { CartDrawer } from './components/CartDrawer';
import { HomePage } from './pages/Home';
import { ShopPage } from './pages/Shop';
import { LoadingBlock } from './components/ui';
import { analyticsHostAllowed } from './lib/analyticsHost';

const ProductPage = lazy(() => import('./pages/Product').then((m) => ({ default: m.ProductPage })));
const BespokePage = lazy(() => import('./pages/Bespoke').then((m) => ({ default: m.BespokePage })));
const CartPage = lazy(() => import('./pages/Cart').then((m) => ({ default: m.CartPage })));
const CheckoutPage = lazy(() => import('./pages/Checkout').then((m) => ({ default: m.CheckoutPage })));
const TrackPage = lazy(() => import('./pages/Track').then((m) => ({ default: m.TrackPage })));
const AccountPage = lazy(() => import('./pages/Account').then((m) => ({ default: m.AccountPage })));
const HeritagePage = lazy(() => import('./pages/Heritage').then((m) => ({ default: m.HeritagePage })));
const CraftsmanshipPage = lazy(() =>
  import('./pages/Craftsmanship').then((m) => ({ default: m.CraftsmanshipPage }))
);
const ContactPage = lazy(() => import('./pages/Contact').then((m) => ({ default: m.ContactPage })));
const SizeGuidePage = lazy(() => import('./pages/SizeGuide').then((m) => ({ default: m.SizeGuidePage })));
const PolicyPage = lazy(() => import('./pages/Policies').then((m) => ({ default: m.PolicyPage })));
const ReviewsPage = lazy(() => import('./pages/Reviews').then((m) => ({ default: m.ReviewsPage })));
const NotFoundPage = lazy(() => import('./pages/NotFound').then((m) => ({ default: m.NotFoundPage })));
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })));
const AdminOverview = lazy(() => import('./pages/admin/Overview').then((m) => ({ default: m.AdminOverview })));
const AdminProducts = lazy(() => import('./pages/admin/Products').then((m) => ({ default: m.AdminProducts })));
const AdminProductEditor = lazy(() =>
  import('./pages/admin/ProductEditor').then((m) => ({ default: m.AdminProductEditor }))
);
const AdminPos = lazy(() => import('./pages/admin/Pos').then((m) => ({ default: m.AdminPos })));
const AdminFinance = lazy(() => import('./pages/admin/Finance').then((m) => ({ default: m.AdminFinance })));
const AdminOrders = lazy(() => import('./pages/admin/Orders').then((m) => ({ default: m.AdminOrders })));
const AdminOrderDetail = lazy(() =>
  import('./pages/admin/OrderDetail').then((m) => ({ default: m.AdminOrderDetail }))
);
const AdminBespoke = lazy(() => import('./pages/admin/Bespoke').then((m) => ({ default: m.AdminBespoke })));
const AdminContent = lazy(() => import('./pages/admin/Content').then((m) => ({ default: m.AdminContent })));
const AdminReviews = lazy(() => import('./pages/admin/Reviews').then((m) => ({ default: m.AdminReviews })));
const AdminCustomers = lazy(() => import('./pages/admin/Customers').then((m) => ({ default: m.AdminCustomers })));
const AdminTeam = lazy(() => import('./pages/admin/Team').then((m) => ({ default: m.AdminTeam })));
const AdminSettings = lazy(() => import('./pages/admin/Settings').then((m) => ({ default: m.AdminSettings })));
const AdminAudit = lazy(() => import('./pages/admin/Audit').then((m) => ({ default: m.AdminAudit })));

function RouteFallback() {
  return (
    <div className="wrap section">
      <LoadingBlock label="Loading…" />
    </div>
  );
}

// Try-On Studio is inactive per brief §3: no routes or navigation, code retained for future activation.
function ScrollToTop() {
  const { pathname, search, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const timer = window.setTimeout(() => {
        document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return () => window.clearTimeout(timer);
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname, search, hash]);
  return null;
}

function AnalyticsPageViews() {
  const { pathname } = useLocation();
  const isLanding = useRef(true);
  useEffect(() => {
    if (isLanding.current) {
      isLanding.current = false;
      return;
    }
    if (!analyticsHostAllowed() || pathname.startsWith('/admin')) return;
    void import('./lib/analytics').then(({ trackPageView }) => trackPageView(pathname));
  }, [pathname]);
  return null;
}

function StorefrontLayout() {
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div className="site-shell">
        <Header />
        <main id="main">
          <Outlet />
        </main>
        <Footer />
      </div>
      <ContactDock />
      <InstallPrompt />
      <CartDrawer />
    </>
  );
}

export function App() {
  return (
    <>
      <ScrollToTop />
      <AnalyticsPageViews />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
        <Route element={<StorefrontLayout />}>
          <Route index element={<HomePage />} />
          <Route path="shop" element={<ShopPage />} />
          <Route path="collections" element={<Navigate to="/shop" replace />} />
          <Route path="men" element={<ShopPage gender="men" />} />
          <Route path="women" element={<ShopPage gender="women" />} />
          <Route path="product/:slug" element={<ProductPage />} />
          <Route path="pos" element={<Navigate to="/admin/pos" replace />} />
          <Route path="bespoke" element={<BespokePage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="checkout" element={<CheckoutPage />} />
          <Route path="track" element={<TrackPage />} />
          <Route path="account" element={<AccountPage />} />
          <Route path="reviews" element={<ReviewsPage />} />
          <Route path="contact" element={<ContactPage />} />
          <Route path="heritage" element={<HeritagePage />} />
          <Route path="craftsmanship" element={<CraftsmanshipPage />} />
          <Route path="size-guide" element={<SizeGuidePage />} />
          <Route path="shipping-returns" element={<PolicyPage kind="shipping" />} />
          <Route path="returns" element={<PolicyPage kind="returns" />} />
          <Route path="privacy" element={<PolicyPage kind="privacy" />} />
          <Route path="terms" element={<PolicyPage kind="terms" />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<AdminOverview />} />
          <Route path="products" element={<AdminProducts />} />
          <Route path="products/new" element={<AdminProductEditor />} />
          <Route path="products/:id" element={<AdminProductEditor />} />
          <Route path="pos" element={<AdminPos />} />
          <Route path="finance" element={<AdminFinance />} />
          <Route path="orders" element={<AdminOrders />} />
          <Route path="orders/:id" element={<AdminOrderDetail />} />
          <Route path="bespoke" element={<AdminBespoke />} />
          <Route path="content" element={<AdminContent />} />
          <Route path="reviews" element={<AdminReviews />} />
          <Route path="customers" element={<AdminCustomers />} />
          <Route path="team" element={<AdminTeam />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="audit" element={<AdminAudit />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        </Routes>
      </Suspense>
    </>
  );
}
