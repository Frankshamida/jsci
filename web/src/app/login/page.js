'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import './login.css';
import { useBranding } from '@/components/BrandingProvider';
import useBrandFit from '@/components/useBrandFit';
import GoogleSignInButton from '@/components/GoogleSignInButton';
import TooManyTries from '@/components/errors/TooManyTries';
import { clearReturn, homeFor, peekReturn, readViewer, rememberReturn, takeReturn } from '@/lib/viewer';
import { markArrival, returnPlan } from '@/lib/returnPlan';

const LOGIN_VERSES = [
  { verse: 'The Lord bless you and keep you; the Lord make his face shine on you and be gracious to you.', reference: 'Numbers 6:24-25' },
  { verse: 'I can do all this through him who gives me strength.', reference: 'Philippians 4:13' },
  { verse: 'For I know the plans I have for you, declares the Lord, plans to prosper you and not to harm you.', reference: 'Jeremiah 29:11' },
  { verse: 'The Lord is my shepherd, I lack nothing.', reference: 'Psalm 23:1' },
  { verse: 'Be strong and courageous. Do not be afraid; do not be discouraged, for the Lord your God will be with you wherever you go.', reference: 'Joshua 1:9' },
  { verse: 'Trust in the Lord with all your heart and lean not on your own understanding.', reference: 'Proverbs 3:5' },
  { verse: 'But those who hope in the Lord will renew their strength. They will soar on wings like eagles.', reference: 'Isaiah 40:31' },
  { verse: 'Come to me, all you who are weary and burdened, and I will give you rest.', reference: 'Matthew 11:28' },
];

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginContent />
    </Suspense>
  );
}

function LoginContent() {
  const router = useRouter();
  const brand = useBranding();
  const lockup = useBrandFit(brand.name, brand.navSub);
  const [darkMode, setDarkMode] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [alert, setAlert] = useState({ message: '', type: '' });
  // Too many tries (the API answered 429): { until, total } of the wait.
  const [lock, setLock] = useState(null);
  const [showLoginSplash, setShowLoginSplash] = useState(false);
  const [splashVerse, setSplashVerse] = useState(LOGIN_VERSES[0]);
  const [splashName, setSplashName] = useState('');
  // Going back to the page that asked for a sign-in (see viewer.js).
  // Where the sign-in will take them (lib/returnPlan), shown above the form.
  const [returnTo, setReturnTo] = useState(null);

  const searchParams = useSearchParams();

  // The dashboard is the heaviest page in the app and it is where all but a
  // handful of visits to this one are going. Asking for it now means the code
  // is already in the browser by the time somebody finishes typing a password,
  // so the push after login is a render rather than a download. Without this,
  // the splash ended and the screen sat blank while the bundle came over the
  // wire - which reads as "the login did not work".
  useEffect(() => { router.prefetch('/dashboard'); }, [router]);

  useEffect(() => {
    // Safety net: catch OAuth hash tokens that land on this page
    if (typeof window !== 'undefined' && window.location.hash && window.location.hash.includes('access_token')) {
      const hashParams = window.location.hash.substring(1);
      router.replace(`/auth/callback?mode=login#${hashParams}`);
      return;
    }

    // Sent here from a page that needs an account (the live page sends
    // ?next=/live): go back there after signing in, not to the dashboard.
    const next = searchParams.get('next');
    if (next) rememberReturn(next);
    setReturnTo(returnPlan(peekReturn(), null));

    // Redirect if already logged in
    const userData = JSON.parse(sessionStorage.getItem('userData') || localStorage.getItem('userData') || '{}');
    if (userData.firstname) {
      // A Guest's home is the landing page; everyone else's, the dashboard.
      router.replace(takeReturn(homeFor(userData)));
      return;
    }
    // Remember me fills in the EMAIL only. The password is never kept in the
    // browser - one saved by an older version is removed here.
    try {
      localStorage.removeItem('savedPassword');
      if (localStorage.getItem('rememberMe') === 'true') {
        const savedEmail = localStorage.getItem('savedEmail') || '';
        if (savedEmail) setEmail(savedEmail);
        setRememberMe(true);
      }
    } catch { /* storage unavailable — skip pre-fill */ }
    // Pre-fill email from signup redirect (takes priority over saved credentials)
    const emailParam = searchParams.get('email');
    if (emailParam) {
      setEmail(emailParam);
    }
    // Dark mode
    const saved = localStorage.getItem('darkModeEnabled') === 'true';
    setDarkMode(saved);
    if (saved) {
      document.body.classList.add('dark-mode');
      document.documentElement.classList.add('dark-mode');
    } else {
      document.body.classList.remove('dark-mode');
      document.documentElement.classList.remove('dark-mode');
    }
  }, [router, searchParams]);

  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    localStorage.setItem('darkModeEnabled', next);
    document.body.classList.toggle('dark-mode', next);
    document.documentElement.classList.toggle('dark-mode', next);
  };

  const showAlert = (message, type) => {
    setAlert({ message, type });
  };

  const handleGoogleLogin = async () => {
    setGoogleLoading(true);
    setAlert({ message: '', type: '' });
    try {
      const response = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'login' }),
      });
      const result = await response.json();
      if (result.success && result.url) {
        window.location.href = result.url;
      } else {
        showAlert(result.message || 'Failed to initiate Google sign-in', 'danger');
        setGoogleLoading(false);
      }
    } catch (error) {
      console.error('Google login error:', error);
      showAlert('An error occurred. Please try again.', 'danger');
      setGoogleLoading(false);
    }
  };

  // One way through, whether the timer got there first or somebody tapped.
  // Guarded, because both can happen and a double push flashes the route.
  const splashTimer = useRef(null);
  const leavingRef = useRef(false);
  const goToDashboard = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    if (splashTimer.current) clearTimeout(splashTimer.current);
    // Back to what they were opening - inside the dashboard, with the sidebar.
    const user = readViewer();
    const back = takeReturn(null);
    const plan = back ? returnPlan(back, user) : null;
    if (plan) markArrival(plan);
    router.push(plan?.href || back || homeFor(user));
  }, [router]);

  // A timer that outlives the page would push a route onto a component that is
  // no longer there.
  useEffect(() => () => { if (splashTimer.current) clearTimeout(splashTimer.current); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (rememberMe) {
        localStorage.setItem('rememberMe', 'true');
        localStorage.setItem('savedEmail', email.trim());
      } else {
        localStorage.removeItem('rememberMe');
        localStorage.removeItem('savedEmail');
        localStorage.removeItem('savedPassword');
      }
    } catch { /* storage unavailable — proceed without remembering */ }

    setLoading(true);
    setAlert({ message: '', type: '' });

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const result = await response.json().catch(() => ({}));

      if (response.status === 429) {
        // The wait the server asked for, shown as a countdown (TooManyTries).
        const wait = Math.max(5, Number(result.retryAfter) || Number(response.headers.get('Retry-After')) || 60);
        setLock({ until: Date.now() + wait * 1000, total: wait });
        setLoading(false);
        return;
      }

      if (result.success) {
        sessionStorage.setItem('userData', JSON.stringify(result.data));
        localStorage.setItem('userData', JSON.stringify(result.data));
        setSplashName(result.data.firstname || 'Friend');
        setSplashVerse(LOGIN_VERSES[Math.floor(Math.random() * LOGIN_VERSES.length)]);
        setShowLoginSplash(true);
        // 1.6s, not 3. Three seconds of held screen is a long time when you
        // have already done the only thing you came to do, and it was three
        // seconds BEFORE the dashboard started loading - so the real wait was
        // longer again. The greeting still lands; it just stops outstaying it.
        // Tapping the splash skips the rest (see onClick below).
        splashTimer.current = setTimeout(goToDashboard, 1600);
      } else {
        // In plain words: a wrong password says so, and a fault on our side
        // never shows the server's own text.
        const said = response.status === 401 ? 'That email and password don’t match. Try again, or use Forgot Password.'
          : response.status >= 500 ? 'We couldn’t sign you in just now. Please try again in a minute.'
            : (result.message || 'That email and password don’t match. Try again, or use Forgot Password.');
        showAlert(said, 'danger');
        setLoading(false);
      }
    } catch (error) {
      console.error('Login error:', error);
      showAlert(typeof navigator !== 'undefined' && navigator.onLine === false
        ? 'You are offline. Connect to the internet, then sign in again.'
        : 'We couldn’t reach the server. Check your connection and try again.', 'danger');
      setLoading(false);
    }
  };

  return (
    <>
      {/* Login Success Splash */}
      {showLoginSplash && (
        <div
          className="login-splash-overlay"
          onClick={goToDashboard}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') goToDashboard(); }}
          title="Continue"
        >
          <div className="login-splash-particles">
            {Array.from({ length: 20 }).map((_, i) => (
              <div key={i} className="login-splash-particle" style={{
                left: `${Math.random() * 100}%`,
                animationDelay: `${Math.random() * 2}s`,
                animationDuration: `${3 + Math.random() * 4}s`,
              }} />
            ))}
          </div>
          <div className="login-splash-content">
            <div className="login-splash-logo-ring">
              <div className="login-splash-logo-glow" />
              <img src="/assets/LOGO.png" alt={brand.full} className="login-splash-logo" />
            </div>
            <div className="login-splash-check">
              <svg viewBox="0 0 52 52" className="login-splash-check-svg">
                <circle cx="26" cy="26" r="25" fill="none" className="login-splash-check-circle" />
                <path fill="none" d="M14.1 27.2l7.1 7.2 16.7-16.8" className="login-splash-check-path" />
              </svg>
            </div>
            <h2 className="login-splash-greeting">Welcome back, <span>{splashName}!</span></h2>
            <p className="login-splash-subtitle">You&apos;re signed in successfully</p>
            <div className="login-splash-verse-card">
              <i className="fas fa-quote-left login-splash-quote-icon" />
              <p className="login-splash-verse-text">&ldquo;{splashVerse.verse}&rdquo;</p>
              <p className="login-splash-verse-ref">— {splashVerse.reference}</p>
            </div>
            <div className="login-splash-loader">
              <div className="login-splash-loader-bar" />
            </div>
            <p className="login-splash-redirect">{returnTo ? `Taking you to ${returnTo.phrase}…` : 'Entering your dashboard...'}</p>
          </div>
        </div>
      )}

      <button className="dark-mode-toggle" onClick={toggleDarkMode} title="Toggle Dark Mode">
        <i className={`fas ${darkMode ? 'fa-sun' : 'fa-moon'}`}></i>
      </button>

      <a href="/" className="login-back-link">
        <i className="fas fa-arrow-left"></i> Back to Home
      </a>

      <div className="login-page">
        <div className="login-container">
          {/* Left Panel - Image & Branding */}
          <div className="login-panel-left">
            <div className="login-panel-brand">
              <img src="/assets/LOGO.png" alt={`${brand.full} logo`} />
              <div className={`login-panel-brand-text ${brand.isPlatform ? 'is-platform' : ''}`} ref={lockup.nameRef}>
                {brand.name}
                <span ref={lockup.subRef}>{brand.navSub}</span>
              </div>
            </div>

            <div className="login-panel-message">
              <h2>Welcome back<br /><em>to the family.</em></h2>
              <div className="login-panel-message-sub">
                <p>Access your personalized dashboard and continue your journey.</p>
              </div>
            </div>

            <div className="login-panel-footer">
              &copy; {new Date().getFullYear()} {brand.owner}
            </div>
          </div>

          {/* Right Panel - Login Form */}
          <div className="login-panel-right">
            {lock ? (
              <TooManyTries until={lock.until} total={lock.total} onDone={() => setLock(null)} />
            ) : (
              <>
                <h1>Login</h1>

                {returnTo && (
                  <div className="login-return">
                    <span className="login-return-icon"><i className="fas fa-ticket" aria-hidden="true"></i></span>
                    <div className="login-return-text"><small>After you sign in</small><b>{returnTo.chip}</b></div>
                    <button
                      type="button"
                      className="login-return-x"
                      onClick={() => { clearReturn(); setReturnTo(null); }}
                      aria-label="Go to my dashboard instead"
                      title="Go to my dashboard instead"
                    >
                      <i className="fas fa-xmark" aria-hidden="true"></i>
                    </button>
                  </div>
                )}

                {alert.message && (
                  <div className={`login-alert login-alert-${alert.type}`}>{alert.message}</div>
                )}

                <form onSubmit={handleSubmit}>
                  <div className="login-field">
                    <label className="login-field-label">Email Address</label>
                    <div className="login-field-input-wrap">
                      <input
                        type="email"
                        className="login-field-input"
                        placeholder="name@example.com"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="login-field">
                    <label className="login-field-label">Password</label>
                    <div className="login-field-input-wrap">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        className="login-field-input"
                        placeholder="••••••••"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                      <button type="button" className="login-field-toggle" onClick={() => setShowPassword(!showPassword)}>
                        <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                      </button>
                    </div>
                  </div>

                  <div className="login-options-row">
                    <label className="login-remember">
                      <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                      <span>Remember me</span>
                    </label>
                    <a href="/forgot-password" className="login-forgot">Forgot Password?</a>
                  </div>

                  <button type="submit" className="btn-login" disabled={loading}>
                    {loading ? <div className="spinner" style={{ display: 'block' }}></div> : 'Sign In'}
                  </button>
                </form>

                <div className="login-divider">
                  <span>or</span>
                </div>

                <GoogleSignInButton mode="login" dark={darkMode} onProblem={(message) => showAlert(message, 'danger')}>
                  <button className="btn-google" onClick={handleGoogleLogin} disabled={googleLoading}>
                    {googleLoading ? (
                      <div className="spinner" style={{ display: 'block' }}></div>
                    ) : (
                      <>
                        <svg className="google-icon" viewBox="0 0 24 24" width="22" height="22">
                          <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                          <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                          <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                          <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                        </svg>
                        <span>Continue with Google</span>
                      </>
                    )}
                  </button>
                </GoogleSignInButton>

                <div className="login-footer">
                  <p>Don&apos;t have an account? <a href="/signup">Sign up</a></p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
