import { useState, useEffect, useRef } from 'react';
import { Turnstile } from '@marsidev/react-turnstile';
import { supabase } from './supabaseClient';
import './App.css';

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [isSignUp, setIsSignUp] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [captchaToken, setCaptchaToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const turnstileRef = useRef(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
        setIsForgotPassword(false);
        setErrorMsg('');
        setInfoMsg('');
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Fetch user's row from public.profiles whenever session changes
  useEffect(() => {
    if (!session?.user) {
      setProfile(null);
      return;
    }

    const fetchProfile = async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .single();

      if (!error && data) {
        setProfile(data);
      }
    };

    fetchProfile();
  }, [session]);

  const resetFormState = () => {
    setShowPassword(false);
    setErrorMsg('');
    setInfoMsg('');
    turnstileRef.current?.reset();
    setCaptchaToken('');
  };

  const switchMode = (signUpMode) => {
    if (isSignUp === signUpMode && !isForgotPassword) return;
    setIsSignUp(signUpMode);
    setIsForgotPassword(false);
    resetFormState();
  };

  const openForgotPassword = () => {
    setIsForgotPassword(true);
    resetFormState();
  };

  // Send Password Reset Email (Protected by Cloudflare Turnstile)
  const handleForgotPassword = async (e) => {
    e.preventDefault();
    if (!captchaToken) {
      setErrorMsg('Please complete the human verification check first.');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setInfoMsg('');

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
      captchaToken,
    });

    if (error) {
      setErrorMsg(error.message);
    } else {
      setInfoMsg(
        'Password reset link sent! Check your email inbox and click the link to set a new password.'
      );
    }

    turnstileRef.current?.reset();
    setCaptchaToken('');
    setLoading(false);
  };

  // Save New Password after clicking recovery email link
  const handleUpdatePassword = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');

    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (error) {
      setErrorMsg(error.message);
    } else {
      setIsRecoveryMode(false);
      setNewPassword('');
      setShowPassword(false);
    }

    setLoading(false);
  };

  // Email + Password Sign In or Sign Up (Protected by Cloudflare Turnstile)
  const handleEmailAuth = async (e) => {
    e.preventDefault();
    if (!captchaToken) {
      setErrorMsg('Please complete the human verification check first.');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setInfoMsg('');

    if (isSignUp) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          captchaToken,
          data: {
            full_name: fullName.trim() || 'New User',
          },
        },
      });

      if (error) {
        setErrorMsg(error.message);
        turnstileRef.current?.reset();
        setCaptchaToken('');
      } else if (!data.session) {
        setInfoMsg(
          'Account created! Check your inbox to confirm your email, or turn off "Confirm email" in Supabase for instant login.'
        );
        turnstileRef.current?.reset();
        setCaptchaToken('');
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
        options: { captchaToken },
      });

      if (error) {
        setErrorMsg(error.message);
        turnstileRef.current?.reset();
        setCaptchaToken('');
      }
    }

    setLoading(false);
  };

  // Google OAuth Login
  const handleGoogleLogin = async () => {
    if (!captchaToken) {
      setErrorMsg('Please complete the human verification check before continuing with Google.');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setInfoMsg('');

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });

    if (error) {
      setErrorMsg(error.message);
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setIsRecoveryMode(false);
    setShowPassword(false);
    setCaptchaToken('');
  };

  const renderEyeIcon = () =>
    showPassword ? (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    ) : (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    );

  // ==================== PASSWORD RECOVERY VIEW ====================
  if (isRecoveryMode && session) {
    return (
      <div className="app-container">
        <div className="auth-card">
          <div className="card-header">
            <h1>Set New Password</h1>
            <p>Enter a new password for {session.user.email}</p>
          </div>

          {errorMsg && <div className="status-banner status-error">{errorMsg}</div>}

          <form onSubmit={handleUpdatePassword}>
            <div className="form-group">
              <label htmlFor="new-password">New Password</label>
              <div className="password-wrapper">
                <input
                  id="new-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Minimum 6 characters"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
                <button
                  id="toggle-new-password-btn"
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {renderEyeIcon()}
                </button>
              </div>
            </div>

            <button
              id="update-password-btn"
              type="submit"
              className="btn btn-primary"
              disabled={loading}
            >
              {loading ? 'Updating Password...' : 'Save New Password'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ==================== HOME PAGE VIEW ====================
  if (session) {
    const { user } = session;
    const displayName = profile?.full_name || user.user_metadata?.full_name || 'Authenticated User';
    const avatarUrl = profile?.avatar_url || user.user_metadata?.avatar_url;
    const provider = profile?.provider || user.app_metadata?.provider || 'email';

    return (
      <div className="app-container">
        <div className="home-card">
          <div className="status-banner status-success">
            Login Successfully!
          </div>

          <div className="card-header">
            {avatarUrl && <img src={avatarUrl} alt="Profile" className="avatar" />}
            <h1>Welcome, {displayName}</h1>
            <p>Loaded from PostgreSQL profiles table (RLS enabled)</p>
          </div>

          <div className="user-details">
            <p><strong>Email:</strong> {profile?.email || user.email}</p>
            <p><strong>Auth Provider:</strong> {provider.toUpperCase()}</p>
            <p><strong>User ID:</strong> {user.id}</p>
            {profile?.last_login_at && (
              <p><strong>Last Login (DB):</strong> {new Date(profile.last_login_at).toLocaleString()}</p>
            )}
          </div>

          <button id="logout-btn" className="btn btn-logout" onClick={handleLogout}>
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  // ==================== FORGOT PASSWORD VIEW ====================
  if (isForgotPassword) {
    return (
      <div className="app-container">
        <div className="auth-card">
          <div className="card-header">
            <h1>Reset Password</h1>
            <p>Enter your account email to receive a password reset link</p>
          </div>

          {errorMsg && <div className="status-banner status-error">{errorMsg}</div>}
          {infoMsg && <div className="status-banner status-info">{infoMsg}</div>}

          <form onSubmit={handleForgotPassword}>
            <div className="form-group">
              <label htmlFor="reset-email">Email Address</label>
              <input
                id="reset-email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="turnstile-wrapper">
              <Turnstile
                ref={turnstileRef}
                siteKey={import.meta.env.VITE_TURNSTILE_SITE_KEY}
                onSuccess={(token) => setCaptchaToken(token)}
                onExpire={() => setCaptchaToken('')}
                onError={() => setErrorMsg('Cloudflare verification failed to load.')}
              />
            </div>

            <button
              id="send-reset-btn"
              type="submit"
              className="btn btn-primary"
              disabled={loading || !captchaToken}
            >
              {loading ? 'Sending Reset Link...' : 'Send Reset Link'}
            </button>
          </form>

          <button
            id="back-to-signin-btn"
            type="button"
            className="link-btn back-link"
            onClick={() => switchMode(false)}
          >
            Back to Sign In
          </button>
        </div>
      </div>
    );
  }

  // ==================== LOGIN / SIGN UP VIEW ====================
  return (
    <div className="app-container">
      <div className="auth-card">
        <div className="auth-tabs" role="tablist">
          <button
            id="tab-signin"
            type="button"
            role="tab"
            aria-selected={!isSignUp}
            className={`auth-tab ${!isSignUp ? 'active' : ''}`}
            onClick={() => switchMode(false)}
          >
            Sign In
          </button>
          <button
            id="tab-signup"
            type="button"
            role="tab"
            aria-selected={isSignUp}
            className={`auth-tab ${isSignUp ? 'active' : ''}`}
            onClick={() => switchMode(true)}
          >
            Sign Up
          </button>
        </div>

        <div className="card-header">
          <h1>{isSignUp ? 'Create Account' : 'Sign In'}</h1>
          <p>
            {isSignUp
              ? 'Verify you are human to register a new account'
              : 'Verify you are human to access the home page'}
          </p>
        </div>

        {errorMsg && <div className="status-banner status-error">{errorMsg}</div>}
        {infoMsg && <div className="status-banner status-info">{infoMsg}</div>}

        <form onSubmit={handleEmailAuth}>
          {isSignUp && (
            <div className="form-group">
              <label htmlFor="fullname">Full Name</label>
              <input
                id="fullname"
                type="text"
                placeholder="Kasun Perera"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
          )}

          <div className="form-group">
            <label htmlFor="email">Email Address</label>
            <input
              id="email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <div className="label-row">
              <label htmlFor="password">Password</label>
              {!isSignUp && (
                <button
                  id="forgot-password-btn"
                  type="button"
                  className="link-btn"
                  onClick={openForgotPassword}
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="password-wrapper">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Minimum 6 characters"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                id="toggle-password-btn"
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {renderEyeIcon()}
              </button>
            </div>
          </div>

          <div className="turnstile-wrapper">
            <Turnstile
              ref={turnstileRef}
              siteKey={import.meta.env.VITE_TURNSTILE_SITE_KEY}
              onSuccess={(token) => setCaptchaToken(token)}
              onExpire={() => setCaptchaToken('')}
              onError={() => setErrorMsg('Cloudflare verification failed to load.')}
            />
          </div>

          <button
            id="auth-submit-btn"
            type="submit"
            className="btn btn-primary"
            disabled={loading || !captchaToken}
          >
            {loading
              ? isSignUp
                ? 'Creating Account...'
                : 'Signing In...'
              : isSignUp
              ? 'Create Account'
              : 'Sign In with Email'}
          </button>
        </form>

        <div className="divider">
          <span>OR</span>
        </div>

        <button
          id="google-login-btn"
          type="button"
          className="btn btn-google"
          onClick={handleGoogleLogin}
          disabled={loading || !captchaToken}
        >
          <svg width="18" height="18" viewBox="0 0 24 24">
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
          Continue with Google
        </button>
      </div>
    </div>
  );
}
