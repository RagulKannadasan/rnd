import { auth } from '../firebase';

export const getCurrentUser = () => {
  const user = auth && auth.currentUser;
  if (!user) return null;

  return {
    uid: user.uid,
    name: user.displayName || 'User',
    email: user.email || '',
    phoneNumber: user.phoneNumber || '',
    photoURL: user.photoURL || null,
  };
};

export const formatAmountForRazorpay = (amount) => {
  return Math.round(Number(amount) * 100);
};

export const validatePaymentData = (data) => {
  const { amount, eventName, eventId } = data || {};
  const numericAmount = Number(amount);

  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return { isValid: false, error: 'Invalid amount' };
  }
  if (!eventName || String(eventName).trim() === '') {
    return { isValid: false, error: 'Event name is required' };
  }
  if (!eventId || String(eventId).trim() === '') {
    return { isValid: false, error: 'Event ID is required' };
  }
  return { isValid: true };
};

const paymentService = {
  getCurrentUser,
  formatAmountForRazorpay,
  validatePaymentData,
};

export default paymentService;
