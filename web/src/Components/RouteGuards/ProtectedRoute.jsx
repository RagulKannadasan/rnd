import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../../firebase';
import LoadingRunner from '../LoadingRunner/LoadingRunner';

const ProtectedRoute = ({ children, requireAdmin = false }) => {
  const [status, setStatus] = useState('loading'); // loading | allowed | unauth | forbidden
  const location = useLocation();

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      if (!user) {
        setStatus('unauth');
        return;
      }

      if (!requireAdmin) {
        setStatus('allowed');
        return;
      }

      try {
        const tokenResult = await user.getIdTokenResult();
        if (!active) return;
        setStatus(tokenResult.claims && tokenResult.claims.admin === true ? 'allowed' : 'forbidden');
      } catch (error) {
        console.error('Error checking admin claims:', error);
        if (active) setStatus('forbidden');
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [requireAdmin]);

  if (status === 'loading') {
    return <LoadingRunner message="Checking access..." />;
  }

  if (status === 'unauth') {
    return <Navigate to="/signin" state={{ from: location.pathname }} replace />;
  }

  if (status === 'forbidden') {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#1a1a1a',
        color: '#fff',
        padding: '2rem',
        textAlign: 'center'
      }}>
        <h1>Access Denied</h1>
        <p style={{ color: '#aaa', maxWidth: '420px' }}>
          This page requires an administrator account. Sign in with an authorized admin account to continue.
        </p>
        <a
          href="/dashboard"
          style={{
            marginTop: '1rem',
            backgroundColor: '#F15A24',
            color: '#fff',
            padding: '0.75rem 1.5rem',
            borderRadius: '8px',
            textDecoration: 'none',
            fontWeight: 600
          }}
        >
          Back to Dashboard
        </a>
      </div>
    );
  }

  return children;
};

export default ProtectedRoute;
