import React, { useState, useEffect, useCallback, useRef } from "react";
import "./Plans.css";
import { FaRunning, FaMoneyBillAlt, FaCalendarAlt, FaCreditCard, FaTimes, FaCheck, FaStar } from "react-icons/fa";
import { Element } from 'react-scroll';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { auth, db } from '../../firebase';
import Notification from '../Notification/Notification';
import SignUpNotification from '../SignUpNotification/SignUpNotification';
import PlanNotification from './PlanNotification';
import FreeTrialNotification from './FreeTrialNotification'; // Add this import
import PaymentButton from '../Payments/PaymentButton';
import { getCurrentUser } from '../../services/paymentService';
import { getApiUrl } from '../../services/apiConfig';
import { getAuthHeaders } from '../../utils/authFetch';
import { toDate } from '../../utils/dateUtils';

// Utility function to check if an event date has passed
const isEventDatePassed = (eventDate) => {
  const eventTime = toDate(eventDate);
  if (!eventTime) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  eventTime.setHours(0, 0, 0, 0);
  return eventTime < today;
};

// Check if a booking was made within the last 5 days (inclusive)
const isBookingWithinCurrentWeek = (bookingDate) => {
  const bookingTime = toDate(bookingDate);
  if (!bookingTime) return false;
  const today = new Date();
  const fiveDaysAgo = new Date(today);
  fiveDaysAgo.setDate(today.getDate() - 5);
  fiveDaysAgo.setHours(0, 0, 0, 0);
  today.setHours(23, 59, 59, 999);
  return bookingTime >= fiveDaysAgo && bookingTime <= today;
};

const PAYMENTS_ENABLED = process.env.REACT_APP_PAYMENTS_ENABLED === 'true';

const Plans = ({ isEmbedded = false }) => {
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [showSignUpNotification, setShowSignUpNotification] = useState(false);
  const [showPlanNotification, setShowPlanNotification] = useState(false);
  const [showFreeTrialNotification, setShowFreeTrialNotification] = useState(false); // Add this state
  const [notification, setNotification] = useState(null);
  const [isEligibleForFreeTrial, setIsEligibleForFreeTrial] = useState(true);
  const [isCheckingFreeTrial, setIsCheckingFreeTrial] = useState(true);
  const [isProcessingFreeTrial, setIsProcessingFreeTrial] = useState(false);
  const [purchasedPlan, setPurchasedPlan] = useState(null);
  const [hasBookedThisWeek, setHasBookedThisWeek] = useState(false);
  const redirectTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);
  
  // Use ref to track last processed bookings to prevent redundant processing
  const lastProcessedBookingsRef = useRef(null);
  const processingRef = useRef(false);

  const checkFreeTrialEligibility = useCallback(async (userId, phoneNumber) => {
    try {
      setIsCheckingFreeTrial(true);
      // Check if user has ANY existing free trial bookings (not just within 24 hours)
      const bookingsRef = collection(db, 'bookings');
      const userQuery = query(bookingsRef, where('userId', '==', userId));
      const userQuerySnapshot = await getDocs(userQuery);
      const hasTrial = userQuerySnapshot.docs.some((d) => {
        const data = d.data();
        return data.isFreeTrial === true || data.mode === 'free_trial' || data.paymentMethod === 'free_trial';
      });
      if (hasTrial) {
        setIsEligibleForFreeTrial(false);
        return false;
      }
      
      // Check if phone number has been used for ANY free trial (not just within 24 hours)
      if (phoneNumber) {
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
        
        const phoneQuery = query(bookingsRef, where('phoneNumber', '==', normalizedPhone));
        const phoneQuerySnapshot = await getDocs(phoneQuery);
        const hasPhoneTrial = phoneQuerySnapshot.docs.some((d) => {
          const data = d.data();
          return data.isFreeTrial === true || data.mode === 'free_trial' || data.paymentMethod === 'free_trial';
        });
        if (hasPhoneTrial) {
          setIsEligibleForFreeTrial(false);
          return false;
        }
      }
      
      setIsEligibleForFreeTrial(true);
      return true;
    } catch (error) {
      console.error('Error checking free trial eligibility:', error);
      // On error (including timeout), conservatively mark ineligible to avoid abuse
      setIsEligibleForFreeTrial(false);
      showNotification("Unable to verify free trial eligibility right now. Please try again shortly.", 'error');
      return false;
    } finally {
      setIsCheckingFreeTrial(false);
    }
  }, []);

  // Fetch latest bookings from Firestore to determine paid status reliably
  // This is now handled in the main auth useEffect to avoid duplicate subscriptions
  // DISABLED: Commented out to prevent duplicate onAuthStateChanged subscriptions
  /*
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        return;
      }
      try {
        const bookings = await firebaseService.getUserBookings(currentUser.uid);
        if (Array.isArray(bookings)) {
          const normalized = bookings.map(b => ({
            id: b.id,
            eventName: b.eventName,
            eventId: b.eventId,
            eventDate: b.eventDate || null,
            eventTime: b.eventTime || '',
            eventLocation: b.eventLocation || '',
            status: b.status || 'confirmed',
            amount: b.amount || 0,
            paymentId: b.paymentId || '',
            mode: b.mode || 'razorpay',
            userId: b.userId,
            userEmail: b.userEmail,
            userName: b.userName,
            phoneNumber: b.phoneNumber,
            bookingDate: b.bookingDate && b.bookingDate.toDate ? b.bookingDate.toDate().toISOString() : (b.bookingDate || null),
            createdAt: b.createdAt && b.createdAt.toDate ? b.createdAt.toDate().toISOString() : (b.createdAt || null)
          }));
          localStorage.setItem('eventBookings', JSON.stringify(normalized));
        }
        const now = new Date();
        const fiveDaysFromNow = new Date(now);
        fiveDaysFromNow.setDate(now.getDate() + 5);
        now.setHours(0,0,0,0);
        fiveDaysFromNow.setHours(23,59,59,999);
        const nonFree = bookings.filter(b => b.mode !== 'free_trial');
        if (nonFree.length > 0) {
          nonFree.sort((a,b) => {
            const ad = (a.bookingDate && a.bookingDate.toDate ? a.bookingDate.toDate() : (a.bookingDate ? new Date(a.bookingDate) : (a.createdAt && a.createdAt.toDate ? a.createdAt.toDate() : new Date(a.createdAt)))) || new Date(0);
            const bd = (b.bookingDate && b.bookingDate.toDate ? b.bookingDate.toDate() : (b.bookingDate ? new Date(b.bookingDate) : (b.createdAt && b.createdAt.toDate ? b.createdAt.toDate() : new Date(b.createdAt)))) || new Date(0);
            return bd - ad;
          });
          const latest = nonFree[0];
          if (latest && latest.eventName) {
            setPurchasedPlan(latest.eventName);
          }
          const latestDateRaw = latest.bookingDate || latest.createdAt;
          let latestDate = null;
          if (latestDateRaw) {
            latestDate = latestDateRaw.toDate ? latestDateRaw.toDate() : new Date(latestDateRaw);
          }
          if (latestDate) {
            latestDate.setHours(0,0,0,0);
            setHasBookedThisWeek(latestDate >= now && latestDate <= fiveDaysFromNow);
          } else {
            setHasBookedThisWeek(false);
          }
        } else {
          setPurchasedPlan(null);
          setHasBookedThisWeek(false);
        }
      } catch (err) {
        console.error('Error fetching bookings from Firestore:', err);
      }
    });
    return () => unsubscribe();
  }, []);
  */

  // Function to check if user has booked within the last 24 hours based on plan (excluding free trials)
  const hasBookedRecently = useCallback((planName) => {
    // Get bookings from localStorage
    const localBookings = JSON.parse(localStorage.getItem('eventBookings') || '[]');
    
    if (!localBookings || localBookings.length === 0) {
      return false;
    }
    
    // Get current time for comparison
    const now = new Date();
    const twentyFourHoursAgo = new Date(now.getTime() - (24 * 60 * 60 * 1000)); // 24 hours ago
    
    // Check if any booking was made within the last 24 hours for this plan (excluding free trials)
    return localBookings.some(booking => {
      // Skip free trial bookings
      if (booking.mode === 'free_trial') {
        return false;
      }
      
      // Check if booking matches the plan name
      if (booking.eventName !== planName) {
        return false;
      }
      
      // Check if booking was made within the last 24 hours
      const bookingDate = booking.bookingDate || booking.createdAt;
      if (bookingDate) {
        let bookingTime;
        if (bookingDate.toDate && typeof bookingDate.toDate === 'function') {
          bookingTime = bookingDate.toDate();
        } else if (bookingDate instanceof Date) {
          bookingTime = bookingDate;
        } else {
          bookingTime = new Date(bookingDate);
        }
        
        return bookingTime >= twentyFourHoursAgo && bookingTime <= now;
      }
      
      return false;
    });
  }, []);

  // Function to check if user has booked a monthly plan within the last 30 days (excluding free trials)
  const hasBookedMonthlyRecently = useCallback(() => {
    // Get bookings from localStorage
    const localBookings = JSON.parse(localStorage.getItem('eventBookings') || '[]');
    
    if (!localBookings || localBookings.length === 0) {
      return false;
    }
    
    // Get current time for comparison
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - (30 * 24 * 60 * 60 * 1000)); // 30 days ago
    
    // Check if any booking was made within the last 30 days for Monthly Membership (excluding free trials)
    return localBookings.some(booking => {
      // Skip free trial bookings
      if (booking.mode === 'free_trial') {
        return false;
      }
      
      // Check if booking is for Monthly Membership
      if (booking.eventName !== 'Monthly Membership') {
        return false;
      }
      
      // Check if booking was made within the last 30 days
      const bookingDate = booking.bookingDate || booking.createdAt;
      if (bookingDate) {
        let bookingTime;
        if (bookingDate.toDate && typeof bookingDate.toDate === 'function') {
          bookingTime = bookingDate.toDate();
        } else if (bookingDate instanceof Date) {
          bookingTime = bookingDate;
        } else {
          bookingTime = new Date(bookingDate);
        }
        
        return bookingTime >= thirtyDaysAgo && bookingTime <= now;
      }
      
      return false;
    });
  }, []);

  // Check free trial eligibility when component mounts and user changes
  useEffect(() => {
    let isMounted = true;
    
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!isMounted || processingRef.current) return;
      
      processingRef.current = true;
      
      if (currentUser) {
        // Check eligibility on both landing page and dashboard pages
        try {
          await checkFreeTrialEligibility(currentUser.uid, currentUser.phoneNumber || '');
          
          if (!isMounted) {
            processingRef.current = false;
            return;
          }
          
          // Always check for recent bookings regardless of page
          // Check if there's a recent booking to set purchasedPlan
          const localBookings = JSON.parse(localStorage.getItem('eventBookings') || '[]');
          
          // Check if bookings have actually changed
          const bookingsKey = JSON.stringify(localBookings);
          if (lastProcessedBookingsRef.current === bookingsKey) {
            processingRef.current = false;
            return;
          }
          lastProcessedBookingsRef.current = bookingsKey;
          
          if (localBookings.length > 0) {
            // Filter out passed events
            const activeBookings = localBookings.filter(booking => !isEventDatePassed(booking.eventDate));
            
            if (activeBookings.length > 0) {
              // Get the most recent active booking
              const mostRecentBooking = activeBookings.reduce((latest, current) => {
                const latestDate = new Date(latest.bookingDate || latest.createdAt);
                const currentDate = new Date(current.bookingDate || current.createdAt);
                return currentDate > latestDate ? current : latest;
              });
              
              // Only update if the value has changed
              setPurchasedPlan(prev => {
                const newPlan = mostRecentBooking.eventName || 'Unknown Plan';
                return prev !== newPlan ? newPlan : prev;
              });
              
              // Check if user has booked within the current week (5 days), excluding free trials
              const hasBookingThisWeek = localBookings.some(booking => 
                booking.mode !== 'free_trial' &&
                isBookingWithinCurrentWeek(booking.bookingDate || booking.createdAt)
              );
              
              setHasBookedThisWeek(prev => prev !== hasBookingThisWeek ? hasBookingThisWeek : prev);
            } else {
              // All events have passed, reset purchased plan
              setPurchasedPlan(prev => prev !== null ? null : prev);
              setHasBookedThisWeek(prev => prev !== false ? false : prev);
            }
          } else {
            // No bookings, reset purchased plan - only update if needed
            setPurchasedPlan(prev => prev !== null ? null : prev);
            setHasBookedThisWeek(prev => prev !== false ? false : prev);
          }
          
          // Also check for a new booking that might have been set
          const newBooking = localStorage.getItem('newBooking');
          if (newBooking) {
            try {
              const booking = JSON.parse(newBooking);
              // Set the purchased plan regardless of event date
              setPurchasedPlan(prev => {
                const newPlan = booking.eventName || 'Unknown Plan';
                return prev !== newPlan ? newPlan : prev;
              });
              
              // Set that user has booked this week
              setHasBookedThisWeek(prev => prev !== true ? true : prev);
            } catch (e) {
              console.error('Error parsing new booking:', e);
            }
          }
        } catch (error) {
          console.error('Error in useEffect while checking eligibility:', error);
          showNotification("There was an issue checking your plan eligibility. Please refresh the page.", 'error');
        } finally {
          processingRef.current = false;
        }
      } else {
        // Reset eligibility for non-logged in users - only update if needed
        setIsEligibleForFreeTrial(prev => prev !== true ? true : prev);
        setPurchasedPlan(prev => prev !== null ? null : prev);
        setHasBookedThisWeek(prev => prev !== false ? false : prev);
        processingRef.current = false;
      }
    });

    return () => {
      isMounted = false;
      processingRef.current = false;
      unsubscribe();
    };
  }, [checkFreeTrialEligibility]); // Removed other dependencies that cause re-renders

  // Add useEffect to check for refresh flags when component mounts - DISABLED to prevent loops
  // This functionality is now handled in the main auth useEffect
  // useEffect(() => {
  //   const checkForRefreshFlags = () => {
  //     // ... refresh flag logic ...
  //   };
  //   checkForRefreshFlags();
  // }, []);

  // Check for changes in bookings and events - DISABLED to prevent infinite loops
  // This functionality is now handled in the main auth useEffect
  // useEffect(() => {
  //   const checkForBookingChanges = () => {
  //     // ... booking change logic ...
  //   };
  //   const interval = setInterval(checkForBookingChanges, 10000);
  //   return () => clearInterval(interval);
  // }, []);

  const plansData = [
    {
      icon: <FaRunning />,
      name: "Free Trial",
      subtitle: "For First-Time Participants",
      price: "0",
      duration: "1 Session",
      originalPrice: null,
      popular: false,
      color: "#F15A24",
      freeTrial: true,
      features: [
        "Guided warm-up session",
        "1-hour community run",
        "Light post-run treats",
        "Networking with fellow runners",
        "Basic fitness assessment"
      ],
    },
    {
      icon: <FaMoneyBillAlt />,
      name: "Pay-Per-Run",
      subtitle: "Flexible Sessions",
      price: "99",
      duration: "Per Session",
      originalPrice: "149",
      popular: true,
      color: "#F15A24",
      features: [
        "Guided warm-up & cooldown",
        "1-hour structured run",
        "Healthy energy boosters",
        "Community networking"
        
      ],
    },
    {
      icon: <FaCalendarAlt />,
      name: "Monthly Membership",
      subtitle: "Unlimited Access",
      price: "299",
      duration: "Per Month",
      originalPrice: "499",
      popular: false,
      color: "#F15A24",
      features: [
        "Unlimited weekly runs",
        "Personal fitness consultation",
        "Nutritious post-run meals",
        "Exclusive community events",
        
      ],
    },
  ];

  const showNotification = (message, type = 'info') => {
    setNotification({ message, type });
  };

  const closeNotification = () => {
    setNotification(null);
  };

  const handleSignUpClick = () => {
    setShowSignUpNotification(false);
    setShowPlanNotification(false);
    window.location.href = '/signup';
  };

  const handleCloseSignUpNotification = () => {
    setShowSignUpNotification(false);
  };

  const handleProceedToPayment = () => {
    setShowPlanNotification(false);
    // For free trial, after closing notification, redirect to signup
    if (selectedPlan && selectedPlan.freeTrial) {
      setShowSignUpNotification(true);
    }
  };

  // Modified handleClosePlanNotification to handle the special case
  const handleClosePlanNotification = () => {
    setShowPlanNotification(false);
    setSelectedPlan(null);
  };

  // Handle free trial booking directly
  const handleFreeTrialBooking = async () => {
    try {
      if (isProcessingFreeTrial) {
        return;
      }
      setIsProcessingFreeTrial(true);
      const user = getCurrentUser();
      if (!user) {
        // If no user, redirect to signup
        setShowSignUpNotification(true);
        setIsProcessingFreeTrial(false);
        return;
      }

      // Check eligibility directly on the server and create canonical booking
      const selectedEventStr = localStorage.getItem('selectedEvent');
      let eventInfo = null;
      if (selectedEventStr) {
        try {
          eventInfo = JSON.parse(selectedEventStr);
        } catch (e) {
          console.error('Error parsing selected event:', e);
        }
      }

      const headers = await getAuthHeaders();
      const response = await fetch(getApiUrl('/api/bookings/free-trial'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          eventId: eventInfo ? String(eventInfo.id) : 'plan_free_trial',
          eventName: eventInfo ? (eventInfo.name || eventInfo.title) : 'Free Trial',
        }),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success || !result.booking) {
        if (response.status === 409) {
          setIsEligibleForFreeTrial(false);
          showNotification("You've already claimed your free trial. Upgrade to a paid plan for continued access.", 'info');
          setIsProcessingFreeTrial(false);
          return;
        }
        throw new Error(result.message || result.error || 'Failed to book free trial.');
      }

      const bookingDataWithId = result.booking;
      localStorage.removeItem('selectedEvent');
      localStorage.setItem('refreshBookings', 'true');
      localStorage.setItem('newBooking', JSON.stringify(bookingDataWithId));
      localStorage.setItem('eventsUpdated', 'true');
      localStorage.setItem('latestBooking', JSON.stringify(bookingDataWithId));

      setIsEligibleForFreeTrial(false);
      setPurchasedPlan('Free Trial');
      setShowPlanNotification(false);
      setSelectedPlan(null);
      showNotification('Free trial booked successfully! Enjoy your session.', 'success');

      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = setTimeout(() => {
        window.location.href = '/dashboard';
      }, 1500);
    } catch (error) {
      console.error('Error creating free trial booking:', error);
      showNotification('Failed to book free trial. Please try again.', 'error');
    } finally {
      setIsProcessingFreeTrial(false);
    }
  };

  const handlePayNow = (plan) => {
    const isOnDashboard = isEmbedded;

    if (!plan.freeTrial && !PAYMENTS_ENABLED) {
      showNotification('Online payments are temporarily disabled. Please try the Free Trial or check back soon.', 'info');
      return;
    }
    
    // If user is eligible for free trial and trying to pay for a paid plan, show notification
    if (isEligibleForFreeTrial && !plan.freeTrial) {
      setShowFreeTrialNotification(true);
      return;
    }
    
    if (!isOnDashboard) {
      // On landing page, show signup notification for all plans
      setShowSignUpNotification(true);
    } else {
      // In dashboard, handle differently based on plan type
      if (plan.freeTrial) {
        // For free trial in dashboard, check eligibility first
        if (!isEligibleForFreeTrial) {
          // Show notification that user has already claimed their free trial
          showNotification("You've already claimed your free trial. Upgrade to a paid plan for continued access.", 'info');
          return;
        }
        // For eligible users, directly create the free trial booking
        setSelectedPlan(plan);
        handleFreeTrialBooking();
      } else {
        // For paid plans in dashboard, go directly to payment WITHOUT showing any notification
        setSelectedPlan(plan);
        setShowPaymentModal(true);
      }
    }
  };

  // Function to handle when user wants to claim their free trial
  const handleClaimFreeTrial = () => {
    // Find the free trial plan
    const freeTrialPlan = plansData.find(plan => plan.freeTrial);
    if (freeTrialPlan) {
      // Close the free trial notification
      setShowFreeTrialNotification(false);
      
      if (isEmbedded) {
        setSelectedPlan(freeTrialPlan);
        handleFreeTrialBooking();
      } else {
        // On landing page, show signup notification
        setSelectedPlan(freeTrialPlan);
        setShowSignUpNotification(true);
      }
    }
  };

  // Function to close the free trial notification
  const handleCloseFreeTrialNotification = () => {
    setShowFreeTrialNotification(false);
  };

  // (removed) unused handlers: handleGetFreeTrialFromNotification, showNotificationWithFreeTrialOption

  // Verified booking is written server-side by /api/verify-payment (idempotent with webhook)
  const handlePaymentSuccess = async (response) => {
    setShowPaymentModal(false);

    const bookingDataWithId = response && response.booking;
    if (!bookingDataWithId) {
      const paymentRef = (response && (response.razorpay_payment_id || response.razorpay_order_id)) || 'N/A';
      showNotification(
        `Payment received (ID: ${paymentRef}), but booking confirmation is pending. Please check your dashboard shortly or contact support.`,
        'error'
      );
      return;
    }

    localStorage.removeItem('selectedEvent');
    localStorage.setItem('refreshBookings', 'true');
    localStorage.setItem('newBooking', JSON.stringify(bookingDataWithId));
    localStorage.setItem('eventsUpdated', 'true');
    localStorage.setItem('latestBooking', JSON.stringify(bookingDataWithId));
    localStorage.setItem('forceRefresh', 'true');

    setPurchasedPlan(selectedPlan?.name || bookingDataWithId.eventName || 'Plan');
    closeModal();
    showNotification('Payment successful! Thank you for your purchase.', 'success');

    if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    redirectTimerRef.current = setTimeout(() => {
      window.location.href = '/dashboard';
    }, 1500);
  };

  // Handle failed payment
  const handlePaymentFailure = (error) => {
    console.log('Payment failed:', error);
    // Show error notification using in-app notification
    showNotification('Payment failed. Please try again.', 'error');
  };

  const closeModal = () => {
    setShowPaymentModal(false);
    setSelectedPlan(null);
  };

  const filteredPlansData = plansData;

  return (
    <Element name="plans" className="plans-container">
      {notification && (
        <Notification
          message={notification.message}
          type={notification.type}
          onClose={closeNotification}
        />
      )}
      
      {showSignUpNotification && (
        <SignUpNotification
          onSignUpClick={handleSignUpClick}
          onClose={handleCloseSignUpNotification}
        />
      )}
      
      {showPlanNotification && selectedPlan && !selectedPlan.freeTrial && (
        <PlanNotification
          plan={selectedPlan}
          onSignUpClick={handleSignUpClick}
          onProceedToPayment={handleProceedToPayment}
          onClose={handleClosePlanNotification}
        />
      )}
      
      {showFreeTrialNotification && (
        <FreeTrialNotification
          onClose={handleCloseFreeTrialNotification}
          onClaimFreeTrial={handleClaimFreeTrial}
        />
      )}
      
      <div className="plans-background">
        <div className="blur plans-blur-1"></div>
        <div className="blur plans-blur-2"></div>
      </div>

      <div className="plans-content">
        <div className="plans-header">
          <div className="header-badge">
            <FaStar className="star-icon" />
            <span>Choose Your Plan</span>
          </div>
          <h2 className="main-title">
            <span className="stroke-text">Ready to Start</span>
            <span className="highlight-text">Your Journey</span>
            <span className="stroke-text">With Us</span>
          </h2>
          <p className="subtitle">Select the perfect plan that fits your fitness goals and lifestyle</p>
        </div>

        <div className="plans-grid">
          {filteredPlansData.map((plan, i) => (
            <div 
              key={i} 
              className={`plan-card ${plan.popular ? 'popular' : ''} ${plan.freeTrial && !isEligibleForFreeTrial ? 'disabled' : ''}`}
              style={{ '--plan-color': plan.color }}
            >
              {plan.popular && (
                <div className="popular-badge">
                  <span className="badge-star">★</span>
                  MOST POPULAR
                </div>
              )}
              
              {plan.freeTrial && !isEligibleForFreeTrial && (
                <div className="plan-disabled-overlay">
                  <div className="disabled-message">Already Claimed</div>
                </div>
              )}
              
              <div className="plan-header">
                <div className="plan-icon" style={{ color: plan.color }}>
                  {plan.icon}
                </div>
                <div className="plan-title">
                  <h3>{plan.name}</h3>
                  <div className="plan-subtitle">{plan.subtitle}</div>
                </div>
              </div>
              
              <div className="price-section">
                <div className="current-price-wrapper">
                  <span className="currency">₹</span>
                  <span className="current-price">{plan.price}</span>
                  {plan.duration && (
                    <span className="duration">/{plan.duration}</span>
                  )}
                </div>
              </div>
              
              <div className="features-section">
                <div className="features-title">What's Included</div>
                <ul className="features-list">
                  {plan.features.map((feature, j) => (
                    <li key={j} className="feature-item">
                      <FaCheck className="check-icon" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>
              
              <div className="plan-footer">
                <button
                  className={`cta-button ${plan.freeTrial ? 'free-trial' : ''} ${plan.popular ? 'popular-btn' : ''} ${(plan.freeTrial && (isCheckingFreeTrial || !isEligibleForFreeTrial || isProcessingFreeTrial)) ? 'disabled' : ''} ${(!plan.freeTrial && (!PAYMENTS_ENABLED || hasBookedRecently(plan.name) || ((purchasedPlan && purchasedPlan !== 'Free Trial')) || hasBookedThisWeek)) ? 'disabled' : ''}`}
                  onClick={() => handlePayNow(plan)}
                  disabled={((plan.freeTrial && (isCheckingFreeTrial || !isEligibleForFreeTrial || isProcessingFreeTrial)) || (!plan.freeTrial && (!PAYMENTS_ENABLED || hasBookedRecently(plan.name) || ((purchasedPlan && purchasedPlan !== 'Free Trial')) || hasBookedThisWeek)))}
                >
                  <span className="button-text">
                    {plan.freeTrial ? (isEligibleForFreeTrial ? "Start Free Trial" : "Already Claimed") :
                     !PAYMENTS_ENABLED ? "Coming Soon" :
                     (hasBookedThisWeek ?
                       (hasBookedMonthlyRecently() ? "Booked for a month" : "Booked for this week") :
                      ((purchasedPlan && purchasedPlan !== 'Free Trial') ?
                        (hasBookedMonthlyRecently() ? "Booked for a month" : "Booked for this week") :
                        (hasBookedRecently(plan.name) ?
                          (plan.name === 'Monthly Membership' ? "Booked for a month" : "Booked for this week") :
                          "Choose Plan")))}
                  </span>
                  <div className="button-arrow">→</div>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Enhanced Payment Modal */}
      {showPaymentModal && (
        <div className="payment-modal-overlay" onClick={closeModal}>
          <div className="payment-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title-section">
                <h3>Complete Your Purchase</h3>
                <p>Secure payment with Razorpay</p>
              </div>
              <button className="close-button" onClick={closeModal}>
                <FaTimes />
              </button>
            </div>
            
            <div className="modal-body">
              <div className="selected-plan-card">
                <div className="plan-summary">
                  <div className="plan-info">
                    <h4>{selectedPlan?.name}</h4>
                    <p>{selectedPlan?.subtitle || 'Subscription Plan'}</p>
                  </div>
                  <div className="price-summary">
                    <span className="final-price">₹{selectedPlan?.price}</span>
                  </div>
                </div>
              </div>
              
              {/* Razorpay Payment Integration */}
              <div className="payment-methods-section">
                <h5>COMPLETE PAYMENT</h5>
                <div className="payment-grid">
                  <div className="payment-method-card credit-card-method">
                    <div className="method-header">
                      <div className="method-icon">
                        <FaCreditCard />
                      </div>
                      <div className="method-details">
                        <span className="method-name">Card, UPI, Netbanking &amp; Wallets</span>
                        <span className="method-description">Pay securely via Razorpay Checkout</span>
                      </div>
                    </div>
                    <div className="method-footer">
                      <PaymentButton
                        amount={parseInt(selectedPlan?.price, 10)}
                        eventName={selectedPlan?.name}
                        eventId={(() => {
                          try {
                            const sel = JSON.parse(localStorage.getItem('selectedEvent') || 'null');
                            if (sel && sel.id) return String(sel.id);
                          } catch {}
                          return `plan_${(selectedPlan?.name || '').toLowerCase().replace(/\s+/g, '_')}`;
                        })()}
                        onPaymentSuccess={handlePaymentSuccess}
                        onPaymentFailure={handlePaymentFailure}
                      />
                    </div>
                  </div>
                </div>
                
                <div className="security-note">
                  <FaCheck className="security-icon" />
                  <span>Secure payment processing powered by Razorpay</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </Element>
  );
};

export default Plans;