import './App.css';
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate
} from 'react-router-dom';
import React, { useEffect, Suspense, lazy } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import { invalidateCache } from './utils/memoryCache';

import InstallPrompt from './Components/InstallPrompt/InstallPrompt';
import LoadingRunner from './Components/LoadingRunner/LoadingRunner';
import SwipeableLayout from './Components/SwipeableLayout/SwipeableLayout';
import TabManager from './Components/SwipeableLayout/TabManager';
import ProtectedRoute from './Components/RouteGuards/ProtectedRoute';

const Home = lazy(() => import('./Components/Home'));
const EventsPage = lazy(() => import('./Components/EventsPage'));
const SignIn = lazy(() => import('./Components/SignIn/SignIn'));
const SignUp = lazy(() => import('./Components/SignUp/SignUp'));
const Profile = lazy(() => import('./Components/Profile/Profile'));
const Admin = lazy(() => import('./Components/admin/admin'));
const QRScanner = lazy(() => import('./Components/admin/QRScanner'));
const QRInfo = lazy(() => import('./Components/admin/QRInfo'));
const Payments = lazy(() => import('./Components/Payments/Payments'));
const NotificationsPage = lazy(() => import('./Components/Notifications/NotificationsPage'));
const TicketVerification = lazy(() => import('./Components/TicketVerification/TicketVerification'));
const PrivacyPolicy = lazy(() => import('./Components/PrivacyPolicy/PrivacyPolicy'));
const Terms = lazy(() => import('./Components/TermsOfService/Terms'));
const RefundPolicy = lazy(() => import('./Components/RefundPolicy/RefundPolicy'));
const FAQ = lazy(() => import('./Components/FAQ/FAQ'));

const USER_LOCAL_STORAGE_KEYS = [
  'currentUser',
  'eventBookings',
  'eventParticipants',
  'previousBookings',
  'latestBooking',
  'newBooking',
  'latestEventBooking',
  'selectedEvent',
  'refreshBookings',
  'eventsUpdated',
  'forceRefresh',
];

function clearUserLocalStorage() {
  try {
    USER_LOCAL_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith('userBookings_') || key.startsWith('waterIntake_')) {
        localStorage.removeItem(key);
      }
    });
  } catch {
    // ignore storage errors (e.g. private browsing)
  }
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Application Error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100vh',
          background: 'var(--darkGrey)',
          color: 'white',
          textAlign: 'center',
          padding: '2rem'
        }}>
          <h1>Oops! Something went wrong</h1>
          <p>We&apos;re sorry for the inconvenience. Please try refreshing the page.</p>
          <button
            onClick={() => window.location.reload()}
            style={{
              background: 'var(--orange)',
              color: 'white',
              border: 'none',
              padding: '1rem 2rem',
              borderRadius: '8px',
              cursor: 'pointer',
              marginTop: '1rem'
            }}
          >
            Refresh Page
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

const TabRouteGuard = () => (
  <ProtectedRoute>
    <SwipeableLayout>
      <TabManager />
    </SwipeableLayout>
  </ProtectedRoute>
);

function App() {
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!user) {
        invalidateCache();
        clearUserLocalStorage();
      }
    });

    return () => {
      unsubscribe();
    };
  }, []);

  return (
    <ErrorBoundary>
      <Router>
        <InstallPrompt />
        <Suspense fallback={<LoadingRunner />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/events" element={<EventsPage />} />
            <Route path="/signin" element={<SignIn />} />
            <Route path="/SignIn" element={<Navigate to="/signin" replace />} />
            <Route path="/signup" element={<SignUp />} />
            <Route path="/SignUp" element={<Navigate to="/signup" replace />} />

            <Route path="/dashboard" element={<TabRouteGuard />} />
            <Route path="/community" element={<TabRouteGuard />} />
            <Route path="/user-events" element={<TabRouteGuard />} />
            <Route path="/plans" element={<TabRouteGuard />} />
            <Route path="/fitness" element={<TabRouteGuard />} />

            <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
            <Route path="/payments" element={<ProtectedRoute><Payments /></ProtectedRoute>} />
            <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
            <Route path="/ticket" element={<ProtectedRoute><TicketVerification /></ProtectedRoute>} />

            <Route path="/admin" element={<ProtectedRoute requireAdmin><Admin /></ProtectedRoute>} />
            <Route path="/qr-scanner" element={<ProtectedRoute requireAdmin><QRScanner /></ProtectedRoute>} />
            <Route path="/qr-info" element={<ProtectedRoute requireAdmin><QRInfo /></ProtectedRoute>} />

            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/refund-policy" element={<RefundPolicy />} />
            <Route path="/faq" element={<FAQ />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Router>
    </ErrorBoundary>
  );
}

export default App;
