import React, { useEffect, useState } from 'react';
import { FaTicketAlt } from 'react-icons/fa';
import { auth } from '../../firebase';
import './TicketNotification.css';

const TicketNotification = ({ bookings, onDismiss }) => {
  const [showNotification, setShowNotification] = useState(false);
  const [newBookingsCount, setNewBookingsCount] = useState(0);

  useEffect(() => {
    if (!bookings || bookings.length === 0) return;

    const uid = (auth.currentUser && auth.currentUser.uid) || 'anon';
    const storageKey = `previousBookingIds_${uid}`;
    try {
      const previousIds = JSON.parse(localStorage.getItem(storageKey) || '[]');
      const currentIds = bookings.map((b) => b.id).filter(Boolean);
      const newIds = currentIds.filter((id) => !previousIds.includes(id));

      if (newIds.length > 0) {
        setNewBookingsCount(newIds.length);
        setShowNotification(true);
        // Store only opaque booking IDs (no PII in localStorage)
        localStorage.setItem(storageKey, JSON.stringify(currentIds));

        const timer = setTimeout(() => {
          setShowNotification(false);
        }, 5000);
        return () => clearTimeout(timer);
      }
    } catch {
      // ignore storage errors
    }
  }, [bookings]);

  if (!showNotification) return null;

  return (
    <div className="ticket-notification">
      <div className="notification-content">
        <FaTicketAlt className="notification-icon" />
        <div className="notification-text">
          <h4>New Ticket{newBookingsCount > 1 ? 's' : ''}!</h4>
          <p>You have {newBookingsCount} new ticket{newBookingsCount > 1 ? 's' : ''} in your dashboard</p>
        </div>
        <button
          className="notification-close"
          aria-label="Dismiss ticket notification"
          onClick={() => {
            setShowNotification(false);
            if (onDismiss) onDismiss();
          }}
        >
          ×
        </button>
      </div>
    </div>
  );
};

export default TicketNotification;
