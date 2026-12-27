import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { missingFirebaseEnvVars } from './firebase';
import { registerServiceWorker } from './utils/pwaUtils';

const root = ReactDOM.createRoot(document.getElementById('root'));

if (missingFirebaseEnvVars.length > 0) {
  root.render(
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#1a1a1a',
      color: '#ffffff',
      padding: '2rem',
      textAlign: 'center',
      fontFamily: 'Inter, sans-serif'
    }}>
      <h1 style={{ color: '#F15A24', marginBottom: '0.75rem' }}>Configuration Error</h1>
      <p style={{ maxWidth: '520px', color: '#ccc', lineHeight: 1.6 }}>
        Required Firebase environment variables are missing from this build. Add them in Vercel Project Settings and redeploy:
      </p>
      <ul style={{ textAlign: 'left', color: '#ffb899', marginTop: '1rem' }}>
        {missingFirebaseEnvVars.map((name) => (
          <li key={name}><code>{name}</code></li>
        ))}
      </ul>
    </div>
  );
} else {
  import('./App').then(({ default: App }) => {
    root.render(<App />);
    registerServiceWorker();
  });
}
