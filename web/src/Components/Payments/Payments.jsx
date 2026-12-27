import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, query, where, getDocs, doc, getDoc } from 'firebase/firestore';
import { QRCodeCanvas } from 'qrcode.react';
import { auth, db } from '../../firebase';
import { getApiUrl } from '../../services/apiConfig';
import { getAuthHeaders, getNormalizedPhone } from '../../utils/authFetch';
import Notification from '../Notification/Notification';
import { formatDate, toDate } from '../../utils/dateUtils';
import PaymentButton from './PaymentButton';
import './Payments.css';

const PAYMENTS_ENABLED = process.env.REACT_APP_PAYMENTS_ENABLED === 'true';

const Payments = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(null);
  const [event, setEvent] = useState(null);
  const [isEligibleForFreeTrial, setIsEligibleForFreeTrial] = useState(false);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [bookingData, setBookingData] = useState(null);
  const [notification, setNotification] = useState(null);
  const [isMobile, setIsMobile] = useState(false);
  const redirectTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  // Detect mobile devices
  useEffect(() => {
    const mobileCheck = () => {
      const userAgent = navigator.userAgent || navigator.vendor || window.opera;
      const isMobileDevice = /android|iphone|ipad|ipod|blackberry|iemobile|opera mini/i.test(userAgent.toLowerCase());
      setIsMobile(isMobileDevice);
    };
    
    mobileCheck();
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        try {
          // Fetch user data from Firestore
          const userDocRef = doc(db, 'users', currentUser.uid);
          const userDoc = await getDoc(userDocRef);
          
          let userData = {};
          if (userDoc.exists()) {
            userData = userDoc.data();
          }
          
          setUser({
            uid: currentUser.uid,
            name: currentUser.displayName || userData.displayName || userData.fullName || 'User',
            email: currentUser.email || userData.email || 'No email provided',
            phoneNumber: getNormalizedPhone(currentUser, userData),
            photoURL: currentUser.photoURL || null,
          });
          
          // Get event data from location state (never trust client-supplied isFreeTrial flag)
          if (location.state && location.state.event) {
            setEvent(location.state.event);
            await checkFreeTrialEligibility(currentUser.uid, getNormalizedPhone(currentUser, userData));
          } else {
            // If no event data, redirect to events page
            navigate('/events');
          }
        } catch (error) {
          console.error('Error fetching user data:', error);
          setUser({
            uid: currentUser.uid,
            name: currentUser.displayName || 'User',
            email: currentUser.email || 'No email provided',
            phoneNumber: currentUser.phoneNumber || '',
            photoURL: currentUser.photoURL || null,
          });
        }
      } else {
        navigate('/signin');
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [navigate, location]);

  const checkFreeTrialEligibility = async (userId, phoneNumber) => {
    if (!phoneNumber) {
      setIsEligibleForFreeTrial(false);
      return false;
    }
    
    try {
      // Check if user has any existing bookings
      const bookingsRef = collection(db, 'bookings');
      const q = query(
        bookingsRef,
        where('userId', '==', userId)
      );
      const querySnapshot = await getDocs(q);
      
      if (!querySnapshot.empty) {
        setIsEligibleForFreeTrial(false);
        return false;
      }
      
      // Normalize phone number to E.164 format before comparison
      // Firebase Auth stores phone numbers in E.164 format (+91XXXXXXXXXX)
      // But our Firestore user profile stores it in 10-digit format (XXXXXXXXXX)
      let normalizedPhone = phoneNumber;
      
      // If it's already in E.164 format, use it as is
      if (phoneNumber.startsWith('+91') && phoneNumber.length === 13) {
        normalizedPhone = phoneNumber;
      } 
      // If it's in 10-digit format, convert to E.164
      else if (phoneNumber.length === 10 && /^\d+$/.test(phoneNumber)) {
        normalizedPhone = '+91' + phoneNumber;
      }
      // If it's in any other format, try to extract digits and convert
      else {
        const digitsOnly = phoneNumber.replace(/\D/g, '');
        if (digitsOnly.length === 10) {
          normalizedPhone = '+91' + digitsOnly;
        } else if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
          normalizedPhone = '+' + digitsOnly;
        }
      }
      
      // Check if phone number has been used for a free trial
      const phoneQuery = query(
        bookingsRef,
        where('phoneNumber', '==', normalizedPhone)
      );
      const phoneQuerySnapshot = await getDocs(phoneQuery);
      
      const eligible = phoneQuerySnapshot.empty;
      setIsEligibleForFreeTrial(eligible);
      return eligible;
    } catch (error) {
      console.error('Error checking free trial eligibility:', error);
      setIsEligibleForFreeTrial(false);
      return false;
    }
  };

  const showNotification = (message, type = 'info') => {
    setNotification({ message, type });
  };

  const closeNotification = () => {
    setNotification(null);
  };

  const handlePayment = async (e) => {
    e.preventDefault();
    if (!user || !event) return;

    setProcessing(true);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(getApiUrl('/api/bookings/free-trial'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          eventId: String(event.id),
          eventName: event.title || event.name || 'Free Trial',
        }),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success || !result.booking) {
        throw new Error(result.message || result.error || 'Failed to claim free trial.');
      }

      const bookingDataWithId = result.booking;
      setBookingData(bookingDataWithId);
      localStorage.setItem('eventsUpdated', 'true');
      localStorage.setItem('refreshBookings', 'true');
      localStorage.setItem('latestBooking', JSON.stringify(bookingDataWithId));
      setPaymentSuccess(true);
    } catch (error) {
      console.error('Error claiming free trial:', error);
      showNotification(error.message || 'Failed to claim free trial. Please try again.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  // Verified booking is created server-side inside /api/verify-payment (idempotent with webhook)
  const handlePaymentSuccess = async (response) => {
    if (!user || !event) return;

    const verifiedBooking = response && response.booking;
    if (verifiedBooking) {
      setBookingData(verifiedBooking);
      localStorage.setItem('latestBooking', JSON.stringify(verifiedBooking));
    }

    localStorage.setItem('refreshBookings', 'true');
    localStorage.setItem('eventsUpdated', 'true');
    setPaymentSuccess(true);
    showNotification('Payment successful! Your booking is confirmed.', 'success');

    if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    redirectTimerRef.current = setTimeout(() => {
      navigate('/dashboard');
    }, 1500);
  };

  // New function to handle failed Razorpay payment
  const handlePaymentFailure = (error) => {
    console.error('Payment failed:', error);
    showNotification(`Payment failed: ${error.message || 'Please try again'}`, 'error');
    setProcessing(false);
  };

  const formatEventDate = (dateString) => {
    try {
      const date = new Date(dateString);
      return formatDate(date);
    } catch (error) {
      return 'Invalid Date';
    }
  };

  // NEW: Function to download ticket as PDF (import jsPDF only when needed)
  const downloadTicketAsPDF = async () => {
    if (!bookingData || !user || !event) return;
    
    try {
      // Dynamically import jsPDF only when needed
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF();
      
      // Add title
      doc.setFontSize(22);
      doc.setTextColor(241, 90, 36); // Orange color
      doc.text('R&D Event Ticket', 105, 20, null, null, 'center');
      
      // Add event details
      doc.setFontSize(16);
      doc.setTextColor(0, 0, 0);
      doc.text(event.title, 105, 35, null, null, 'center');
      
      doc.setFontSize(12);
      doc.setTextColor(100, 100, 100);
      
      // Format date
      const eventDate = bookingData.eventDate?.toDate ? bookingData.eventDate.toDate() : new Date(bookingData.eventDate);
      const formattedDate = formatDate(eventDate);
      
      doc.text(`${formattedDate} at ${event.time}`, 105, 45, null, null, 'center');
      doc.text(event.location, 105, 52, null, null, 'center');
      
      // Add booking details
      doc.setFontSize(14);
      doc.setTextColor(0, 0, 0);
      doc.text('Booking Details:', 20, 70);
      
      doc.setFontSize(10);
      doc.text(`Booking ID: ${bookingData.id}`, 20, 80);
      doc.text(`Name: ${bookingData.userName || user.name}`, 20, 87);
      doc.text(`Email: ${bookingData.userEmail || user.email}`, 20, 94);
      doc.text(`Phone: ${bookingData.phoneNumber || user.phoneNumber}`, 20, 101);
      
      if (bookingData.isFreeTrial) {
        doc.setTextColor(76, 175, 80); // Green color
        doc.text('FREE TRIAL', 20, 110);
      }
      
      // Capture the QR code from the DOM and add to PDF
      const qrCanvasElement = document.querySelector('.ticket-qr canvas');
      if (qrCanvasElement) {
        // Convert canvas to image
        const qrImage = qrCanvasElement.toDataURL('image/png');
        // Add QR code to PDF
        doc.addImage(qrImage, 'PNG', 20, 135, 50, 50);
      } else {
        // Fallback: Add QR code placeholder text
        doc.setFontSize(12);
        doc.setTextColor(0, 0, 0);
        doc.text('QR Code:', 20, 130);
        doc.rect(20, 135, 50, 50); // QR code placeholder rectangle
      }
      
      doc.setFontSize(8);
      doc.setTextColor(0, 0, 0);
      doc.text('Scan this QR code at the event entrance', 20, 190);
      
      // Add footer
      doc.setFontSize(8);
      doc.setTextColor(150, 150, 150);
      doc.text('Thank you for booking with R&D - Run and Develop', 105, 280, null, null, 'center');
      doc.text('This is an automatically generated ticket', 105, 285, null, null, 'center');
      
      // Save the PDF
      doc.save(`ticket-${event.title.replace(/\s+/g, '_')}-${bookingData.id}.pdf`);
    } catch (error) {
      console.error('Error generating PDF:', error);
      showNotification('Failed to generate PDF. Please try again.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="payments-page">
        <div className="loading-container">
          <p>Loading payment information...</p>
        </div>
      </div>
    );
  }

  if (!user || !event) {
    return (
      <div className="payments-page">
        <div className="error-container">
          <p>Unable to load payment information. Please try again.</p>
          <button onClick={() => navigate('/events')} className="back-btn" type="button">
            Back to Events
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="payments-page">
      {notification && (
        <Notification
          message={notification.message}
          type={notification.type}
          onClose={closeNotification}
        />
      )}
      <div className="payments-container">
        <div className="payment-header">
          <h1>Event Payment</h1>
          <button 
            className="back-btn" 
            onClick={() => navigate('/events')}
            type="button"
          >
            ← Back to Events
          </button>
        </div>

        {paymentSuccess ? (
          <div className="payment-success">
            <div className="success-icon">✓</div>
            <h2>Booking Successful!</h2>
            <p>Your spot has been confirmed for {event.title}.</p>
            
            {/* Display mobile-specific message if needed */}
            {isMobile && (
              <div className="mobile-notice">
                <p>📱 For the best experience on mobile, you can download your ticket as PDF below.</p>
              </div>
            )}
            
            {/* Display the ticket immediately after booking */}
            {bookingData && (
              <div className="ticket-display">
                <h3>Your Ticket</h3>
                <div className="ticket-content">
                  <div className="ticket-qr">
                    <QRCodeCanvas
                      value={`${window.location.origin}/ticket?id=${encodeURIComponent(bookingData.id)}`}
                      size={isMobile ? 100 : 128}
                      aria-label="Event ticket QR code"
                    />
                  </div>
                  <div className="ticket-details">
                    <p><strong>Event:</strong> {bookingData.eventName}</p>
                    <p><strong>Date:</strong> {formatDate(toDate(bookingData.eventDate))}</p>
                    <p><strong>Time:</strong> {bookingData.eventTime}</p>
                    <p><strong>Location:</strong> {bookingData.eventLocation}</p>
                    <p><strong>Booking ID:</strong> {bookingData.id}</p>
                    <p><strong>Name:</strong> {bookingData.userName || user.name}</p>
                    <p><strong>Email:</strong> {bookingData.userEmail || user.email}</p>
                    <p><strong>Phone:</strong> {bookingData.phoneNumber || user.phoneNumber}</p>
                    {bookingData.isFreeTrial && <p className="free-trial-tag">FREE TRIAL</p>}
                  </div>
                </div>
              </div>
            )}
            
            {/* Move ticket actions outside of ticket display to ensure visibility */}
            {bookingData && (
              <div className="ticket-actions">
                <button onClick={downloadTicketAsPDF} className="download-pdf-btn" type="button">
                  Download as PDF
                </button>
                <button 
                  onClick={() => {
                    // Clear the new booking flag
                    localStorage.removeItem('newBooking');
                    navigate('/dashboard');
                  }} 
                  className="view-dashboard-btn"
                  type="button"
                >
                  View in Dashboard
                </button>
              </div>
            )}
            
            <div className="success-message">
              <p>🎉 Congratulations on your booking!</p>
              <p>You can view all your tickets in your dashboard.</p>
            </div>
            
            {/* Prominent View Dashboard Button - always visible without scrolling */}
            {bookingData && (
              <div className="prominent-dashboard-button">
                <button 
                  onClick={() => {
                    // Clear the new booking flag
                    localStorage.removeItem('newBooking');
                    navigate('/dashboard');
                  }} 
                  className="view-dashboard-btn prominent"
                  type="button"
                >
                  View Your Tickets in Dashboard
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="payment-content">
            {/* Event Details */}
            <div className="event-details-card">
              <h2>Event Details</h2>
              <div className="event-info">
                <h3>{event.title || event.name}</h3>
                <p className="event-date">{formatEventDate(event.date)}</p>
                <p className="event-time">{event.time}</p>
                <p className="event-location">{event.location}</p>
                <div className="event-description">
                  <p>{event.description}</p>
                </div>
                <div className="event-price">
                  {isEligibleForFreeTrial ? (
                    <div className="free-trial-badge">
                      <span>FREE TRIAL</span>
                      <p>You're eligible for a free trial!</p>
                    </div>
                  ) : (
                    <div className="price">
                      <span>₹{Number.isFinite(Number(event.price)) && Number(event.price) > 0 ? Number(event.price) : 99}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Payment Form */}
            <div className="payment-form-card">
              <h2>{isEligibleForFreeTrial ? 'Confirm Your Free Trial' : 'Payment Information'}</h2>
              
              {isEligibleForFreeTrial ? (
                <div className="free-trial-confirmation">
                  <p>🎉 Congratulations! You're eligible for a free trial.</p>
                  <p>Click the button below to confirm your free spot for this event.</p>
                  <button 
                    onClick={handlePayment} 
                    className="pay-now-btn"
                    disabled={processing}
                    type="button"
                  >
                    {processing ? 'Confirming...' : 'Claim Your Free Trial'}
                  </button>
                </div>
              ) : PAYMENTS_ENABLED ? (
                <div className="razorpay-payment-section">
                  <p>Complete your payment of ₹{Number.isFinite(Number(event.price)) && Number(event.price) > 0 ? Number(event.price) : 99} using Razorpay:</p>
                  <PaymentButton
                    amount={Number.isFinite(Number(event.price)) && Number(event.price) > 0 ? Number(event.price) : 99}
                    eventName={event.title || event.name || 'Community Event'}
                    eventId={String(event.id)}
                    onPaymentSuccess={handlePaymentSuccess}
                    onPaymentFailure={handlePaymentFailure}
                  />
                  <div className="payment-security-note">
                    <p>🔒 Secure payment processing powered by Razorpay</p>
                  </div>
                </div>
              ) : (
                <div className="razorpay-payment-section">
                  <p>Online payments are temporarily disabled. Please check back soon or reach out on Instagram to reserve your spot.</p>
                  <button
                    onClick={() => navigate('/events')}
                    className="back-btn"
                    type="button"
                  >
                    ← Back to Events
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Payments;