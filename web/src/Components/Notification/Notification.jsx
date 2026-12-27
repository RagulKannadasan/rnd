import React, { useEffect, useState, useCallback, useRef } from 'react';
import './Notification.css';

const getIcon = (type) => {
  const baseType = String(type || 'info').split(' ')[0];
  switch (baseType) {
    case 'success':
    case 'otp-success':
      return '✅';
    case 'error':
      return '❌';
    case 'warning':
      return '⚠️';
    default:
      return 'ℹ️';
  }
};

const Notification = ({ message, type = 'info', onClose, duration = 5000 }) => {
  const [isClosing, setIsClosing] = useState(false);
  const onCloseRef = useRef(onClose);
  const closeTimerRef = useRef(null);
  const closingRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const handleClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setIsClosing(true);
    closeTimerRef.current = setTimeout(() => {
      if (onCloseRef.current) onCloseRef.current();
    }, 300);
  }, []);

  useEffect(() => {
    const timer = setTimeout(handleClose, duration);
    return () => {
      clearTimeout(timer);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, [duration, handleClose]);

  const getCssClass = () => {
    const safeType = String(type || 'info');
    return safeType.includes(' ') ? safeType.split(' ').join(' notification-') : safeType;
  };

  return (
    <div className={`notification notification-${getCssClass()} ${isClosing ? 'closing' : ''}`} role="alert">
      <div className="notification-content">
        <span className="notification-icon" aria-hidden="true">{getIcon(type)}</span>
        <span className="notification-message">{message}</span>
        <button className="notification-close" onClick={handleClose} aria-label="Close notification" type="button">
          ×
        </button>
      </div>
    </div>
  );
};

export default Notification;
