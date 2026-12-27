import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../../firebase';
import './Popup.css';

const Popup = () => {
  const [showPopup, setShowPopup] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const navigate = useNavigate();
  const timersRef = useRef([]);

  useEffect(() => {
    try {
      if (sessionStorage.getItem('promoPopupDismissed') === '1') {
        return undefined;
      }
    } catch {
      // ignore storage errors
    }

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!user) {
        const showTimer = setTimeout(() => setShowPopup(true), 500);
        timersRef.current.push(showTimer);
      }
    });

    return () => {
      unsubscribe();
      timersRef.current.forEach((id) => clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  const closePopup = () => {
    try {
      sessionStorage.setItem('promoPopupDismissed', '1');
    } catch {
      // ignore storage errors
    }
    setIsClosing(true);
    const hideTimer = setTimeout(() => {
      setShowPopup(false);
      setIsClosing(false);
    }, 300);
    timersRef.current.push(hideTimer);
  };

  useEffect(() => {
    if (!showPopup) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') closePopup();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showPopup]);

  const handleRegisterNow = () => {
    closePopup();
    const navTimer = setTimeout(() => navigate('/signup'), 250);
    timersRef.current.push(navTimer);
  };

  if (!showPopup) {
    return null;
  }

  return (
    <div
      className={`popup-overlay ${showPopup ? 'active' : ''} ${isClosing ? 'closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="promo-popup-title"
    >
      <div className="popup-content">
        <button className="close-btn" onClick={closePopup} aria-label="Close popup" type="button">&times;</button>
        <h2 id="promo-popup-title">Your First Run is FREE!</h2>
        <p>Limited spots. Don&apos;t miss out! Register now &amp; lock in your spot!</p>
        <button className="register-button" onClick={handleRegisterNow} type="button">
          REGISTER NOW
        </button>
      </div>
    </div>
  );
};

export default Popup;
