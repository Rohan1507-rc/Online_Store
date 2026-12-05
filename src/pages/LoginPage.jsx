import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Icon } from '../components/Icon.jsx';
import { getDefaultHomePath } from '../utils/roleRouting.js';
import {
  DHULE_RESTRICTION_MESSAGE,
  normalizePincode,
  isServiceablePincode,
} from '../utils/serviceArea.js';

const STAFF_ROLES = [
  { role: 'Customer', email: 'customer@sudhirshop.in' },
  { role: 'Order Viewer', email: 'viewer@sudhirshop.in' },
  { role: 'Store Manager', email: 'inventory@sudhirshop.in' },
  { role: 'Rate Manager', email: 'pricing@sudhirshop.in' },
  { role: 'Customer Support', email: 'support@sudhirshop.in' },
  { role: 'Delivery Rider', email: 'rider@sudhirshop.in' },
  { role: 'Owner', email: 'admin@sudhirshop.in' },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const { user, login, register, forgotPassword, resetPassword, requestOtp, verifyOtp } = useAuth();
  const navigate = useNavigate();

  // Views: 'login' | 'register' | 'forgot' | 'otp'
  const [view, setView] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registration fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [pincode, setPincode] = useState('424001');

  // Forgot password fields
  const [forgotStep, setForgotStep] = useState(1);
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Phone OTP fields
  const [otpStep, setOtpStep] = useState(1);
  const [otpPhone, setOtpPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');

  // Feedback & modal helpers
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);
  const [showRoleList, setShowRoleList] = useState(true);
  const [infoModal, setInfoModal] = useState(null);

  useEffect(() => {
    if (user) {
      navigate(getDefaultHomePath(user), { replace: true });
    }
  }, [user, navigate]);

  const switchView = (nextView) => {
    setView(nextView);
    setFeedback({ type: '', text: '' });
    setShowPassword(false);
    if (nextView === 'forgot') {
      setForgotStep(1);
      setResetCode('');
      setNewPassword('');
      setConfirmPassword('');
    }
    if (nextView === 'otp') {
      setOtpStep(1);
      setOtpCode('');
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password.trim()) {
      setFeedback({ type: 'error', text: 'Enter both your email address and password to continue.' });
      return;
    }
    if (!EMAIL_RE.test(trimmedEmail)) {
      setFeedback({ type: 'error', text: 'Check your email address format.' });
      return;
    }
    setBusy(true);
    setFeedback({ type: 'info', text: 'Signing you in to Sudhir Super Shop...' });
    try {
      const loggedUser = await login(trimmedEmail, password);
      navigate(getDefaultHomePath(loggedUser), { replace: true });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Invalid email or password.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !phone.trim() || !password) {
      setFeedback({ type: 'error', text: 'Complete your name, mobile number, email, and password.' });
      return;
    }
    if (!EMAIL_RE.test(email.trim())) {
      setFeedback({ type: 'error', text: 'Check your email address format.' });
      return;
    }
    if (password.length < 8) {
      setFeedback({ type: 'error', text: 'Password must be at least 8 characters.' });
      return;
    }
    const cleanPin = normalizePincode(pincode);
    if (!isServiceablePincode(cleanPin)) {
      setFeedback({ type: 'error', text: DHULE_RESTRICTION_MESSAGE });
      return;
    }
    setBusy(true);
    setFeedback({ type: 'info', text: 'Creating your Sudhir Super Shop account...' });
    try {
      const created = await register({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        address: address.trim(),
        pincode: cleanPin,
      });
      navigate(getDefaultHomePath(created), { replace: true });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleForgotRequest = async (e) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setFeedback({ type: 'error', text: 'Check your email address format.' });
      return;
    }
    setBusy(true);
    try {
      const res = await forgotPassword(email.trim());
      setForgotStep(2);
      const codeNote = res.devCode ? ` Local verification code: ${res.devCode}` : '';
      setFeedback({ type: 'info', text: `${res.message}${codeNote}` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    if (resetCode.trim().length !== 6) {
      setFeedback({ type: 'error', text: 'Enter the 6-digit verification code.' });
      return;
    }
    if (newPassword.length < 8) {
      setFeedback({ type: 'error', text: 'Password must be at least 8 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', text: 'Passwords do not match.' });
      return;
    }
    setBusy(true);
    try {
      const res = await resetPassword({
        email: email.trim(),
        code: resetCode.trim(),
        newPassword,
      });
      switchView('login');
      setPassword('');
      setFeedback({ type: 'info', text: res.message });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleOtpRequest = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await requestOtp(otpPhone);
      setOtpStep(2);
      const codeNote = res.devOtp ? ` Local OTP: ${res.devOtp}` : '';
      setFeedback({ type: 'info', text: `${res.message}${codeNote}` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleOtpVerify = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const loggedUser = await verifyOtp(otpPhone, otpCode);
      navigate(getDefaultHomePath(loggedUser), { replace: true });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleQuickFill = async (demoEmail) => {
    setEmail(demoEmail);
    setPassword('Sudhir@123');
    switchView('login');
    setBusy(true);
    try {
      const loggedUser = await login(demoEmail, 'Sudhir@123');
      navigate(getDefaultHomePath(loggedUser), { replace: true });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    'w-full rounded-[8px] border-[1.5px] border-[#BECAB7] bg-white pl-10 pr-4 py-2.5 font-login-body text-[14px] leading-[20px] text-[#171D15] placeholder:text-[#3F4A3C] focus:border-[#006714] focus:ring-1 focus:ring-[#006714] focus:outline-none transition-colors duration-100 ease-out';

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#F5FBEE] text-[#171D15] font-login-body antialiased">
      {/* Top Brand Bar (exact Stitch header) */}
      <header className="w-full border-b border-[#BECAB7] bg-[#F8CB46] text-[#241A00]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2 sm:gap-4">
          <Link
            to="/"
            className="flex items-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#006714] rounded"
          >
            <img
              src="/assets/login-logo.png"
              alt="Sudhir Super Shop logo"
              className="w-9 h-9 sm:w-10 sm:h-10 object-contain rounded bg-white p-0.5 shrink-0"
            />
            <div className="flex flex-col">
              <span className="font-login-display text-[16px] font-semibold text-[#241A00] leading-tight">
                Sudhir Super Shop
              </span>
              <span className="hidden sm:block font-login-body text-[12px] text-[#241A00]">
                Express Grocery Delivery
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-4 shrink-0">
            <span
              role="status"
              className="inline-flex items-center gap-1 sm:gap-1.5 rounded-full bg-[#006714] text-white px-2.5 sm:px-3 py-1 font-login-body text-[12px] font-bold shrink-0"
            >
              <Icon name="bolt" className="text-[15px] sm:text-[16px]" />
              <span className="sm:hidden">10 mins</span>
              <span className="hidden sm:inline">10-min delivery</span>
            </span>
          </div>
        </div>
      </header>

      {/* Main Single-Column Editorial Form */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-6 sm:py-12">
        <div className="w-full max-w-[440px] flex flex-col gap-4 sm:gap-6">
          {/* Editorial Intro */}
          <div className="flex flex-col items-start sm:items-center text-left sm:text-center gap-1 sm:gap-2">
            <h1 className="font-login-display font-bold text-[30px] leading-[36px] tracking-[-0.25px] sm:text-[40px] sm:leading-[48px] sm:tracking-[-0.5px] text-[#171D15]">
              {view === 'register'
                ? 'Create your account'
                : view === 'forgot'
                ? 'Reset your password'
                : view === 'otp'
                ? 'Sign in with phone OTP'
                : 'Fresh groceries in minutes'}
            </h1>
            <p className="font-login-body text-[14px] leading-[20px] text-[#3F4A3C] max-w-prose">
              {view === 'register' ? (
                'Register as a customer to shop fresh groceries with 10-minute delivery.'
              ) : view === 'forgot' ? (
                'Verify your email to receive a one-time reset code and choose a new password.'
              ) : view === 'otp' ? (
                'Enter your registered mobile number to receive a 6-digit login OTP.'
              ) : (
                <>
                  <span className="sm:hidden">
                    Sign in to reorder daily staples and track live deliveries.
                  </span>
                  <span className="hidden sm:inline">
                    Sign in to reorder daily essentials, track live riders, and unlock express checkout.
                  </span>
                </>
              )}
            </p>
          </div>

          {/* Auth Card (exact Stitch outlined card — zero shadow, 1.5px border) */}
          <article className="rounded-[8px] bg-white border-[1.5px] border-[#BECAB7] p-4 sm:p-8 flex flex-col gap-4 sm:gap-6">
            {view === 'login' && (
              <>
                {/* Direct Google & Phone OTP Buttons */}
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setFeedback({
                        type: 'info',
                        text: 'Google OAuth is unavailable in local mode. Sign in with your email & password or phone OTP below.',
                      })
                    }
                    className="w-full inline-flex items-center justify-center gap-2 rounded-[8px] bg-white text-[#171D15] border-[1.5px] border-[#BECAB7] px-4 py-3 font-login-body text-[14px] font-bold transition-colors duration-100 ease-out hover:bg-[#EFF6E9] hover:border-[#6F7A6A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#006714]"
                  >
                    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => switchView('otp')}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-[8px] bg-white text-[#171D15] border-[1.5px] border-[#BECAB7] px-4 py-3 font-login-body text-[14px] font-bold transition-colors duration-100 ease-out hover:bg-[#EFF6E9] hover:border-[#6F7A6A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#006714]"
                  >
                    <Icon name="smartphone" className="text-[20px] text-[#006714]" />
                    <span>Continue with phone OTP</span>
                  </button>
                </div>

                {/* Divider */}
                <div className="flex items-center gap-2 sm:gap-4">
                  <div className="flex-1 h-px bg-[#BECAB7]" />
                  <span className="font-login-body text-[12px] font-bold text-[#3F4A3C]">
                    or sign in with email
                  </span>
                  <div className="flex-1 h-px bg-[#BECAB7]" />
                </div>

                {/* Email & Password Form */}
                <form onSubmit={handleLoginSubmit} className="flex flex-col gap-4" noValidate>
                  <label className="flex flex-col gap-1 w-full">
                    <span className="font-login-body text-[12px] font-bold text-[#171D15]">
                      Email address
                    </span>
                    <div className="relative flex items-center">
                      <span className="absolute left-3 pointer-events-none text-[#3F4A3C] flex items-center">
                        <Icon name="mail" className="text-[19px]" />
                      </span>
                      <input
                        id="email-input"
                        type="email"
                        required
                        autoComplete="email"
                        inputMode="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="priya.sharma@domain.com"
                        className={inputClass}
                      />
                    </div>
                  </label>

                  <div className="flex flex-col gap-1 w-full">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="password-input"
                        className="font-login-body text-[12px] font-bold text-[#171D15]"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => switchView('forgot')}
                        className="font-login-body text-[12px] font-bold text-[#006714] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#006714] rounded"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative flex items-center">
                      <span className="absolute left-3 pointer-events-none text-[#3F4A3C] flex items-center">
                        <Icon name="lock" className="text-[19px]" />
                      </span>
                      <input
                        id="password-input"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className={`${inputClass} pr-11`}
                      />
                      <button
                        id="toggle-password"
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1.5 inline-flex items-center justify-center rounded p-1.5 text-[#3F4A3C] hover:bg-[#EFF6E9] hover:text-[#171D15] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#006714] transition-colors duration-100"
                      >
                        <Icon
                          name={showPassword ? 'visibility_off' : 'visibility'}
                          className="text-[19px]"
                        />
                      </button>
                    </div>
                  </div>

                  {feedback.text && (
                    <p
                      role="status"
                      className={`font-login-body text-[12px] leading-[18px] ${
                        feedback.type === 'error' ? 'text-[#BA1A1A] font-semibold' : 'text-[#006E16] font-semibold'
                      }`}
                    >
                      {feedback.text}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-[8px] bg-[#006714] text-white px-6 py-3 font-login-body text-[14px] font-bold transition-colors duration-100 ease-out hover:bg-[#0C831F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#006714] disabled:opacity-60"
                  >
                    <span>{busy ? 'Signing in...' : 'Sign in to shop'}</span>
                  </button>
                </form>

                <div className="pt-2 border-t border-[#BECAB7] flex items-center justify-center gap-1.5">
                  <span className="font-login-body text-[12px] text-[#3F4A3C]">
                    New to Sudhir Super Shop?
                  </span>
                  <button
                    type="button"
                    onClick={() => switchView('register')}
                    className="font-login-body text-[12px] font-bold text-[#006714] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#006714] rounded"
                  >
                    Create account
                  </button>
                </div>
              </>
            )}

            {view === 'register' && (
              <>
                <form onSubmit={handleRegisterSubmit} className="flex flex-col gap-3.5" noValidate>
                  <label className="flex flex-col gap-1 w-full">
                    <span className="font-login-body text-[12px] font-bold text-[#171D15]">Full name</span>
                    <div className="relative flex items-center">
                      <span className="absolute left-3 pointer-events-none text-[#3F4A3C] flex items-center">
                        <Icon name="person" className="text-[19px]" />
                      </span>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Priya Sharma"
                        className={inputClass}
                      />
                    </div>
                  </label>

                  <label className="flex flex-col gap-1 w-full">
                    <span className="font-login-body text-[12px] font-bold text-[#171D15]">Mobile number</span>
                    <div className="relative flex items-center">
                      <span className="absolute left-3 pointer-events-none text-[#3F4A3C] flex items-center">
                        <Icon name="smartphone" className="text-[19px]" />
                      </span>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98450 00000"
                        className={inputClass}
                      />
                    </div>
                  </label>

                  <label className="flex flex-col gap-1 w-full">
                    <span className="font-login-body text-[12px] font-bold text-[#171D15]">Email address</span>
                    <div className="relative flex items-center">
                      <span className="absolute left-3 pointer-events-none text-[#3F4A3C] flex items-center">
                        <Icon name="mail" className="text-[19px]" />
                      </span>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="priya.sharma@domain.com"
                        className={inputClass}
                      />
                    </div>
                  </label>

                  <div className="flex flex-col gap-1 w-full">
                    <label htmlFor="reg-password" className="font-login-body text-[12px] font-bold text-[#171D15]">
                      Password (min 8 characters)
                    </label>
                    <div className="relative flex items-center">
                      <span className="absolute left-3 pointer-events-none text-[#3F4A3C] flex items-center">
                        <Icon name="lock" className="text-[19px]" />
                      </span>
                      <input
                        id="reg-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a strong password"
                        className={`${inputClass} pr-11`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1.5 inline-flex items-center justify-center rounded p-1.5 text-[#3F4A3C] hover:bg-[#EFF6E9]"
                      >
                        <Icon name={showPassword ? 'visibility_off' : 'visibility'} className="text-[19px]" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <label className="col-span-2 flex flex-col gap-1">
                      <span className="font-login-body text-[12px] font-bold text-[#171D15]">
                        Delivery address (Dhule)
                      </span>
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Flat, street, area in Dhule"
                        className="w-full rounded-[8px] border-[1.5px] border-[#BECAB7] bg-white px-3 py-2 text-[14px] focus:border-[#006714] focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-login-body text-[12px] font-bold text-[#171D15]">PIN code</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={pincode}
                        onChange={(e) => setPincode(e.target.value)}
                        placeholder="424001"
                        className="w-full rounded-[8px] border-[1.5px] border-[#BECAB7] bg-white px-3 py-2 font-login-mono text-[13px] focus:border-[#006714] focus:outline-none"
                      />
                    </label>
                  </div>
                  <p className="font-login-body text-[11.5px] text-[#3F4A3C]">
                    Service available in <strong>Dhule city only</strong> (PIN codes <strong>424001</strong> and <strong>424002</strong>).
                  </p>
                  {normalizePincode(pincode).length > 0 &&
                    normalizePincode(pincode).length >= 6 &&
                    !isServiceablePincode(pincode) && (
                      <p role="alert" className="font-login-body text-[12px] font-semibold text-[#BA1A1A]">
                        {DHULE_RESTRICTION_MESSAGE}
                      </p>
                    )}

                  {feedback.text && (
                    <p
                      role="status"
                      className={`font-login-body text-[12px] leading-[18px] ${
                        feedback.type === 'error' ? 'text-[#BA1A1A] font-semibold' : 'text-[#006E16] font-semibold'
                      }`}
                    >
                      {feedback.text}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-[8px] bg-[#006714] text-white px-6 py-3 font-login-body text-[14px] font-bold hover:bg-[#0C831F] transition-colors disabled:opacity-60"
                  >
                    {busy ? 'Creating account...' : 'Create account'}
                  </button>
                </form>

                <div className="pt-2 border-t border-[#BECAB7] flex items-center justify-center gap-1.5">
                  <span className="font-login-body text-[12px] text-[#3F4A3C]">Already have an account?</span>
                  <button
                    type="button"
                    onClick={() => switchView('login')}
                    className="font-login-body text-[12px] font-bold text-[#006714] hover:underline"
                  >
                    Sign in
                  </button>
                </div>
              </>
            )}

            {view === 'forgot' && (
              <>
                {forgotStep === 1 ? (
                  <form onSubmit={handleForgotRequest} className="flex flex-col gap-4" noValidate>
                    <label className="flex flex-col gap-1 w-full">
                      <span className="font-login-body text-[12px] font-bold text-[#171D15]">
                        Registered email address
                      </span>
                      <div className="relative flex items-center">
                        <span className="absolute left-3 pointer-events-none text-[#3F4A3C] flex items-center">
                          <Icon name="mail" className="text-[19px]" />
                        </span>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="priya.sharma@domain.com"
                          className={inputClass}
                        />
                      </div>
                    </label>

                    {feedback.text && (
                      <p
                        role="status"
                        className={`font-login-body text-[12px] ${
                          feedback.type === 'error' ? 'text-[#BA1A1A] font-semibold' : 'text-[#006E16] font-semibold'
                        }`}
                      >
                        {feedback.text}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full rounded-[8px] bg-[#006714] text-white px-6 py-3 font-login-body text-[14px] font-bold hover:bg-[#0C831F] disabled:opacity-60"
                    >
                      {busy ? 'Sending code...' : 'Send verification code'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleResetSubmit} className="flex flex-col gap-3.5" noValidate>
                    <label className="flex flex-col gap-1 w-full">
                      <span className="font-login-body text-[12px] font-bold text-[#171D15]">
                        6-digit verification code
                      </span>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        placeholder="123456"
                        className="w-full rounded-[8px] border-[1.5px] border-[#BECAB7] bg-white px-3 py-2.5 font-login-mono text-[14px] tracking-widest focus:border-[#006714] focus:outline-none"
                      />
                    </label>

                    <div className="flex flex-col gap-1 w-full">
                      <label className="font-login-body text-[12px] font-bold text-[#171D15]">
                        New password (min 8 characters)
                      </label>
                      <div className="relative flex items-center">
                        <span className="absolute left-3 pointer-events-none text-[#3F4A3C] flex items-center">
                          <Icon name="lock" className="text-[19px]" />
                        </span>
                        <input
                          type={showNewPassword ? 'text' : 'password'}
                          required
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Enter new password"
                          className={`${inputClass} pr-11`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((v) => !v)}
                          aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-1.5 inline-flex items-center justify-center rounded p-1.5 text-[#3F4A3C]"
                        >
                          <Icon name={showNewPassword ? 'visibility_off' : 'visibility'} className="text-[19px]" />
                        </button>
                      </div>
                    </div>

                    <label className="flex flex-col gap-1 w-full">
                      <span className="font-login-body text-[12px] font-bold text-[#171D15]">
                        Confirm new password
                      </span>
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        className="w-full rounded-[8px] border-[1.5px] border-[#BECAB7] bg-white px-3 py-2.5 text-[14px] focus:border-[#006714] focus:outline-none"
                      />
                    </label>

                    {feedback.text && (
                      <p
                        role="status"
                        className={`font-login-body text-[12px] ${
                          feedback.type === 'error' ? 'text-[#BA1A1A] font-semibold' : 'text-[#006E16] font-semibold'
                        }`}
                      >
                        {feedback.text}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full rounded-[8px] bg-[#006714] text-white px-6 py-3 font-login-body text-[14px] font-bold hover:bg-[#0C831F] disabled:opacity-60"
                    >
                      {busy ? 'Updating...' : 'Reset password'}
                    </button>
                  </form>
                )}

                <div className="pt-2 border-t border-[#BECAB7] flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => switchView('login')}
                    className="font-login-body text-[12px] font-bold text-[#006714] hover:underline"
                  >
                    Back to sign in
                  </button>
                </div>
              </>
            )}

            {view === 'otp' && (
              <>
                {otpStep === 1 ? (
                  <form onSubmit={handleOtpRequest} className="flex flex-col gap-4" noValidate>
                    <label className="flex flex-col gap-1 w-full">
                      <span className="font-login-body text-[12px] font-bold text-[#171D15]">
                        Registered mobile number
                      </span>
                      <div className="relative flex items-center">
                        <span className="absolute left-3 pointer-events-none text-[#3F4A3C] flex items-center">
                          <Icon name="smartphone" className="text-[19px]" />
                        </span>
                        <input
                          type="tel"
                          required
                          value={otpPhone}
                          onChange={(e) => setOtpPhone(e.target.value)}
                          placeholder="+91 98450 23190"
                          className={inputClass}
                        />
                      </div>
                    </label>

                    {feedback.text && (
                      <p
                        role="status"
                        className={`font-login-body text-[12px] ${
                          feedback.type === 'error' ? 'text-[#BA1A1A] font-semibold' : 'text-[#006E16] font-semibold'
                        }`}
                      >
                        {feedback.text}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full rounded-[8px] bg-[#006714] text-white px-6 py-3 font-login-body text-[14px] font-bold hover:bg-[#0C831F] disabled:opacity-60"
                    >
                      {busy ? 'Sending OTP...' : 'Send 6-digit OTP'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleOtpVerify} className="flex flex-col gap-4" noValidate>
                    <label className="flex flex-col gap-1 w-full">
                      <span className="font-login-body text-[12px] font-bold text-[#171D15]">
                        Enter 6-digit OTP
                      </span>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        placeholder="123456"
                        className="w-full rounded-[8px] border-[1.5px] border-[#BECAB7] bg-white px-3 py-2.5 font-login-mono text-[14px] tracking-widest focus:border-[#006714] focus:outline-none"
                      />
                    </label>

                    {feedback.text && (
                      <p
                        role="status"
                        className={`font-login-body text-[12px] ${
                          feedback.type === 'error' ? 'text-[#BA1A1A] font-semibold' : 'text-[#006E16] font-semibold'
                        }`}
                      >
                        {feedback.text}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full rounded-[8px] bg-[#006714] text-white px-6 py-3 font-login-body text-[14px] font-bold hover:bg-[#0C831F] disabled:opacity-60"
                    >
                      {busy ? 'Verifying...' : 'Verify & sign in'}
                    </button>
                  </form>
                )}

                <div className="pt-2 border-t border-[#BECAB7] flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => switchView('login')}
                    className="font-login-body text-[12px] font-bold text-[#006714] hover:underline"
                  >
                    Sign in with email instead
                  </button>
                </div>
              </>
            )}
          </article>

          {/* Inline Trust Badges (exact Stitch trust badges) */}
          <div className="flex flex-wrap items-center justify-center gap-4 pt-1">
            <div className="inline-flex items-center gap-1.5 text-[#3F4A3C]">
              <Icon name="verified_user" className="text-[16px] sm:text-[18px] text-[#006E16]" />
              <span className="font-login-body text-[12px]">Freshness guaranteed</span>
            </div>
            <div className="hidden sm:inline-flex items-center gap-1.5 text-[#3F4A3C]">
              <Icon name="local_shipping" className="text-[18px] text-[#006E16]" />
              <span className="font-login-body text-[12px]">Doorstep in 10 mins</span>
            </div>
            <div className="inline-flex items-center gap-1.5 text-[#3F4A3C]">
              <Icon name="shield_lock" className="text-[16px] sm:text-[18px] text-[#006E16]" />
              <span className="font-login-body text-[12px]">Encrypted sign-in</span>
            </div>
          </div>

          {/* Temporary 6-Account Test Access Panel */}
          {showRoleList && (
            <div className="rounded-[8px] bg-white border-[1.5px] border-[#BECAB7] p-4 flex flex-col gap-2">
              <div className="flex items-center justify-between border-b border-[#BECAB7] pb-2">
                <div>
                  <span className="font-login-display text-[13px] font-semibold text-[#171D15] block">
                    Temporary 6-Account Test Access
                  </span>
                  <span className="font-login-body text-[11px] text-[#3F4A3C]">
                    Click any role to sign in · Password: <code className="font-login-mono">Sudhir@123</code>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRoleList(false)}
                  className="text-[12px] text-[#3F4A3C] hover:text-[#171D15]"
                >
                  Hide
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {STAFF_ROLES.map((r) => (
                  <button
                    key={r.email}
                    type="button"
                    disabled={busy}
                    onClick={() => handleQuickFill(r.email)}
                    className="text-left px-2.5 py-2 rounded-[6px] border border-[#BECAB7] hover:border-[#006714] hover:bg-[#EFF6E9] transition-colors"
                  >
                    <div className="text-[12px] font-bold text-[#171D15]">{r.role}</div>
                    <div className="font-login-mono text-[11px] text-[#006714] truncate">{r.email}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Minimal Footer (exact Stitch footer) */}
      <footer className="w-full py-3 sm:py-4 px-4 sm:px-6 border-t border-[#BECAB7] bg-white">
        <div className="max-w-[1200px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 sm:gap-4 text-[#3F4A3C]">
          <span className="hidden sm:inline font-login-body text-[12px]">
            Sudhir Super Shop · Daily groceries delivered fast
          </span>
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 font-login-body text-[12px]">
            <button
              type="button"
              onClick={() => setInfoModal('Privacy: Your credentials are salted and hashed with scrypt, and sessions use HTTP-only cookies.')}
              className="hover:text-[#171D15]"
            >
              Privacy
            </button>
            <span className="sm:hidden" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setInfoModal('Terms: 10-minute express delivery applies within store service zones with transparent live pricing.')}
              className="hover:text-[#171D15]"
            >
              Terms
            </button>
            <span className="sm:hidden" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setInfoModal('Help: Need assistance with an order or account? Sign in and visit Order Tracking or Customer Support.')}
              className="hover:text-[#171D15]"
            >
              Help
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setShowRoleList((v) => !v)}
              className="font-bold text-[#006714] hover:underline"
            >
              Store roles
            </button>
          </div>
        </div>
      </footer>

      {infoModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => setInfoModal(null)}
        >
          <div
            className="bg-white rounded-[8px] border-[1.5px] border-[#BECAB7] max-w-md w-full p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="font-login-body text-[14px] text-[#171D15] mb-4">{infoModal}</p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="px-4 py-1.5 rounded-[8px] bg-[#006714] text-white text-[13px] font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
