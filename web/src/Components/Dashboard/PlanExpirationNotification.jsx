import React, { useEffect, useState } from 'react';
import { toDate, formatDate, toLocalDateKey } from '../../utils/dateUtils';
import './PlanExpirationNotification.css';

const PlanExpirationNotification = ({ bookings, onDismiss }) => {
  const [showNotification, setShowNotification] = useState(false);
  const [expiringPlan, setExpiringPlan] = useState(null);

  useEffect(() => {
    if (!bookings || bookings.length === 0) return;

    const now = new Date();
    const threeDaysFromNow = new Date(now);
    threeDaysFromNow.setDate(threeDaysFromNow.getDate() + 3);

    const isFree = (b) => b.isFreeTrial === true || b.mode === 'free_trial' || b.paymentMethod === 'free_trial';
    const paidBookings = bookings.filter((b) => !isFree(b));
    if (paidBookings.length === 0) return;

    const sortedPaidBookings = [...paidBookings].sort((a, b) => {
      const dateA = toDate(a.bookingDate || a.createdAt) || new Date(0);
      const dateB = toDate(b.bookingDate || b.createdAt) || new Date(0);
      return dateB - dateA;
    });

    const mostRecentPaidBooking = sortedPaidBookings[0];
    let planEndDate = toDate(mostRecentPaidBooking.planExpiresAt);

    if (!planEndDate) {
      const planStartDate = toDate(mostRecentPaidBooking.bookingDate || mostRecentPaidBooking.eventDate);
      if (planStartDate) {
        const planName = String(mostRecentPaidBooking.eventName || '').toLowerCase();
        let planDuration = 30;
        if (planName.includes('week') || planName.includes('pay-per-run')) planDuration = 7;
        else if (planName.includes('year') || planName.includes('annual')) planDuration = 365;
        planEndDate = new Date(planStartDate);
        planEndDate.setDate(planEndDate.getDate() + planDuration);
      }
    }

    if (planEndDate && planEndDate >= now && planEndDate <= threeDaysFromNow) {
      const endKey = toLocalDateKey(planEndDate);
      const todayKey = toLocalDateKey(now);
      const notificationKey = `planExpiration_${mostRecentPaidBooking.id}_${endKey}`;
      try {
        if (localStorage.getItem(notificationKey) !== todayKey) {
          setExpiringPlan({ ...mostRecentPaidBooking, endDate: planEndDate });
          setShowNotification(true);
          localStorage.setItem(notificationKey, todayKey);
        }
      } catch {
        setExpiringPlan({ ...mostRecentPaidBooking, endDate: planEndDate });
        setShowNotification(true);
      }
    }
  }, [bookings]);

  if (!showNotification || !expiringPlan) return null;

  return (
    <div className="plan-expiration-notification">
      <div className="notification-content">
        <div className="notification-icon">⚠️</div>
        <div className="notification-text">
          <h4>Plan Expiring Soon!</h4>
          <p>Your {expiringPlan.eventName || 'plan'} will expire on {formatDate(expiringPlan.endDate)}. Renew now to continue enjoying our services.</p>
        </div>
        <button
          className="notification-close"
          aria-label="Dismiss notification"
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

export default PlanExpirationNotification;
