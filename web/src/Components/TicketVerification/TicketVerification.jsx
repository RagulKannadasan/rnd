import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { formatDate } from '../../utils/dateUtils';
import './TicketVerification.css';
import LoadingRunner from '../LoadingRunner/LoadingRunner';

const TicketVerification = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [ticketInfo, setTicketInfo] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const verifyTicket = async () => {
      try {
        const searchParams = new URLSearchParams(location.search);
        let bookingId = searchParams.get('id');

        // Support legacy QR payloads containing an id field, but NEVER trust payload fields without Firestore verification
        if (!bookingId) {
          const legacyData = searchParams.get('data');
          if (legacyData) {
            try {
              const parsed = JSON.parse(legacyData);
              if (parsed && typeof parsed.id === 'string') {
                bookingId = parsed.id;
              }
            } catch {
              // invalid JSON handled below
            }
          }
        }

        if (!bookingId || !/^[A-Za-z0-9_-]{4,128}$/.test(bookingId)) {
          if (active) {
            setError('No valid ticket ID provided. Please scan an official event QR code.');
            setLoading(false);
          }
          return;
        }

        const bookingSnap = await getDoc(doc(db, 'bookings', bookingId));
        if (!active) return;

        if (!bookingSnap.exists()) {
          setError('Ticket not found. This QR code is invalid or has been removed.');
          setLoading(false);
          return;
        }

        const data = bookingSnap.data();
        const status = typeof data.status === 'string' && data.status.trim() ? data.status.trim() : 'unknown';

        setTicketInfo({
          id: bookingSnap.id,
          eventName: data.eventName || 'Community Event',
          eventDate: data.eventDate,
          eventTime: data.eventTime || 'Time TBA',
          eventLocation: data.eventLocation || 'Location not available',
          userName: data.userName || 'Runner',
          userEmail: data.userEmail || 'Email not available',
          phoneNumber: data.phoneNumber || 'Phone not available',
          bookingDate: data.bookingDate,
          isFreeTrial: data.isFreeTrial === true || data.mode === 'free_trial',
          status,
        });
        setLoading(false);
      } catch (err) {
        console.error('Error verifying ticket:', err);
        if (active) {
          setError(
            err.code === 'permission-denied'
              ? 'You do not have permission to view this ticket.'
              : 'Unable to verify ticket. Please try again.'
          );
          setLoading(false);
        }
      }
    };

    verifyTicket();
    return () => {
      active = false;
    };
  }, [location.search]);

  if (loading) {
    return (
      <div className="ticket-verification-container" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <LoadingRunner message="Verifying ticket..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="ticket-verification-container">
        <div className="error-message">
          <h2>Invalid Ticket</h2>
          <p>{error}</p>
          <button onClick={() => navigate('/dashboard')} className="back-btn">
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const isConfirmed = ticketInfo.status === 'confirmed';

  return (
    <div className="ticket-verification-container">
      <div className="ticket-card">
        <div className="ticket-header">
          <h1>Event Ticket</h1>
          <div className="ticket-status">
            <span className={`status ${ticketInfo.status}`}>
              {ticketInfo.status.charAt(0).toUpperCase() + ticketInfo.status.slice(1)}
            </span>
          </div>
        </div>

        <div className="ticket-content">
          <div className="event-info">
            <h2>{ticketInfo.eventName}</h2>
            <p className="event-date">{formatDate(ticketInfo.eventDate)}</p>
            <p className="event-time">{ticketInfo.eventTime}</p>
            <p className="event-location">{ticketInfo.eventLocation}</p>
          </div>

          <div className="attendee-info">
            <h3>Attendee Information</h3>
            <p><strong>Name:</strong> {ticketInfo.userName}</p>
            <p><strong>Email:</strong> {ticketInfo.userEmail}</p>
            <p><strong>Phone:</strong> {ticketInfo.phoneNumber}</p>
          </div>

          <div className="booking-info">
            <h3>Booking Details</h3>
            <p><strong>Booking ID:</strong> {ticketInfo.id}</p>
            <p><strong>Booking Date:</strong> {formatDate(ticketInfo.bookingDate)}</p>
            {ticketInfo.isFreeTrial && <p className="free-trial-badge">FREE TRIAL</p>}
          </div>
        </div>

        <div className="ticket-footer">
          <p>
            {isConfirmed
              ? 'This ticket is verified and valid for entry.'
              : `This ticket status is "${ticketInfo.status}" and cannot be used for entry.`}
          </p>
          <button onClick={() => navigate('/dashboard')} className="back-btn">
            Back to Dashboard
          </button>
        </div>
      </div>
    </div>
  );
};

export default TicketVerification;
