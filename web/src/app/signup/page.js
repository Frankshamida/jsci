'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import './signup.css';
import { useBranding } from '@/components/BrandingProvider';
import useBrandFit from '@/components/useBrandFit';
import GoogleSignInButton from '@/components/GoogleSignInButton';
import { clearReturn, peekReturn, rememberReturn, saveViewer, takeReturn } from '@/lib/viewer';
import { markArrival, markWelcome, returnPlan } from '@/lib/returnPlan';
import { draftLine, readDraft } from '@/lib/bookingForm';

const WELCOME_VERSES = [
  { verse: 'Therefore, if anyone is in Christ, the new creation has come: The old has gone, the new is here!', reference: '2 Corinthians 5:17' },
  { verse: 'For I know the plans I have for you, declares the Lord, plans to prosper you and not to harm you, plans to give you hope and a future.', reference: 'Jeremiah 29:11' },
  { verse: 'See, I am doing a new thing! Now it springs up; do you not perceive it?', reference: 'Isaiah 43:19' },
  { verse: 'The Lord bless you and keep you; the Lord make his face shine on you and be gracious to you.', reference: 'Numbers 6:24-26' },
  { verse: 'You are a chosen people, a royal priesthood, a holy nation, God\'s special possession.', reference: '1 Peter 2:9' },
  { verse: 'And we know that in all things God works for the good of those who love him.', reference: 'Romans 8:28' },
  { verse: 'The joy of the Lord is your strength.', reference: 'Nehemiah 8:10' },
  { verse: 'Delight yourself in the Lord, and he will give you the desires of your heart.', reference: 'Psalm 37:4' },
];

export default function SignupPage() {
  const router = useRouter();
  const brand = useBranding();
  const lockup = useBrandFit(brand.name, brand.navSub);
  const [darkMode, setDarkMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [alert, setAlert] = useState({ message: '', type: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordStrength, setPasswordStrength] = useState({ level: '', text: '' });
  const [confirmError, setConfirmError] = useState('');
  // Every problem under its own box, all at once (not one alert at a time).
  const [errors, setErrors] = useState({});
  // A booking form typed on /church-services before signing up.
  const [savedBooking, setSavedBooking] = useState(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showSignupSplash, setShowSignupSplash] = useState(false);
  const [splashName, setSplashName] = useState('');
  const [splashVerse, setSplashVerse] = useState(WELCOME_VERSES[0]);

  const [form, setForm] = useState({
    firstname: '', lastname: '', birthdate: '',
    email: '', password: '', confirmPassword: '',
    terms: false,
  });

  // Sent here from a page that needs an account (?next=/sunday-service): after the
  // account is made and signed in, the login page goes back there.
  const [returnTo, setReturnTo] = useState(null);
  useEffect(() => {
    rememberReturn(new URLSearchParams(window.location.search).get('next'));
    const plan = returnPlan(peekReturn(), null);
    setReturnTo(plan);
    const slug = plan?.kind === 'book-form' ? (plan.href.match(/^\/book-a-service\/([^/?#]+)/) || [])[1] : null;
    if (slug) {
      let key = slug;
      try { key = decodeURIComponent(slug); } catch { /* as it is */ }
      const { draft } = readDraft(key);
      if (draft?.name) setSavedBooking({ name: draft.name, line: [draftLine(draft), draft.where === 'venue' ? 'At your venue' : 'At the church'].filter(Boolean).join(' · ') });
    }
    // The account opens straight onto the dashboard: have it ready.
    router.prefetch('/dashboard');
  }, [router]);

  // Restore form data from sessionStorage (when returning from T&C page)
  useEffect(() => {
    const saved = sessionStorage.getItem('signupFormData');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setForm(parsed);
        // Recalculate password strength if password was saved
        if (parsed.password) {
          let strength = 0;
          if (parsed.password.length >= 8) strength++;
          if (/[a-z]/.test(parsed.password) && /[A-Z]/.test(parsed.password)) strength++;
          if (/\d/.test(parsed.password)) strength++;
          if (/[^a-zA-Z\d]/.test(parsed.password)) strength++;
          if (strength <= 1) setPasswordStrength({ level: 'weak', text: 'Weak password' });
          else if (strength <= 3) setPasswordStrength({ level: 'medium', text: 'Medium password' });
          else setPasswordStrength({ level: 'strong', text: 'Strong password' });
        }
      } catch { /* ignore parse errors */ }
    }
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem('darkModeEnabled') === 'true';
    setDarkMode(saved);
    if (saved) {
      document.body.classList.add('dark-mode');
      document.documentElement.classList.add('dark-mode');
    } else {
      document.body.classList.remove('dark-mode');
      document.documentElement.classList.remove('dark-mode');
    }
  }, []);

  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    localStorage.setItem('darkModeEnabled', next);
    document.body.classList.toggle('dark-mode', next);
    document.documentElement.classList.toggle('dark-mode', next);
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setErrors((prev) => {
      const tied = name === 'password' ? ['password', 'confirmPassword'] : name === 'firstname' || name === 'lastname' ? [name, 'name'] : name === 'email' ? ['email', 'emailTaken'] : [name];
      if (!tied.some((k) => prev[k])) return prev;
      const next = { ...prev };
      tied.forEach((k) => { delete next[k]; });
      return next;
    });
    setForm((prev) => {
      const updated = { ...prev, [name]: type === 'checkbox' ? checked : value };
      // Persist form data for navigation preservation
      sessionStorage.setItem('signupFormData', JSON.stringify(updated));
      return updated;
    });

    if (name === 'password') {
      let strength = 0;
      if (value.length >= 8) strength++;
      if (/[a-z]/.test(value) && /[A-Z]/.test(value)) strength++;
      if (/\d/.test(value)) strength++;
      if (/[^a-zA-Z\d]/.test(value)) strength++;
      if (strength <= 1) setPasswordStrength({ level: 'weak', text: 'Weak password' });
      else if (strength <= 3) setPasswordStrength({ level: 'medium', text: 'Medium password' });
      else setPasswordStrength({ level: 'strong', text: 'Strong password' });
    }

    if (name === 'confirmPassword') {
      setConfirmError(value && form.password !== value ? 'Passwords do not match' : '');
    }
  };

  // Every problem at once, each under its own box, in plain words.
  const validateForm = () => {
    const e = {};
    if (!form.firstname.trim()) e.firstname = 'Enter your first name.';
    if (!form.lastname.trim()) e.lastname = 'Enter your last name.';
    if (!form.birthdate) e.birthdate = 'Enter your birthdate.';
    else {
      const birthdate = new Date(form.birthdate);
      const today = new Date();
      let age = today.getFullYear() - birthdate.getFullYear();
      const monthDiff = today.getMonth() - birthdate.getMonth();
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthdate.getDate())) age--;
      if (Number.isNaN(age) || birthdate > today) e.birthdate = 'Enter a real birthdate.';
      else if (age < 13) e.birthdate = 'You must be at least 13 years old to make an account.';
    }
    if (!form.email.trim()) e.email = 'Enter your email address.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = 'Enter an email like name@example.com.';
    if (!form.password) e.password = 'Create a password.';
    else if (form.password.length < 8) e.password = 'Use at least 8 characters.';
    if (!form.confirmPassword) e.confirmPassword = 'Type the password again.';
    else if (form.password !== form.confirmPassword) e.confirmPassword = 'The passwords do not match.';
    if (!form.terms) e.terms = 'Tick the box to agree to the Terms and Privacy Policy.';
    setErrors(e);
    setConfirmError('');
    const n = Object.keys(e).length;
    if (n) {
      setAlert({ message: n === 1 ? '1 thing needs fixing below.' : `${n} things need fixing below.`, type: 'danger' });
      requestAnimationFrame(() => document.querySelector('.signup-panel-right [aria-invalid="true"]')?.focus());
      return false;
    }
    return true;
  };

  const handleGoogleSignup = async () => {
    if (!form.terms) {
      setErrors((prev) => ({ ...prev, terms: 'Tick the box to agree to the Terms and Privacy Policy before signing up with Google.' }));
      return;
    }
    setGoogleLoading(true);
    setAlert({ message: '', type: '' });
    try {
      const response = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'signup' }),
      });
      const result = await response.json();
      if (result.success && result.url) {
        window.location.href = result.url;
      } else {
        setAlert({ message: 'Google sign-in did not start. Try again, or sign up with your email.', type: 'danger' });
        setGoogleLoading(false);
      }
    } catch (error) {
      console.error('Google signup error:', error);
      setAlert({ message: 'We couldn’t reach Google. Check your connection, or sign up with your email.', type: 'danger' });
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    setLoading(true);
    setAlert({ message: '', type: '' });

    try {
      const response = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const result = await response.json();

      if (result.success && result.user) {
        // Signed in already: straight to where they were going, inside the
        // dashboard, where the welcome window greets them (lib/returnPlan).
        sessionStorage.removeItem('signupFormData');
        if (localStorage.getItem('pendingEventRegistration')) {
          sessionStorage.setItem('justSignedUp', '1');
        }
        saveViewer(result.user);
        const back = takeReturn(null);
        const plan = back ? returnPlan(back, result.user) : null;
        if (plan) markArrival(plan);
        markWelcome(plan);
        router.replace(plan?.href || '/dashboard');
        return;
      }
      if (result.success) {
        sessionStorage.removeItem('signupFormData');
        if (localStorage.getItem('pendingEventRegistration')) {
          sessionStorage.setItem('justSignedUp', '1');
        }
        setSplashName(form.firstname || 'Friend');
        setSplashVerse(WELCOME_VERSES[Math.floor(Math.random() * WELCOME_VERSES.length)]);
        setShowSignupSplash(true);
        setTimeout(() => router.push('/login?email=' + encodeURIComponent(form.email)), 4500);
      } else {
        // Shown where it happened; a fault on our side never shows the
        // server's own words.
        if (result.code === 'EMAIL_TAKEN') {
          setErrors({ email: 'This email already has an account.', emailTaken: true });
          setAlert({ message: '', type: '' });
        } else if (result.code === 'NAME_TAKEN') {
          setErrors({ name: result.message || 'An account with this name already exists.' });
          setAlert({ message: '', type: '' });
        } else if (result.field === 'email' || result.field === 'password') {
          setErrors({ [result.field]: result.field === 'email' ? 'Enter an email like name@example.com.' : 'Use at least 8 characters.' });
          setAlert({ message: '', type: '' });
        } else {
          setAlert({ message: response.status >= 500 || !result.message ? 'We couldn’t make your account just now. Nothing was saved. Please try again in a minute.' : result.message, type: 'danger' });
        }
        setLoading(false);
      }
    } catch (error) {
      console.error('Signup error:', error);
      setAlert({ message: typeof navigator !== 'undefined' && navigator.onLine === false
        ? 'You are offline. Nothing was sent; connect to the internet and try again.'
        : 'We couldn’t reach the server. Nothing was saved. Check your connection and try again.', type: 'danger' });
      setLoading(false);
    }
  };

  return (
    <>
      {/* Signup Success Splash */}
      {showSignupSplash && (
        <div className="signup-splash-overlay">
          {/* Floating particles */}
          <div className="signup-splash-particles">
            {Array.from({ length: 30 }).map((_, i) => (
              <div key={i} className="signup-splash-particle" style={{
                left: `${Math.random() * 100}%`,
                animationDelay: `${Math.random() * 3}s`,
                animationDuration: `${4 + Math.random() * 5}s`,
              }} />
            ))}
          </div>

          {/* Confetti */}
          <div className="signup-splash-confetti">
            {Array.from({ length: 40 }).map((_, i) => (
              <div key={i} className={`signup-splash-confetti-piece confetti-${(i % 5) + 1}`} style={{
                left: `${Math.random() * 100}%`,
                animationDelay: `${Math.random() * 2}s`,
                animationDuration: `${3 + Math.random() * 3}s`,
              }} />
            ))}
          </div>

          <div className="signup-splash-content">
            {/* Animated Logo */}
            <div className="signup-splash-logo-ring">
              <div className="signup-splash-logo-glow"></div>
              <img src="/assets/LOGO.png" alt={brand.full} className="signup-splash-logo" />
            </div>

            {/* Animated Checkmark */}
            <div className="signup-splash-check">
              <svg viewBox="0 0 52 52" className="signup-splash-check-svg">
                <circle cx="26" cy="26" r="25" fill="none" className="signup-splash-check-circle" />
                <path fill="none" d="M14.1 27.2l7.1 7.2 16.7-16.8" className="signup-splash-check-path" />
              </svg>
            </div>

            {/* Welcome Text */}
            <h2 className="signup-splash-greeting">
              Welcome to the family, <span>{splashName}!</span>
            </h2>
            <p className="signup-splash-subtitle">
              Your account has been created successfully 🎉
            </p>

            {/* Verse Card */}
            <div className="signup-splash-verse-card">
              <div className="signup-splash-verse-glow"></div>
              <i className="fas fa-quote-left signup-splash-quote-icon"></i>
              <p className="signup-splash-verse-text">&ldquo;{splashVerse.verse}&rdquo;</p>
              <p className="signup-splash-verse-ref">&mdash; {splashVerse.reference}</p>
            </div>

            {/* Progress bar */}
            <div className="signup-splash-loader">
              <div className="signup-splash-loader-bar"></div>
            </div>
            <p className="signup-splash-redirect">Taking you to sign in...</p>
          </div>
        </div>
      )}

      <button className="dark-mode-toggle" onClick={toggleDarkMode} title="Toggle Dark Mode">
        <i className={`fas ${darkMode ? 'fa-sun' : 'fa-moon'}`}></i>
      </button>

      <a href="/" className="signup-back-link">
        <i className="fas fa-arrow-left"></i> Home
      </a>

      <div className="signup-page">
        <div className="signup-container">
          {/* ---- LEFT PANEL ---- */}
          <div className="signup-panel-left">
            <div className="signup-panel-brand">
              <img src="/assets/LOGO.png" alt={`${brand.full} logo`} />
              <div className={`signup-panel-brand-text ${brand.isPlatform ? 'is-platform' : ''}`} ref={lockup.nameRef}>
                {brand.name}
                <span ref={lockup.subRef}>{brand.navSub}</span>
              </div>
            </div>

            <div className="signup-panel-message">
              <h2>Begin your<br /><em>journey of faith</em></h2>
              <div className="signup-panel-message-sub">
                <p>Join a vibrant community of believers growing together in worship, fellowship, and purpose.</p>
              </div>
              {savedBooking && (
                <div className="signup-saved-booking" role="note">
                  <span className="signup-saved-booking-icon" aria-hidden="true"><i className="far fa-calendar-check"></i></span>
                  <span>
                    <b>Your {savedBooking.name} form is saved</b>
                    {savedBooking.line ? `${savedBooking.line}. ` : ''}After you sign up, it opens in your dashboard, ready to send.
                  </span>
                </div>
              )}
            </div>

            <div className="signup-panel-footer">
              &copy; {new Date().getFullYear()} {brand.owner} &mdash; All Rights Reserved
            </div>
          </div>

          {/* ---- RIGHT PANEL (Form) ---- */}
          <div className="signup-panel-right">
            <h1>Create Account</h1>

            {returnTo && (
              <div className="login-return">
                <span className="login-return-icon"><i className="fas fa-ticket" aria-hidden="true"></i></span>
                <div className="login-return-text"><small>Your account opens on</small><b>{returnTo.chip}</b></div>
                <button
                  type="button"
                  className="login-return-x"
                  onClick={() => { clearReturn(); setReturnTo(null); }}
                  aria-label="Open my dashboard instead"
                  title="Open my dashboard instead"
                >
                  <i className="fas fa-xmark" aria-hidden="true"></i>
                </button>
              </div>
            )}

            {alert.message && (
              <div className={`signup-alert signup-alert-${alert.type}`}>{alert.message}</div>
            )}

            <form onSubmit={handleSubmit} noValidate>
              {/* First & Last Name */}
              <div className="signup-field-row">
                <div className="signup-field">
                  <label className="signup-field-label" htmlFor="su-firstname">First Name</label>
                  <input id="su-firstname" type="text" name="firstname" className={`signup-field-input ${errors.firstname || errors.name ? 'is-bad' : ''}`} placeholder="John" required autoComplete="given-name"
                    aria-invalid={!!(errors.firstname || errors.name) || undefined} aria-describedby={errors.firstname ? 'su-firstname-e' : errors.name ? 'su-name-e' : undefined}
                    value={form.firstname} onChange={handleChange} />
                  {errors.firstname && <div className="signup-field-err" id="su-firstname-e">{errors.firstname}</div>}
                </div>
                <div className="signup-field">
                  <label className="signup-field-label" htmlFor="su-lastname">Last Name</label>
                  <input id="su-lastname" type="text" name="lastname" className={`signup-field-input ${errors.lastname || errors.name ? 'is-bad' : ''}`} placeholder="Doe" required autoComplete="family-name"
                    aria-invalid={!!(errors.lastname || errors.name) || undefined} aria-describedby={errors.lastname ? 'su-lastname-e' : errors.name ? 'su-name-e' : undefined}
                    value={form.lastname} onChange={handleChange} />
                  {errors.lastname && <div className="signup-field-err" id="su-lastname-e">{errors.lastname}</div>}
                </div>
              </div>
              {errors.name && (
                <div className="signup-field-err signup-field-err-box" id="su-name-e" role="alert">
                  {errors.name}{' '}
                  <a href="/login">Log in</a> · <a href="/forgot-password">Forgot password</a>
                </div>
              )}

              {/* Birthdate & Email */}
              <div className="signup-field-row">
                <div className="signup-field">
                  <label className="signup-field-label" htmlFor="su-birthdate">Birthdate</label>
                  <input id="su-birthdate" type="date" name="birthdate" className={`signup-field-input ${errors.birthdate ? 'is-bad' : ''}`} required
                    aria-invalid={!!errors.birthdate || undefined} aria-describedby={errors.birthdate ? 'su-birthdate-e' : undefined}
                    value={form.birthdate} onChange={handleChange} />
                  {errors.birthdate && <div className="signup-field-err" id="su-birthdate-e">{errors.birthdate}</div>}
                </div>
                <div className="signup-field">
                  <label className="signup-field-label" htmlFor="su-email">Email Address</label>
                  <input id="su-email" type="email" name="email" className={`signup-field-input ${errors.email ? 'is-bad' : ''}`} placeholder="john@example.com" required autoComplete="email"
                    aria-invalid={!!errors.email || undefined} aria-describedby={errors.email ? 'su-email-e' : undefined}
                    value={form.email} onChange={handleChange} />
                  {errors.email && (
                    <div className="signup-field-err" id="su-email-e" role={errors.emailTaken ? 'alert' : undefined}>
                      {errors.email}
                      {errors.emailTaken && (
                        <> <a href={`/login?email=${encodeURIComponent(form.email.trim())}`}>Log in instead</a>{returnTo?.place ? `. You will still land on ${returnTo.place}.` : '.'}</>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Password & Confirm Password */}
              <div className="signup-field-row">
                <div className="signup-field">
                  <label className="signup-field-label">Password</label>
                  <div className="signup-field-input-wrap">
                    <input id="su-password" type={showPassword ? 'text' : 'password'} name="password" className={`signup-field-input ${errors.password ? 'is-bad' : ''}`} placeholder="Create password" required autoComplete="new-password"
                      aria-label="Password" aria-invalid={!!errors.password || undefined} aria-describedby={errors.password ? 'su-password-e' : undefined}
                      value={form.password} onChange={handleChange} />
                    <button type="button" className="signup-field-toggle" onClick={() => setShowPassword(!showPassword)}>
                      <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                    </button>
                  </div>
                  <div className={`signup-strength-wrapper ${form.password ? 'visible' : ''}`}>
                    <div className="signup-strength-bar">
                      <div className={`signup-strength-fill strength-${passwordStrength.level}`}></div>
                    </div>
                    <div className="signup-strength-text" style={{ color: passwordStrength.level === 'weak' ? '#dc3545' : passwordStrength.level === 'medium' ? 'var(--secondary)' : '#28a745' }}>
                      {passwordStrength.text}
                    </div>
                  </div>
                  {errors.password && <div className="signup-field-err" id="su-password-e">{errors.password}</div>}
                </div>
                <div className="signup-field">
                  <label className="signup-field-label">Confirm Password</label>
                  <div className="signup-field-input-wrap">
                    <input id="su-confirm" type={showConfirmPassword ? 'text' : 'password'} name="confirmPassword" className={`signup-field-input ${errors.confirmPassword ? 'is-bad' : ''}`} placeholder="Confirm password" required autoComplete="new-password"
                      aria-label="Confirm Password" aria-invalid={!!errors.confirmPassword || undefined} aria-describedby={errors.confirmPassword ? 'su-confirm-e' : undefined}
                      value={form.confirmPassword} onChange={handleChange} />
                    <button type="button" className="signup-field-toggle" onClick={() => setShowConfirmPassword(!showConfirmPassword)}>
                      <i className={`fa-solid ${showConfirmPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                    </button>
                  </div>
                  {errors.confirmPassword
                    ? <div className="signup-field-err" id="su-confirm-e">{errors.confirmPassword}</div>
                    : <div className={`signup-error-text ${confirmError ? 'visible' : ''}`}>{confirmError || '\u00A0'}</div>}
                </div>
              </div>

              {/* Terms */}
              <div className={`signup-terms ${errors.terms ? 'is-bad' : ''}`}>
                <input type="checkbox" id="terms" name="terms" required checked={form.terms} onChange={handleChange}
                  aria-invalid={!!errors.terms || undefined} aria-describedby={errors.terms ? 'su-terms-e' : undefined} />
                <label htmlFor="terms">I agree to the <a href="/terms">Terms of Service</a> and <a href="/privacy-policy">Privacy Policy</a></label>
              </div>
              {errors.terms && <div className="signup-field-err" id="su-terms-e">{errors.terms}</div>}

              {/* Submit */}
              <button type="submit" className="btn-signup" disabled={loading}>
                {loading ? <i className="fas fa-spinner fa-spin"></i> : returnTo?.place ? `Create Account and open ${returnTo.place}` : 'Create Account'}
              </button>
            </form>

            {/* Divider */}
            <div className="signup-divider">
              <span>or</span>
            </div>

            {/* Google */}
            <GoogleSignInButton
              mode="signup"
              dark={darkMode}
              locked={!form.terms}
              onLocked={() => setErrors((prev) => ({ ...prev, terms: 'Tick the box to agree to the Terms and Privacy Policy before signing up with Google.' }))}
              onProblem={() => setAlert({ message: 'Google sign-in did not finish. Try again, or sign up with your email.', type: 'danger' })}
            >
              <button className="btn-google" onClick={handleGoogleSignup} disabled={googleLoading}>
                {googleLoading ? (
                  <i className="fas fa-spinner fa-spin"></i>
                ) : (
                  <>
                    <svg className="google-icon" viewBox="0 0 24 24" width="20" height="20">
                      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                    </svg>
                    <span>Sign up with Google</span>
                  </>
                )}
              </button>
            </GoogleSignInButton>

            {/* Footer */}
            <div className="signup-footer">
              <p>Already have an account? <a href="/login">Sign In</a>{returnTo?.place ? `. It opens on ${returnTo.place} too.` : ''}</p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
