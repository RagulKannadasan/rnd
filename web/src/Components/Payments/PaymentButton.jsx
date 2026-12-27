import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { getCurrentUser, validatePaymentData } from '../../services/paymentService';
import { getApiUrl } from '../../services/apiConfig';
import { getAuthHeaders } from '../../utils/authFetch';
import { FaCreditCard, FaLock, FaSpinner } from 'react-icons/fa';
import './PaymentButton.css';

// Deduplicated module-level script loader (prevents duplicate script tags when multiple buttons mount)
let razorpayScriptPromise = null;
function ensureRazorpayLoaded() {
  if (typeof window !== 'undefined' && window.Razorpay) {
    return Promise.resolve(true);
  }
  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise((resolve) => {
      const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(!!window.Razorpay), { once: true });
        existing.addEventListener('error', () => {
          razorpayScriptPromise = null;
          resolve(false);
        }, { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(!!window.Razorpay);
      script.onerror = () => {
        razorpayScriptPromise = null;
        resolve(false);
      };
      document.body.appendChild(script);
    });
  }
  return razorpayScriptPromise;
}

const verifyPaymentSignature = async (response, orderId) => {
  const headers = await getAuthHeaders();
  const verificationResponse = await fetch(getApiUrl('/api/verify-payment'), {
    method: 'POST',
    headers,
    body: JSON.stringify({
      razorpay_order_id: orderId,
      razorpay_payment_id: response.razorpay_payment_id,
      razorpay_signature: response.razorpay_signature,
    }),
  });

  const verificationResult = await verificationResponse.json().catch(() => ({}));
  if (!verificationResponse.ok || !verificationResult.success) {
    throw new Error(verificationResult.message || verificationResult.error || 'Payment verification failed.');
  }
  return verificationResult;
};

const PAYMENTS_ENABLED = process.env.REACT_APP_PAYMENTS_ENABLED === 'true';

const PaymentButton = ({ amount, eventName, eventId, onPaymentSuccess, onPaymentFailure }) => {
  const [loading, setLoading] = useState(false);
  const [isPressed, setIsPressed] = useState(false);
  const [razorpayLoaded, setRazorpayLoaded] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    if (!PAYMENTS_ENABLED) return undefined;
    mountedRef.current = true;
    ensureRazorpayLoaded().then((loaded) => {
      if (mountedRef.current) setRazorpayLoaded(loaded);
    });
    return () => {
      mountedRef.current = false;
    };
  }, []);

  if (!PAYMENTS_ENABLED) {
    return (
      <button
        type="button"
        className="payment-button enhanced"
        disabled
        style={{ opacity: 0.65, cursor: 'not-allowed' }}
      >
        <div className="button-content">
          <FaLock className="lock-icon" />
          <span>Payments Temporarily Unavailable</span>
        </div>
      </button>
    );
  }

  const loadRazorpay = async () => {
    if (loading) return;

    const user = getCurrentUser();
    if (!user) {
      if (onPaymentFailure) {
        onPaymentFailure(new Error('Please sign in before making a payment.'));
      }
      return;
    }

    const validation = validatePaymentData({ amount, eventName, eventId });
    if (!validation.isValid) {
      if (onPaymentFailure) {
        onPaymentFailure(new Error(validation.error));
      }
      return;
    }

    setLoading(true);
    let modalOpened = false;

    try {
      const loaded = await ensureRazorpayLoaded();
      if (!loaded || !window.Razorpay) {
        throw new Error('Failed to load Razorpay SDK. Please check your internet connection and try again.');
      }
      if (mountedRef.current) setRazorpayLoaded(true);

      const headers = await getAuthHeaders();
      const response = await fetch(getApiUrl('/api/create-order'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ eventId, eventName }),
      });

      const contentType = response.headers.get('content-type') || '';
      const order = contentType.includes('application/json') ? await response.json() : null;

      if (!response.ok || !order || !order.id) {
        throw new Error((order && (order.message || order.error)) || `Server error ${response.status}`);
      }

      const options = {
        key: process.env.REACT_APP_RAZORPAY_KEY_ID,
        amount: order.amount,
        currency: order.currency,
        name: 'R&D Run and Develop',
        description: `Payment for ${order.eventName || eventName}`,
        image: '/redlogo.png',
        order_id: order.id,
        handler: async function (paymentResponse) {
          try {
            const verification = await verifyPaymentSignature(paymentResponse, order.id);
            if (onPaymentSuccess) {
              onPaymentSuccess({ ...paymentResponse, booking: verification.booking || null });
            }
          } catch (verifyError) {
            console.error('Payment verification failed:', verifyError);
            if (onPaymentFailure) {
              onPaymentFailure(verifyError);
            }
          } finally {
            if (mountedRef.current) setLoading(false);
          }
        },
        prefill: {
          name: user.name || '',
          email: user.email || '',
          contact: user.phoneNumber ? user.phoneNumber.replace('+91', '') : '',
        },
        notes: {
          eventId: order.eventId || eventId,
          userId: user.uid,
        },
        theme: { color: '#F15A24' },
        modal: {
          ondismiss: function () {
            if (mountedRef.current) setLoading(false);
            if (onPaymentFailure) {
              onPaymentFailure(new Error('Payment was cancelled. You can try again when ready.'));
            }
          },
        },
      };

      const rzpInstance = new window.Razorpay(options);
      rzpInstance.on('payment.failed', (failResponse) => {
        if (mountedRef.current) setLoading(false);
        const msg =
          (failResponse && failResponse.error && failResponse.error.description) ||
          'Payment failed. Please try again.';
        if (onPaymentFailure) {
          onPaymentFailure(new Error(msg));
        }
      });

      modalOpened = true;
      rzpInstance.open();
    } catch (error) {
      console.error('Error during payment:', error);
      if (onPaymentFailure) {
        onPaymentFailure(error);
      }
    } finally {
      if (!modalOpened && mountedRef.current) {
        setLoading(false);
      }
    }
  };

  const isOneRupeePayment = Number(amount) === 1;

  return (
    <button
      type="button"
      className={`payment-button enhanced ${isOneRupeePayment ? 'one-rupee' : ''}`}
      onClick={loadRazorpay}
      disabled={loading || !razorpayLoaded}
      onMouseDown={() => setIsPressed(true)}
      onMouseUp={() => setIsPressed(false)}
      onMouseLeave={() => setIsPressed(false)}
      style={{
        transform: isPressed ? 'translateY(1px) scale(0.98)' : 'none',
        transition: 'transform 0.1s ease',
      }}
    >
      {loading ? (
        <div className="button-content">
          <FaSpinner className="spinner-icon" />
          <span>Processing Payment...</span>
        </div>
      ) : (
        <div className="button-content">
          <FaCreditCard className="card-icon" />
          <span>Pay ₹{amount}</span>
          <FaLock className="lock-icon" />
        </div>
      )}
      <div className="payment-disclaimer">
        By making this payment, you agree to our <Link to="/refund-policy" className="disclaimer-link">Refund Policy</Link>
      </div>
    </button>
  );
};

export default PaymentButton;
