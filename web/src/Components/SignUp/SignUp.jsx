import React, { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { RecaptchaVerifier, signInWithPhoneNumber, updateProfile, GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { FcGoogle } from "react-icons/fc";
import { auth, db } from "../../firebase";
import firebaseService from "../../services/firebaseService";
import { toLocalDateKey } from "../../utils/dateUtils";
import Notification from "../Notification/Notification";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import "./SignUp.css";

const MIN_AGE = 16;

const SignUp = () => {
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [confirmationResult, setConfirmationResult] = useState(null);
  const [notification, setNotification] = useState(null);
  const [dob, setDob] = useState(null);
  const [timer, setTimer] = useState(0);
  const recaptchaContainerRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (window.recaptchaVerifier) {
      try { window.recaptchaVerifier.clear(); } catch {}
      window.recaptchaVerifier = null;
    }

    if (recaptchaContainerRef.current) {
      try {
        window.recaptchaVerifier = new RecaptchaVerifier(auth, recaptchaContainerRef.current, {
          size: 'invisible',
          callback: () => {},
        });
      } catch (err) {
        console.error('Failed to initialize reCAPTCHA:', err);
      }
    }

    return () => {
      if (window.recaptchaVerifier) {
        try { window.recaptchaVerifier.clear(); } catch {}
        window.recaptchaVerifier = null;
      }
    };
  }, []);

  useEffect(() => {
    if (timer <= 0) return undefined;
    const timeout = setTimeout(() => {
      setTimer((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timeout);
  }, [timer]);

  const showNotification = useCallback((message, type = 'info') => {
    setNotification({ message, type });
  }, []);

  const closeNotification = useCallback(() => {
    setNotification(null);
  }, []);

  const handleGetOtp = async () => {
    if (!/^[6-9]\d{9}$/.test(phone)) {
      showNotification("Please enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.", "error");
      return;
    }

    try {
      const appVerifier = window.recaptchaVerifier;
      if (!appVerifier) {
        throw new Error("reCAPTCHA is not ready. Please refresh the page.");
      }
      const phoneNumber = `+91${phone}`;
      const confirmation = await signInWithPhoneNumber(auth, phoneNumber, appVerifier);
      setConfirmationResult(confirmation);
      setTimer(20);
      showNotification("OTP sent successfully!", "success");
    } catch (error) {
      console.error("Error sending OTP:", error);
      if (window.recaptchaVerifier) {
        try { window.recaptchaVerifier.clear(); } catch {}
        window.recaptchaVerifier = null;
        if (recaptchaContainerRef.current) {
          try {
            window.recaptchaVerifier = new RecaptchaVerifier(auth, recaptchaContainerRef.current, { size: 'invisible' });
          } catch {}
        }
      }
      showNotification(error.message || "Failed to send OTP.", "error");
    }
  };

  // Calculate maximum date (MIN_AGE years ago from today)
  const getMaxDate = () => {
    const today = new Date();
    return new Date(today.getFullYear() - MIN_AGE, today.getMonth(), today.getDate());
  };

  // Calculate minimum date (100 years ago from today)
  const getMinDate = () => {
    const today = new Date();
    return new Date(today.getFullYear() - 100, today.getMonth(), today.getDate());
  };

  const handleDobChange = (date) => {
    setDob(date);

    if (date && date > getMaxDate()) {
      showNotification(`You must be at least ${MIN_AGE} years old to register.`, "error");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);

    if (!dob) {
      showNotification("Please enter your date of birth.", "error");
      setSubmitting(false);
      return;
    }

    if (dob > getMaxDate()) {
      showNotification(`You must be at least ${MIN_AGE} years old to register.`, "error");
      setSubmitting(false);
      return;
    }

    if (!confirmationResult) {
      showNotification("Please get an OTP first.", "error");
      setSubmitting(false);
      return;
    }

    try {
      const userCredential = await confirmationResult.confirm(otp);
      const user = userCredential.user;

      const formData = new FormData(e.target);
      const rawData = Object.fromEntries(formData.entries());

      await updateProfile(user, {
        displayName: rawData.fullname
      });

      // Use local date key (avoids UTC offset shifting DOB back 1 day) and save verified Auth phone
      const formattedDob = toLocalDateKey(dob);
      const verifiedPhone = (user.phoneNumber || '').replace(/^\+91/, '') || phone;

      const userData = {
        displayName: rawData.fullname,
        gender: rawData.gender,
        dateOfBirth: formattedDob,
        profession: rawData.profession,
        phone: verifiedPhone,
        phoneNumber: user.phoneNumber || `+91${verifiedPhone}`,
        emergencyContact: rawData.emergency || '',
        firebase_uid: user.uid,
        joinCrew: !!formData.get("joinCrew"),
        termsAccepted: !!formData.get("termsAccepted"),
      };

      await firebaseService.saveUserProfile(user.uid, userData);

      showNotification("User registered successfully!", "success");
      navigate("/dashboard");
    } catch (error) {
      console.error("Error confirming OTP or registering user:", error);
      showNotification(error.message || "Failed to sign up.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignUp = async () => {
    if (googleSubmitting) return;
    setGoogleSubmitting(true);
    try {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      const user = result.user;

      // Only create default profile for new users — never overwrite existing user fields
      const existingSnap = await getDoc(doc(db, 'users', user.uid));
      if (!existingSnap.exists()) {
        await firebaseService.saveUserProfile(user.uid, {
          displayName: user.displayName || "Runner",
          firebase_uid: user.uid,
          email: user.email || '',
          phoneNumber: user.phoneNumber || '',
          joinCrew: false,
          termsAccepted: false,
        });
      }

      showNotification("Signed in with Google successfully!", "success");
      navigate("/dashboard");
    } catch (err) {
      console.error("Google Sign-Up Error:", err);
      showNotification(err.message || "Google Sign-Up failed. Please try again.", "error");
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleTermsClick = (e) => {
    e.preventDefault();
    navigate('/terms');
  };

  const handleSignInClick = () => {
    navigate("/signin");
  };

  return (
    <div className="register-wrapper">
      <div className="SignUp-background">
        <div className="blur SignUp-blur-1"></div>
        <div className="blur SignUp-blur-2"></div>
      </div>
      <div id="recaptcha-container" ref={recaptchaContainerRef}></div>
      {notification && (
        <Notification
          message={notification.message}
          type={notification.type}
          onClose={closeNotification}
        />
      )}
      <div className="form-box">
        <div className="logo">
          <img src="redlogo.png" alt="logo" className="logo-img" />
        </div>
        <div className="top-buttons">
          <button className="toggle-btn active">Sign Up</button>
          <button className="toggle-btn" onClick={handleSignInClick}>LogIn</button>
        </div>
        <div className="club">
          <h2>Join the club</h2>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group">
              <label>Full Name *</label>
              <input type="text" name="fullname" placeholder="Enter your full name" required />
            </div>
            <div className="form-group">
              <label>Gender *</label>
              <select name="gender" required>
                <option value="">Select Gender</option>
                <option>Male</option>
                <option>Female</option>
                <option>Other</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Date of Birth *</label>
              <div className="date-input-wrapper">
                <DatePicker
                  selected={dob}
                  onChange={handleDobChange}
                  maxDate={getMaxDate()}
                  minDate={getMinDate()}
                  showYearDropdown
                  showMonthDropdown
                  dropdownMode="select"
                  placeholderText="mm/dd/yyyy"
                  className="date-input"
                  required
                />
                <span className="calendar-icon">
                  📅
                </span>
              </div>
            </div>
            <div className="form-group">
              <label>Profession *</label>
              <select name="profession" required>
                <option value="">Select your profession</option>
                <option>Student</option>
                <option>Employee</option>
                <option>Business</option>
                <option>Other</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Phone Number * (10 digits)</label>
              <div style={{ display: 'flex', gap: '10px' }}>
                <input
                  type="tel"
                  name="phone"
                  placeholder="10-digit mobile number"
                  maxLength={10}
                  required
                  style={{ flex: 1 }}
                  value={phone}
                  disabled={Boolean(confirmationResult)}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                />
                <button 
                  type="button" 
                  onClick={handleGetOtp} 
                  className={`get-otp-btn ${confirmationResult ? 'sent' : ''}`}
                  disabled={timer > 0 || phone.length !== 10}
                >
                  {confirmationResult ? (timer > 0 ? `Resend in ${timer}s` : "Resend OTP") : "Get OTP"}
                </button>
              </div>
            </div>
            <div className="form-group">
              <label>Emergency Contact</label>
              <input type="tel" name="emergency" placeholder="Emergency contact number" maxLength={10} />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Enter OTP *</label>
              <input type="text" name="otp" placeholder="Enter the 6-digit OTP" maxLength="6" required value={otp} onChange={(e) => setOtp(e.target.value)} />
            </div>
          </div>
          <div className="form-check">
            <input type="checkbox" name="termsAccepted" required /> I accept the{" "}
            <button type="button" className="link-button" onClick={handleTermsClick}>Terms and Conditions</button>
          </div>
          <div className="form-check">
            <input type="checkbox" name="joinCrew" /> I want to join the crew
          </div>

          <button type="submit" disabled={submitting}>
            {submitting ? "Submitting..." : "Sign Up"}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', margin: '20px 0' }}>
            <div style={{ flex: 1, height: '1px', backgroundColor: 'rgba(255, 255, 255, 0.1)' }}></div>
            <span style={{ color: '#666', padding: '0 10px', fontSize: '14px', fontWeight: 'bold' }}>OR</span>
            <div style={{ flex: 1, height: '1px', backgroundColor: 'rgba(255, 255, 255, 0.1)' }}></div>
          </div>

          <button
            type="button"
            className="btn-SignIn google-btn"
            onClick={handleGoogleSignUp}
            disabled={googleSubmitting}
            style={{ backgroundColor: '#fff', color: '#000', marginTop: '0', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '10px', padding: '12px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}
          >
            <FcGoogle size={20} aria-hidden="true" />
            {googleSubmitting ? 'Signing in...' : 'Sign Up with Google'}
          </button>

          <p className="SignIn-text">
            Already have an account?{" "}
            <button
              type="button"
              className="link-button"
              onClick={(e) => {
                e.preventDefault();
                handleSignInClick();
              }}
            >
              Login
            </button>
          </p>
        </form>
      </div>
    </div>
  );
};

export default SignUp;