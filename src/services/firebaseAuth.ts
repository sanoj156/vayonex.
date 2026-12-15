import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
  OAuthProvider,
  GithubAuthProvider,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  onAuthStateChanged,
  User,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize or reuse Firebase App instance
export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const FIREBASE_CONSOLE_PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;
export const FIREBASE_CONSOLE_SETTINGS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

export const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/youtube.readonly',
];

const EMAIL_LINK_STORAGE_KEY = 'vayonex_email_signin_pending_v1';
const DEVICE_ID_STORAGE_KEY = 'vayonex_device_id_v1';
const REMEMBERED_DEVICE_KEY = 'vayonex_remembered_device_v1';
const LAMP_VERIFIED_DEVICE_KEY = 'vayonex_lamp_verified_uid_v2';
const GUEST_MODE_STORAGE_KEY = 'vayonex_guest_mode_v1';

export const USERNAME_AUTH_DOMAIN = 'users.vayonex.app';
const USERNAME_PATTERN = /^[a-z0-9._]{3,24}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function isValidUsername(raw: string): boolean {
  const clean = normalizeUsername(raw);
  return USERNAME_PATTERN.test(clean);
}

export function isUsernameAccountEmail(email?: string | null): boolean {
  if (!email) return false;
  const trimmed = email.trim().toLowerCase();
  if (!trimmed.endsWith(`@${USERNAME_AUTH_DOMAIN}`)) return false;
  const local = trimmed.slice(0, trimmed.length - USERNAME_AUTH_DOMAIN.length - 1);
  return USERNAME_PATTERN.test(local);
}

export function extractUsernameHandle(email?: string | null): string | null {
  if (!isUsernameAccountEmail(email)) return null;
  const local = email!.trim().toLowerCase().split('@')[0];
  return `@${local}`;
}

export function formatPublicContactLabel(
  email?: string | null,
  phoneNumber?: string | null
): string {
  const handle = extractUsernameHandle(email);
  if (handle) return handle;
  return email || phoneNumber || '';
}

export function enterGuestMode(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(GUEST_MODE_STORAGE_KEY, '1');
  } catch {
    // ignore
  }
}

export function isGuestModeActive(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(GUEST_MODE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function clearGuestMode(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(GUEST_MODE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export interface EnabledAuthProviders {
  google: boolean;
  emailPassword: boolean;
  phone: boolean;
  microsoft: boolean;
  apple: boolean;
  github: boolean;
  yahoo: boolean;
}

export const DEFAULT_ENABLED_PROVIDERS: EnabledAuthProviders = {
  google: true,
  emailPassword: true,
  phone: true,
  microsoft: false,
  apple: false,
  github: false,
  yahoo: false,
};

let cachedEnabledProviders: EnabledAuthProviders | null = null;

export async function fetchEnabledAuthProviders(): Promise<EnabledAuthProviders> {
  if (cachedEnabledProviders) return cachedEnabledProviders;
  try {
    const res = await fetch('/api/auth/enabled-providers');
    if (!res.ok) return DEFAULT_ENABLED_PROVIDERS;
    const data = await res.json();
    cachedEnabledProviders = {
      google: Boolean(data.google),
      emailPassword: Boolean(data.emailPassword),
      phone: Boolean(data.phone),
      microsoft: Boolean(data.microsoft),
      apple: Boolean(data.apple),
      github: Boolean(data.github),
      yahoo: Boolean(data.yahoo),
    };
    return cachedEnabledProviders;
  } catch {
    return DEFAULT_ENABLED_PROVIDERS;
  }
}

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));

const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory access token cache (per Workspace integration guidelines)
let cachedAccessToken: string | null = null;
let isSigningIn = false;
let activeRecaptchaVerifier: RecaptchaVerifier | null = null;

export const initAuth = (
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export function formatAuthError(error: any, providerLabel: string): {
  message: string;
  needsConsoleSetup: boolean;
  consoleUrl?: string;
  consoleLinkLabel?: string;
  copyHostname?: string;
} {
  const code = error?.code || '';
  const rawMessage = String(error?.message || '');
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      message: `${providerLabel} sign-in popup was closed before completing.`,
      needsConsoleSetup: false,
    };
  }
  if (code === 'auth/popup-blocked') {
    return {
      message:
        'Browser blocked the sign-in popup. Allow popups for this site or open Vayonex in a full browser tab and try again.',
      needsConsoleSetup: false,
    };
  }
  if (
    code === 'auth/operation-not-allowed' &&
    (/region/i.test(rawMessage) || /sms/i.test(rawMessage) || /phone/i.test(providerLabel))
  ) {
    return {
      message:
        'Firebase blocked SMS for this country/region on your project. Either add a Test Phone Number under Authentication -> Sign-in method -> Phone (free on Spark), or enable India (+91) in Authentication -> Settings -> SMS region policy (requires Blaze plan).',
      needsConsoleSetup: true,
      consoleUrl: FIREBASE_CONSOLE_SETTINGS_URL,
      consoleLinkLabel: 'Open Firebase Auth Settings (SMS Region Policy)',
    };
  }
  if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
    return {
      message: `${providerLabel} sign-in is not enabled yet in Firebase Authentication. Enable it in Firebase Console -> Authentication -> Sign-in method.`,
      needsConsoleSetup: true,
      consoleUrl: FIREBASE_CONSOLE_PROVIDERS_URL,
      consoleLinkLabel: 'Open Firebase Sign-in Providers',
    };
  }
  if (code === 'auth/billing-not-enabled') {
    return {
      message:
        'Real Phone SMS OTP requires Firebase Blaze plan, OR add your number under Authentication -> Sign-in method -> Phone -> "Phone numbers for testing" (free on Spark).',
      needsConsoleSetup: true,
      consoleUrl: FIREBASE_CONSOLE_PROVIDERS_URL,
      consoleLinkLabel: 'Open Phone Provider Settings',
    };
  }
  if (code === 'auth/unauthorized-domain') {
    return {
      message: currentHost
        ? `Add "${currentHost}" under Firebase Console -> Authentication -> Settings -> Authorized domains, then retry.`
        : 'This app domain must be added under Firebase Console -> Authentication -> Settings -> Authorized domains.',
      needsConsoleSetup: true,
      consoleUrl: FIREBASE_CONSOLE_SETTINGS_URL,
      consoleLinkLabel: 'Open Firebase Authorized Domains',
      copyHostname: currentHost || undefined,
    };
  }
  if (code === 'auth/captcha-check-failed' || code === 'auth/invalid-app-credential') {
    return {
      message: currentHost
        ? `Phone reCAPTCHA verification failed. Make sure "${currentHost}" is added in Firebase Console -> Authentication -> Settings -> Authorized domains.`
        : 'Phone reCAPTCHA verification failed. Verify your app domain in Firebase Authorized domains.',
      needsConsoleSetup: true,
      consoleUrl: FIREBASE_CONSOLE_SETTINGS_URL,
      consoleLinkLabel: 'Open Firebase Authorized Domains',
      copyHostname: currentHost || undefined,
    };
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return {
      message:
        'An account already exists with this email using a different sign-in provider. Please sign in with that provider first.',
      needsConsoleSetup: false,
    };
  }
  if (code === 'auth/invalid-phone-number') {
    return {
      message: 'Please enter a valid phone number including country code (e.g., +91 9876543210).',
      needsConsoleSetup: false,
    };
  }
  if (code === 'auth/invalid-verification-code') {
    return {
      message: 'The 6-digit OTP code is incorrect. Please check and try again.',
      needsConsoleSetup: false,
    };
  }
  if (code === 'auth/code-expired') {
    return {
      message: 'The OTP code expired. Please request a new OTP.',
      needsConsoleSetup: false,
    };
  }
  if (code === 'auth/too-many-requests') {
    return {
      message: 'Too many attempts. Please wait a few minutes before retrying.',
      needsConsoleSetup: false,
    };
  }
  if (code === 'auth/invalid-username') {
    return {
      message:
        'Username must be 3–24 characters using only lowercase letters, numbers, dots (.) or underscores (_).',
      needsConsoleSetup: false,
    };
  }
  if (code === 'auth/email-already-in-use') {
    return {
      message: 'This username is already taken. Choose another username or switch to Sign In.',
      needsConsoleSetup: false,
    };
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return {
      message:
        'Invalid username or password. Double-check your details or tap "Create an account" below.',
      needsConsoleSetup: false,
    };
  }
  if (code === 'auth/weak-password') {
    return {
      message: 'Please choose a stronger password (at least 6 characters).',
      needsConsoleSetup: false,
    };
  }
  if (code === 'auth/invalid-email') {
    return {
      message: 'Please enter a valid username (letters, numbers, . or _).',
      needsConsoleSetup: false,
    };
  }
  return {
    message: rawMessage
      ? `${rawMessage}${code ? ` (${code})` : ''}`
      : `Unable to complete ${providerLabel} sign-in right now${code ? ` (${code})` : ''}.`,
    needsConsoleSetup: false,
  };
}

// Device persistence helpers (so a logged-in device skips Sign-In after pulling the lamp cord)
export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'dev_server';
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,100}$/.test(existing)) {
      return existing;
    }
    const created = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

export function getDeviceFriendlyLabel(): string {
  if (typeof navigator === 'undefined') return 'Web Device';
  const ua = navigator.userAgent || '';
  const browser = ua.includes('Edg/')
    ? 'Edge'
    : ua.includes('Chrome/')
    ? 'Chrome'
    : ua.includes('Firefox/')
    ? 'Firefox'
    : ua.includes('Safari/')
    ? 'Safari'
    : 'Browser';
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
    ? 'iOS'
    : /Win/i.test(ua)
    ? 'Windows'
    : /Mac/i.test(ua)
    ? 'macOS'
    : /Linux/i.test(ua)
    ? 'Linux'
    : 'Device';
  return `${browser} on ${os}`;
}

export function markDeviceRemembered(user: User) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      REMEMBERED_DEVICE_KEY,
      JSON.stringify({
        uid: user.uid,
        displayName: user.displayName || '',
        email: user.email || user.phoneNumber || '',
        deviceId: getOrCreateDeviceId(),
        savedAt: Date.now(),
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function getRememberedDeviceInfo(): {
  uid: string;
  displayName: string;
  email: string;
  deviceId: string;
  savedAt: number;
} | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(REMEMBERED_DEVICE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.uid === 'string' && parsed.uid.length > 0) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearRememberedDevice() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(REMEMBERED_DEVICE_KEY);
    localStorage.removeItem(LAMP_VERIFIED_DEVICE_KEY);
  } catch {
    // ignore
  }
}

export function markLampDeviceVerified(uid: string) {
  if (typeof window === 'undefined' || !uid) return;
  try {
    localStorage.setItem(LAMP_VERIFIED_DEVICE_KEY, uid);
  } catch {
    // ignore
  }
}

export function isLampDeviceVerified(uid: string | null | undefined): boolean {
  if (typeof window === 'undefined' || !uid) return false;
  try {
    return localStorage.getItem(LAMP_VERIFIED_DEVICE_KEY) === uid;
  } catch {
    return false;
  }
}

export function clearLampDeviceVerified() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(LAMP_VERIFIED_DEVICE_KEY);
  } catch {
    // ignore
  }
}

// Instagram-style Username + Password Sign In & Registration
// Passwords are hashed and managed strictly by Firebase Auth (never stored in Firestore).
export const usernamePasswordSignIn = async (
  usernameOrEmail: string,
  password: string
): Promise<User> => {
  const raw = usernameOrEmail.trim();
  const isDirectEmail = raw.includes('@') && !raw.startsWith('@');
  let authEmail = '';

  if (isDirectEmail) {
    authEmail = raw.toLowerCase();
  } else {
    const clean = normalizeUsername(raw);
    if (!USERNAME_PATTERN.test(clean)) {
      const err: any = new Error('Invalid username format.');
      err.code = 'auth/invalid-username';
      throw err;
    }
    authEmail = `${clean}@${USERNAME_AUTH_DOMAIN}`;
  }

  const result = await signInWithEmailAndPassword(auth, authEmail, password);
  clearGuestMode();
  markDeviceRemembered(result.user);
  return result.user;
};

export const usernamePasswordRegister = async (
  usernameInput: string,
  password: string,
  displayName?: string
): Promise<User> => {
  const clean = normalizeUsername(usernameInput);
  if (!USERNAME_PATTERN.test(clean)) {
    const err: any = new Error('Invalid username format.');
    err.code = 'auth/invalid-username';
    throw err;
  }

  const authEmail = `${clean}@${USERNAME_AUTH_DOMAIN}`;
  const result = await createUserWithEmailAndPassword(auth, authEmail, password);
  const finalDisplayName = (displayName?.trim() || `@${clean}`).slice(0, 100);
  await updateProfile(result.user, { displayName: finalDisplayName }).catch(() => {});
  clearGuestMode();
  markDeviceRemembered(result.user);
  return result.user;
};

// Email + Password Sign In & Registration (kept for internal compatibility)
export const emailPasswordSignIn = async (email: string, password: string): Promise<User> => {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  clearGuestMode();
  markDeviceRemembered(result.user);
  return result.user;
};

export const emailPasswordRegister = async (
  fullName: string,
  email: string,
  password: string
): Promise<{ user: User; verificationSent: boolean }> => {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanName = fullName.trim().slice(0, 100);
  if (cleanName) {
    await updateProfile(result.user, { displayName: cleanName }).catch(() => {});
  }
  let verificationSent = false;
  try {
    await sendEmailVerification(result.user);
    verificationSent = true;
  } catch {
    verificationSent = false;
  }
  clearGuestMode();
  markDeviceRemembered(result.user);
  return { user: result.user, verificationSent };
};

export const sendPasswordReset = async (email: string): Promise<void> => {
  await sendPasswordResetEmail(auth, email.trim());
};

export const resendVerificationEmail = async (): Promise<void> => {
  if (!auth.currentUser) return;
  await sendEmailVerification(auth.currentUser);
};

export const reloadCurrentUser = async (): Promise<User | null> => {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  return auth.currentUser;
};

export const completeGoogleRedirectIfPresent = async (): Promise<User | null> => {
  try {
    const result = await getRedirectResult(auth);
    if (result?.user) {
      markDeviceRemembered(result.user);
      markLampDeviceVerified(result.user.uid);
      return result.user;
    }
    return null;
  } catch {
    return null;
  }
};

export const googleSignInAccount = async (): Promise<User | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, basicGoogleProvider);
    return result.user;
  } catch (err: any) {
    if (
      err?.code === 'auth/popup-blocked' ||
      err?.code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, basicGoogleProvider);
      return null;
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to retrieve access token from Google authentication');
    }

    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error: any) {
    console.error('Google Sign-in error:', error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};

// Continue with Microsoft / Bing / Outlook (Microsoft Live Account)
export const microsoftSignIn = async (): Promise<User | null> => {
  try {
    isSigningIn = true;
    const msProvider = new OAuthProvider('microsoft.com');
    msProvider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, msProvider);
    return result.user;
  } finally {
    isSigningIn = false;
  }
};

// Continue with Apple
export const appleSignIn = async (): Promise<User | null> => {
  try {
    isSigningIn = true;
    const appleProvider = new OAuthProvider('apple.com');
    appleProvider.addScope('email');
    appleProvider.addScope('name');
    const result = await signInWithPopup(auth, appleProvider);
    return result.user;
  } finally {
    isSigningIn = false;
  }
};

// Continue with GitHub
export const githubSignIn = async (): Promise<User | null> => {
  try {
    isSigningIn = true;
    const ghProvider = new GithubAuthProvider();
    const result = await signInWithPopup(auth, ghProvider);
    return result.user;
  } finally {
    isSigningIn = false;
  }
};

// Continue with Yahoo
export const yahooSignIn = async (): Promise<User | null> => {
  try {
    isSigningIn = true;
    const yahooProvider = new OAuthProvider('yahoo.com');
    const result = await signInWithPopup(auth, yahooProvider);
    return result.user;
  } finally {
    isSigningIn = false;
  }
};

// Phone Number SMS OTP via Firebase Phone Auth + Invisible reCAPTCHA
export const clearRecaptcha = () => {
  if (activeRecaptchaVerifier) {
    try {
      activeRecaptchaVerifier.clear();
    } catch {
      // ignore cleanup errors
    }
    activeRecaptchaVerifier = null;
  }
};

export const sendPhoneOtp = async (
  phoneNumberE164: string,
  recaptchaContainerId: string
): Promise<ConfirmationResult> => {
  clearRecaptcha();
  const verifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
    size: 'invisible',
  });
  activeRecaptchaVerifier = verifier;
  try {
    const confirmation = await signInWithPhoneNumber(auth, phoneNumberE164, verifier);
    return confirmation;
  } catch (err) {
    clearRecaptcha();
    throw err;
  }
};

export const verifyPhoneOtp = async (
  confirmationResult: ConfirmationResult,
  code: string
): Promise<User> => {
  const credential = await confirmationResult.confirm(code.trim());
  clearRecaptcha();
  return credential.user;
};

// Email Passwordless Verification Link via Firebase Auth
export const sendEmailOtpLink = async (email: string): Promise<void> => {
  const cleanEmail = email.trim();
  const actionCodeSettings = {
    url: window.location.origin + window.location.pathname,
    handleCodeInApp: true,
  };
  await sendSignInLinkToEmail(auth, cleanEmail, actionCodeSettings);
  try {
    localStorage.setItem(EMAIL_LINK_STORAGE_KEY, cleanEmail);
  } catch {
    // ignore storage errors
  }
};

export const completeEmailLinkSignInIfPresent = async (): Promise<{
  completed: boolean;
  needsEmailPrompt?: boolean;
  user?: User;
  error?: string;
}> => {
  if (typeof window === 'undefined') return { completed: false };
  if (!isSignInWithEmailLink(auth, window.location.href)) {
    return { completed: false };
  }

  let savedEmail = '';
  try {
    savedEmail = localStorage.getItem(EMAIL_LINK_STORAGE_KEY) || '';
  } catch {
    // ignore
  }

  if (!savedEmail) {
    return { completed: false, needsEmailPrompt: true };
  }

  try {
    const result = await signInWithEmailLink(auth, savedEmail, window.location.href);
    try {
      localStorage.removeItem(EMAIL_LINK_STORAGE_KEY);
    } catch {}
    // Clean auth query params from URL
    window.history.replaceState({}, document.title, window.location.pathname);
    return { completed: true, user: result.user };
  } catch (err: any) {
    return {
      completed: false,
      error: err?.message || 'Unable to verify email sign-in link.',
    };
  }
};

export const completeEmailLinkWithManualEmail = async (email: string): Promise<User> => {
  const result = await signInWithEmailLink(auth, email.trim(), window.location.href);
  try {
    localStorage.removeItem(EMAIL_LINK_STORAGE_KEY);
  } catch {}
  window.history.replaceState({}, document.title, window.location.pathname);
  return result.user;
};

export const getAccessToken = async (): Promise<string | null> => {
  if (cachedAccessToken) return cachedAccessToken;

  if (auth.currentUser && !isSigningIn) {
    try {
      const res = await googleSignIn();
      return res?.accessToken || null;
    } catch {
      return null;
    }
  }

  return cachedAccessToken;
};

export const setAccessToken = (token: string | null) => {
  cachedAccessToken = token;
};

export const logout = async () => {
  clearRecaptcha();
  clearRememberedDevice();
  clearGuestMode();
  await signOut(auth);
  cachedAccessToken = null;
};
