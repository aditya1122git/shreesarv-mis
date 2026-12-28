import { useCallback, useEffect, useRef, useState } from 'react';
import { api, beginTabSession } from '../api.js';
import { Icon, ErrorBox } from '../components/UI.jsx';
export default function Login({
  onLogin
}) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [captcha, setCaptcha] = useState(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [captchaLoading, setCaptchaLoading] = useState(true);
  const initialized = useRef(false);
  const [captchaError, setCaptchaError] = useState(null);
  const refreshCaptcha = useCallback(async () => {
    setCaptchaLoading(true);
    setCaptchaAnswer('');
    setCaptchaError(null);
    setCaptcha(null);
    try {
      setCaptcha(await api('/auth/captcha'));
    } catch (err) {
      setCaptchaError(err);
    } finally {
      setCaptchaLoading(false);
    }
  }, []);
  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true;
      beginTabSession();
      refreshCaptcha();
    }
  }, [refreshCaptcha]);
  async function submit(e) {
    e.preventDefault();
    if (!captcha || captchaLoading) return;
    setBusy(true);
    setError(null);
    try {
      onLogin(await api('/auth/login', {
        method: 'POST',
        body: {
          identifier,
          password,
          captchaId: captcha.id,
          captchaAnswer
        }
      }));
    } catch (err) {
      setError(err);
      await refreshCaptcha();
    } finally {
      setBusy(false);
    }
  }
  return <div className="login">
      <aside className="login-story">
        <div className="brand"><img src="/assets/shree-logo.png" alt="Shreesarv Intelligence Tech Pvt Ltd" /></div>
        <div className="login-copy">
          <h1>Secure access to<br />your office workspace.</h1>
          <p>Shreesarv Intelligence Tech Pvt Ltd</p>
        </div>
      </aside>
      <main className="login-form" aria-labelledby="mis-sign-in-title">
        <div>
          <header className="login-card-heading">
            <span className="login-account-icon"><Icon name="user-shield" /></span>
            <h2 id="mis-sign-in-title">MIS sign in</h2>
            <p>Access your Shreesarv workspace securely.</p>
          </header>
          {error && <ErrorBox error={error} />}
          <form onSubmit={submit}>
            <div className="login-field">
              <label className="form-label" htmlFor="identifier">Employee ID or Email<span className="required" aria-hidden="true"> *</span></label>
              <div className="login-input">
                <span className="login-input-icon"><Icon name="user" /></span>
                <input id="identifier" className="form-control" value={identifier} onChange={e => setIdentifier(e.target.value)} autoComplete="username" required />
              </div>
            </div>
            <div className="login-field">
              <label className="form-label" htmlFor="password">Password<span className="required" aria-hidden="true"> *</span></label>
              <div className="login-input">
                <span className="login-input-icon"><Icon name="lock" /></span>
                <input id="password" className="form-control" type={show ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required />
                <button className="login-password-toggle" type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}><Icon name={show ? 'eye-slash' : 'eye'} /></button>
              </div>
            </div>
            <div className="captcha-field" aria-busy={captchaLoading}>
              <label className="form-label" htmlFor="captcha-answer">Security verification<span className="required" aria-hidden="true"> *</span></label>
              <div className="captcha-challenge">
                {captcha ? <img src={captcha.image} alt="CAPTCHA image with five letters and numbers" width="156" height="48" /> : <div className="captcha-placeholder" role="status">{captchaLoading ? 'Loading code...' : 'Code unavailable'}</div>}
                <button type="button" className="captcha-refresh" disabled={captchaLoading || busy} onClick={refreshCaptcha} aria-label="Refresh CAPTCHA" title="Get a new code"><Icon name="arrows-rotate" /></button>
                <input id="captcha-answer" className="form-control" placeholder="Enter code" aria-label="Five-character CAPTCHA code" value={captchaAnswer} onChange={e => setCaptchaAnswer(e.target.value)} autoComplete="off" autoCorrect="off" spellCheck={false} autoCapitalize="none" minLength={5} maxLength={5} required disabled={captchaLoading || !captcha} />
              </div>
              {captchaError && <ErrorBox error={captchaError} retry={refreshCaptcha} />}
            </div>
            <button className="btn btn-primary login-submit" disabled={busy || captchaLoading || !captcha}>{busy ? 'Signing in...' : 'Sign in securely'}</button>
          </form>
          <p className="login-help"><Icon name="lock" /> Need help signing in? Contact your administrator.</p>
        </div>
      </main>
    </div>;
}
