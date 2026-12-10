import React, { useEffect, useRef, useState } from 'react';
import { X, Shield, LogOut, KeyRound, Mail, AlertCircle, CheckCircle2, Copy, ExternalLink, RefreshCw } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AdminAuthState } from '../types';
import {
  endSession,
  fetchAuthorizedDomainDiagnostic,
  firebaseConfigured,
  firebaseCredentialError,
  isUnauthorizedDomainError,
  registerWithEmail,
  signInWithEmail,
  signInWithGoogle,
} from '../services/firebaseClient';
import type { FirebaseDomainDiagnostic } from '../../auth/firebase';
import { clearLocalAdminSession, unlockAdminWithCode } from '../services/siteService';
import { useModalA11y } from './useModalA11y';

interface AuthGateModalProps {
  open: boolean;
  reason?: string;
  user: User | null;
  adminAuth: AdminAuthState;
  onClose: () => void;
  onAdminUnlocked: (next: AdminAuthState) => void;
  onOpenAdminPage: () => void;
  onPostSignInAction?: (signedUser?: User) => void;
}

export const AuthGateModal: React.FC<AuthGateModalProps> = ({
  open,
  reason,
  user,
  adminAuth,
  onClose,
  onAdminUnlocked,
  onOpenAdminPage,
  onPostSignInAction,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminCode, setAdminCode] = useState('');
  const [domainDiag, setDomainDiag] = useState<FirebaseDomainDiagnostic | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  const panelRef = useRef<HTMLDivElement>(null);
  useModalA11y(panelRef, open, onClose);

  useEffect(() => {
    if (!open) {
      setDomainDiag(null);
      setCopiedDomain(false);
    }
  }, [open]);

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    setDomainDiag(null);
    try {
      const signedUser = await signInWithGoogle();
      if (signedUser) {
        setStatusMsg('Operator authenticated.');
        if (onPostSignInAction) {
          onPostSignInAction(signedUser);
        }
      }
      setBusy(false);
    } catch (err) {
      setBusy(false);
      setError(firebaseCredentialError(err));
      if (isUnauthorizedDomainError(err)) {
        setShowEmailForm(true);
        const diag = await fetchAuthorizedDomainDiagnostic();
        setDomainDiag(diag);
      }
    }
  };

  const handleCopyDomain = async (domain: string) => {
    try {
      await navigator.clipboard.writeText(domain);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  };

  const switchToLocalhost = () => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.hostname = 'localhost';
    url.searchParams.set('auth', 'required');
    window.location.href = url.toString();
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      let signedUser: User;
      if (isRegister) {
        signedUser = await registerWithEmail(email, password);
      } else {
        signedUser = await signInWithEmail(email, password);
      }
      setStatusMsg('Operator authenticated.');
      if (onPostSignInAction) {
        onPostSignInAction(signedUser);
      }
    } catch (err) {
      setError(firebaseCredentialError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAdminUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setError('Sign in with Google or email first before entering the admin code.');
      return;
    }
    if (!adminCode.trim()) {
      setError('Enter the administrator access code.');
      return;
    }
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const next = await unlockAdminWithCode(user, adminCode);
      setAdminCode('');
      onAdminUnlocked(next);
      setStatusMsg('Administrator authorization verified.');
      onClose();
      onOpenAdminPage();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    setError(null);
    try {
      clearLocalAdminSession();
      await endSession();
      onAdminUnlocked({ checked: true, isAdmin: false, via: 'none', localSessionToken: null });
      setStatusMsg('Signed out.');
    } catch (err) {
      setError(firebaseCredentialError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-[#181A1E] border border-[#F3F3F3]/15 shadow-2xl focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#F3F3F3]/10 bg-[#101114]">
          <div>
            <p className="font-tactical text-[11px] tracking-[0.24em] text-[#D6A34A] uppercase">
              ATOMIC FRONTLINE // ACCESS CONTROL
            </p>
            <h2 id="auth-modal-title" className="font-display text-2xl font-bold tracking-wider uppercase text-[#F3F3F3]">
              {user ? 'OPERATOR SESSION' : 'SIGN IN TO CONTINUE'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#A0A3A8] hover:text-[#F3F3F3] border border-transparent hover:border-[#F3F3F3]/20"
            aria-label="Close authentication modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {reason && (
            <p className="text-sm text-[#A0A3A8] border-l-2 border-[#D6A34A] pl-3 py-1 bg-[#101114]/60">
              {reason}
            </p>
          )}

          {!firebaseConfigured && (
            <div className="p-3 bg-red-950/50 border border-red-500/40 text-xs text-red-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Firebase Web configuration is missing in environment variables.</span>
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-950/60 border border-red-500/40 text-xs text-red-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {domainDiag && (
            <div className="p-3.5 bg-[#101114] border border-[#D6A34A]/45 text-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-tactical font-bold tracking-[0.16em] uppercase text-[#D6A34A]">
                  FIREBASE DOMAIN DIAGNOSTIC
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyDomain(domainDiag.currentDomain)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#F3F3F3]/15 text-[11px] text-[#F3F3F3] hover:border-[#D6A34A]"
                >
                  <Copy className="w-3 h-3" />
                  {copiedDomain ? 'COPIED' : `COPY ${domainDiag.currentDomain}`}
                </button>
              </div>
              <dl className="space-y-1 text-[11px] text-[#A0A3A8]">
                <div className="flex justify-between gap-2">
                  <dt>Current Hostname:</dt>
                  <dd className="text-[#F3F3F3] font-mono">{domainDiag.currentDomain || 'unknown'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Active Project ID:</dt>
                  <dd className="text-[#F3F3F3] font-mono">{domainDiag.projectId}</dd>
                </div>
                <div>
                  <dt className="mb-0.5">Currently Authorized in Firebase:</dt>
                  <dd className="text-[#F3F3F3]/85 font-mono break-all">
                    {domainDiag.authorizedDomains.length > 0
                      ? domainDiag.authorizedDomains.join(', ')
                      : 'Could not query live list'}
                  </dd>
                </div>
              </dl>
              {!domainDiag.usingEnvOverride && (
                <p className="text-[11px] text-[#D6A34A]/90">
                  Using built-in project defaults ({domainDiag.projectId}). If you added this domain to a different Firebase project, set VITE_FIREBASE_* in Vercel and redeploy.
                </p>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                {domainDiag.isLocalIp && (
                  <button
                    type="button"
                    onClick={switchToLocalhost}
                    className="af-btn-primary px-3 py-1.5 text-[11px] inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3 h-3" />
                    SWITCH TO LOCALHOST
                  </button>
                )}
                <a
                  href={domainDiag.firebaseConsoleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="af-btn-secondary px-3 py-1.5 text-[11px] inline-flex items-center gap-1.5"
                >
                  OPEN FIREBASE SETTINGS
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}

          {statusMsg && (
            <div className="p-3 bg-[#4B5842]/30 border border-[#D6A34A]/40 text-xs text-[#F3F3F3] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#D6A34A] shrink-0 mt-0.5" />
              <span>{statusMsg}</span>
            </div>
          )}

          {user ? (
            <div className="p-4 bg-[#101114] border border-[#F3F3F3]/10 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-lg font-bold tracking-wider uppercase text-[#F3F3F3] truncate">
                    {user.displayName || 'SIGNED-IN OPERATOR'}
                  </p>
                  <p className="text-xs text-[#A0A3A8] truncate">{user.email || user.uid}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSignOut}
                  className="px-3 py-1.5 text-xs font-tactical uppercase tracking-wider border border-[#F3F3F3]/15 text-[#A0A3A8] hover:text-[#F3F3F3] hover:border-[#F3F3F3]/40 inline-flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  SIGN OUT
                </button>
              </div>
              {adminAuth.isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAdminPage();
                  }}
                  className="w-full af-btn-primary py-2.5 text-sm inline-flex items-center justify-center gap-2"
                >
                  <Shield className="w-4 h-4" />
                  OPEN ADMIN DASHBOARD
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                disabled={busy || !firebaseConfigured}
                onClick={handleGoogleSignIn}
                className="w-full py-3 px-4 bg-[#F3F3F3] hover:bg-white text-[#101114] font-display font-bold text-base tracking-[0.12em] uppercase transition-colors flex items-center justify-center gap-3 disabled:opacity-50"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#101114"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                  />
                </svg>
                {busy ? 'AUTHENTICATING...' : 'CONTINUE WITH GOOGLE'}
              </button>

              <button
                type="button"
                onClick={() => setShowEmailForm((v) => !v)}
                className="w-full py-2 text-xs font-tactical uppercase tracking-[0.14em] text-[#A0A3A8] hover:text-[#D6A34A] inline-flex items-center justify-center gap-1.5"
              >
                <Mail className="w-3.5 h-3.5" />
                {showEmailForm ? 'HIDE EMAIL SIGN-IN' : 'USE EMAIL & PASSWORD INSTEAD'}
              </button>

              {showEmailForm && (
                <form onSubmit={handleEmailSubmit} className="space-y-3 pt-2 border-t border-[#F3F3F3]/10">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Operator email"
                    className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2.5 text-sm text-[#F3F3F3] focus:outline-none focus:border-[#D6A34A]"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2.5 text-sm text-[#F3F3F3] focus:outline-none focus:border-[#D6A34A]"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setIsRegister((v) => !v)}
                      className="text-xs text-[#A0A3A8] hover:text-[#F3F3F3]"
                    >
                      {isRegister ? 'Have an account? Sign in' : 'Need an account? Create one'}
                    </button>
                    <button type="submit" disabled={busy} className="af-btn-primary px-4 py-2 text-xs">
                      {isRegister ? 'CREATE ACCOUNT' : 'SIGN IN'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Admin Access Code directly below Continue with Google */}
          {!adminAuth.isAdmin && (
            <form onSubmit={handleAdminUnlock} className="pt-4 border-t border-[#F3F3F3]/10 space-y-2.5">
              <label
                htmlFor="modal-admin-code"
                className="flex items-center gap-1.5 font-tactical text-[11px] font-semibold tracking-[0.18em] uppercase text-[#A0A3A8]"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#D6A34A]" />
                ADMIN ACCESS CODE
              </label>
              <div className="flex gap-2">
                <input
                  id="modal-admin-code"
                  type="password"
                  autoComplete="off"
                  value={adminCode}
                  onChange={(e) => setAdminCode(e.target.value)}
                  placeholder="Enter admin code"
                  className="flex-1 bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2 text-sm text-[#F3F3F3] placeholder:text-[#A0A3A8]/45 focus:outline-none focus:border-[#D6A34A]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="af-btn-secondary px-4 py-2 text-xs shrink-0"
                >
                  VERIFY
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
