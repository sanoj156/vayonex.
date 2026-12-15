import {
  getFirestore,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  Unsubscribe,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { app, auth, isUsernameAccountEmail, extractUsernameHandle } from './firebaseAuth';

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export const PRIMARY_OWNER_EMAIL = 'shambhukumarsingh682@gmail.com';
export const PRIMARY_OWNER_PHONE = '+919263078543';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Firestore connection is initialized lazily by Firebase SDK on active queries.

export type TrackingStatus = 'active' | 'live_tracking' | 'paused';

export interface LocationCheckinRecord {
  userId: string;
  displayName: string;
  email: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  label: string;
  city: string;
  state: string;
  country: string;
  displayNameFull: string;
  trackingStatus: TrackingStatus;
  devicePlatform: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface LocationHistoryRecord {
  id: string;
  userId: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  label: string;
  trackingStatus: TrackingStatus;
  createdAt: Timestamp | null;
}

export interface OwnerAppSettings {
  allowLocationSync: boolean;
  requireLocationConsentBanner: boolean;
  ownerBannerMessage: string;
  updatedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_OWNER_SETTINGS: OwnerAppSettings = {
  allowLocationSync: true,
  requireLocationConsentBanner: true,
  ownerBannerMessage: '',
  updatedBy: '',
};

function sanitizeStr(value: string | null | undefined, maxLen: number): string {
  if (!value) return '';
  return String(value).trim().slice(0, maxLen);
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function isPrimaryOwner(user: User | null | undefined): boolean {
  if (!user) return false;
  const emailMatch =
    Boolean(user.email) &&
    user.email!.toLowerCase() === PRIMARY_OWNER_EMAIL &&
    Boolean(user.emailVerified);
  const phoneDigits = user.phoneNumber ? user.phoneNumber.replace(/\D/g, '') : '';
  const phoneMatch =
    user.phoneNumber === PRIMARY_OWNER_PHONE ||
    phoneDigits === '919263078543' ||
    phoneDigits === '9263078543';
  return emailMatch || phoneMatch;
}

export async function checkIsOwnerOrAdmin(user: User | null | undefined): Promise<boolean> {
  if (!user) return false;
  if (isPrimaryOwner(user)) return true;
  if (!user.emailVerified) return false;

  const adminPath = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, adminPath);
  }
}

export async function fetchOwnerAppSettings(): Promise<OwnerAppSettings> {
  if (!auth.currentUser) return DEFAULT_OWNER_SETTINGS;
  const path = 'appSettings/ownerConfig';
  try {
    const snap = await getDoc(doc(db, 'appSettings', 'ownerConfig'));
    if (!snap.exists()) return DEFAULT_OWNER_SETTINGS;
    const d = snap.data();
    return {
      allowLocationSync: typeof d.allowLocationSync === 'boolean' ? d.allowLocationSync : true,
      requireLocationConsentBanner:
        typeof d.requireLocationConsentBanner === 'boolean' ? d.requireLocationConsentBanner : true,
      ownerBannerMessage: typeof d.ownerBannerMessage === 'string' ? d.ownerBannerMessage : '',
      updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : '',
      createdAt: d.createdAt || null,
      updatedAt: d.updatedAt || null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveOwnerAppSettings(
  user: User,
  settings: Pick<
    OwnerAppSettings,
    'allowLocationSync' | 'requireLocationConsentBanner' | 'ownerBannerMessage'
  >
): Promise<void> {
  const path = 'appSettings/ownerConfig';
  const ref = doc(db, 'appSettings', 'ownerConfig');
  const cleanBanner = sanitizeStr(settings.ownerBannerMessage, 240);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        allowLocationSync: Boolean(settings.allowLocationSync),
        requireLocationConsentBanner: Boolean(settings.requireLocationConsentBanner),
        ownerBannerMessage: cleanBanner,
        updatedBy: sanitizeStr(user.uid, 128),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        allowLocationSync: Boolean(settings.allowLocationSync),
        requireLocationConsentBanner: Boolean(settings.requireLocationConsentBanner),
        ownerBannerMessage: cleanBanner,
        updatedBy: sanitizeStr(user.uid, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncLocationCheckinToFirestore(
  user: User,
  input: {
    latitude: number;
    longitude: number;
    accuracy: number | null;
    label: string;
    city: string;
    state: string;
    country: string;
    displayNameFull: string;
    trackingStatus: TrackingStatus;
  },
  recordHistory = true
): Promise<void> {
  const isVerified = isUserCloudSyncEligible(user);
  const contactId = user.email || user.phoneNumber || '';
  if (!user.uid || !contactId || !isVerified) return;

  const userId = sanitizeStr(user.uid, 128);
  const path = `locationCheckins/${userId}`;
  const docRef = doc(db, 'locationCheckins', userId);

  const lat = clampNumber(input.latitude, -90, 90);
  const lng = clampNumber(input.longitude, -180, 180);
  const acc = clampNumber(input.accuracy ?? 0, 0, 100000);
  const label = sanitizeStr(input.label || `${lat.toFixed(4)}, ${lng.toFixed(4)}`, 160);
  const city = sanitizeStr(input.city, 100);
  const state = sanitizeStr(input.state, 100);
  const country = sanitizeStr(input.country, 100);
  const displayNameFull = sanitizeStr(input.displayNameFull || label, 300);
  const displayName = sanitizeStr(
    user.displayName || (user.email ? user.email.split('@')[0] : user.phoneNumber) || 'Vayonex User',
    120
  );
  const email = sanitizeStr(contactId, 200);
  const platform =
    typeof navigator !== 'undefined'
      ? sanitizeStr(navigator.platform || navigator.userAgent.slice(0, 60) || 'Web', 80)
      : 'Web';

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        displayName,
        email,
        latitude: lat,
        longitude: lng,
        accuracy: acc,
        label,
        city,
        state,
        country,
        displayNameFull,
        trackingStatus: input.trackingStatus,
        devicePlatform: platform,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        userId,
        displayName,
        email,
        latitude: lat,
        longitude: lng,
        accuracy: acc,
        label,
        city,
        state,
        country,
        displayNameFull,
        trackingStatus: input.trackingStatus,
        devicePlatform: platform,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (recordHistory) {
      const entryId = `chk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const historyPath = `locationCheckins/${userId}/history/${entryId}`;
      try {
        await setDoc(doc(db, 'locationCheckins', userId, 'history', entryId), {
          userId,
          latitude: lat,
          longitude: lng,
          accuracy: acc,
          label,
          trackingStatus: input.trackingStatus,
          createdAt: serverTimestamp(),
        });
      } catch (histErr) {
        handleFirestoreError(histErr, OperationType.CREATE, historyPath);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteLocationCheckin(userId: string): Promise<void> {
  const cleanId = sanitizeStr(userId, 128);
  const path = `locationCheckins/${cleanId}`;
  try {
    // Also clean up recent history snapshots before removing parent
    const histSnap = await getDocs(
      query(collection(db, 'locationCheckins', cleanId, 'history'), limit(50))
    );
    await Promise.all(
      histSnap.docs.map((hDoc) =>
        deleteDoc(doc(db, 'locationCheckins', cleanId, 'history', hDoc.id))
      )
    );
    await deleteDoc(doc(db, 'locationCheckins', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeOwnerLocationCheckins(
  onData: (records: LocationCheckinRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'locationCheckins';
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const records: LocationCheckinRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          userId: d.userId || docSnap.id,
          displayName: d.displayName || 'Unknown User',
          email: d.email || '',
          latitude: typeof d.latitude === 'number' ? d.latitude : 0,
          longitude: typeof d.longitude === 'number' ? d.longitude : 0,
          accuracy: typeof d.accuracy === 'number' ? d.accuracy : 0,
          label: d.label || '',
          city: d.city || '',
          state: d.state || '',
          country: d.country || '',
          displayNameFull: d.displayNameFull || '',
          trackingStatus:
            d.trackingStatus === 'live_tracking' || d.trackingStatus === 'paused'
              ? d.trackingStatus
              : 'active',
          devicePlatform: d.devicePlatform || 'Web',
          createdAt: d.createdAt || null,
          updatedAt: d.updatedAt || null,
        };
      });
      onData(records);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrappedErr: any) {
        if (onError) onError(wrappedErr);
      }
    }
  );
}

export async function fetchUserLocationHistory(
  userId: string
): Promise<LocationHistoryRecord[]> {
  const cleanId = sanitizeStr(userId, 128);
  const path = `locationCheckins/${cleanId}/history`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        userId: d.userId || cleanId,
        latitude: typeof d.latitude === 'number' ? d.latitude : 0,
        longitude: typeof d.longitude === 'number' ? d.longitude : 0,
        accuracy: typeof d.accuracy === 'number' ? d.accuracy : 0,
        label: d.label || '',
        trackingStatus:
          d.trackingStatus === 'live_tracking' || d.trackingStatus === 'paused'
            ? d.trackingStatus
            : 'active',
        createdAt: d.createdAt || null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ============================================================================
// PERSISTENT USER PROFILE, SAVED DEVICES, PERSONAL MEMORY & CLOUD CHAT HISTORY
// ============================================================================

export type MemoryCategory = 'profile' | 'preference' | 'goal' | 'note' | 'creator';

export interface UserPrivateProfileRecord {
  userId: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  bio: string;
  creatorTagline: string;
  preferredLanguage: 'auto' | 'english' | 'hinglish' | 'hindi';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SavedDeviceRecord {
  userId: string;
  deviceId: string;
  deviceLabel: string;
  platform: string;
  trusted: boolean;
  createdAt?: Timestamp | null;
  lastSeenAt?: Timestamp | null;
}

export interface PersonalMemoryRecord {
  id: string;
  userId: string;
  title: string;
  content: string;
  category: MemoryCategory;
  pinned: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CloudChatMessagePayload {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
}

export interface CloudChatSessionRecord {
  sessionId: string;
  title: string;
  messageCount: number;
  messages: CloudChatMessagePayload[];
  updatedAt?: Timestamp | null;
}

export function isUserCloudSyncEligible(user: User | null | undefined): boolean {
  return Boolean(
    user &&
      user.uid &&
      (user.emailVerified || user.phoneNumber || isUsernameAccountEmail(user.email))
  );
}

export async function ensureUserPrivateProfile(
  user: User,
  overrides?: Partial<Pick<UserPrivateProfileRecord, 'fullName' | 'bio' | 'creatorTagline' | 'preferredLanguage'>>
): Promise<UserPrivateProfileRecord | null> {
  if (!isUserCloudSyncEligible(user)) return null;
  const uid = sanitizeStr(user.uid, 128);
  const path = `users/${uid}/private/profile`;
  const ref = doc(db, 'users', uid, 'private', 'profile');

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existingData = snap.data() as UserPrivateProfileRecord;
      if (overrides && Object.keys(overrides).length > 0) {
        const nextFullName = sanitizeStr(overrides.fullName ?? existingData.fullName, 120);
        const nextBio = sanitizeStr(overrides.bio ?? existingData.bio, 300);
        const nextTagline = sanitizeStr(overrides.creatorTagline ?? existingData.creatorTagline, 140);
        const nextLang = overrides.preferredLanguage ?? existingData.preferredLanguage ?? 'auto';
        await updateDoc(ref, {
          fullName: nextFullName,
          email: sanitizeStr(user.email || existingData.email, 200),
          phoneNumber: sanitizeStr(user.phoneNumber || existingData.phoneNumber, 40),
          bio: nextBio,
          creatorTagline: nextTagline,
          preferredLanguage: nextLang,
          updatedAt: serverTimestamp(),
        });
        return {
          ...existingData,
          fullName: nextFullName,
          bio: nextBio,
          creatorTagline: nextTagline,
          preferredLanguage: nextLang,
        };
      }
      return existingData;
    }

    const initial: Omit<UserPrivateProfileRecord, 'createdAt' | 'updatedAt'> = {
      userId: uid,
      fullName: sanitizeStr(
        overrides?.fullName || user.displayName || (user.email ? user.email.split('@')[0] : 'Vayonex Member'),
        120
      ),
      email: sanitizeStr(user.email || '', 200),
      phoneNumber: sanitizeStr(user.phoneNumber || '', 40),
      bio: sanitizeStr(overrides?.bio || '', 300),
      creatorTagline: sanitizeStr(overrides?.creatorTagline || 'Vayonex Explorer & Creator', 140),
      preferredLanguage: overrides?.preferredLanguage || 'auto',
    };

    await setDoc(ref, {
      ...initial,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return initial;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function registerUserDevice(
  user: User,
  deviceId: string,
  deviceLabel: string
): Promise<void> {
  if (!isUserCloudSyncEligible(user)) return;
  const uid = sanitizeStr(user.uid, 128);
  const cleanDevId = sanitizeStr(deviceId, 128).replace(/[^a-zA-Z0-9_-]/g, '_');
  const path = `users/${uid}/devices/${cleanDevId}`;
  const ref = doc(db, 'users', uid, 'devices', cleanDevId);
  const platform =
    typeof navigator !== 'undefined'
      ? sanitizeStr(navigator.platform || 'Web', 80)
      : 'Web';

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        deviceLabel: sanitizeStr(deviceLabel, 120),
        platform,
        trusted: true,
        lastSeenAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: uid,
        deviceId: cleanDevId,
        deviceLabel: sanitizeStr(deviceLabel, 120),
        platform,
        trusted: true,
        createdAt: serverTimestamp(),
        lastSeenAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserSavedDevices(userId: string): Promise<SavedDeviceRecord[]> {
  const uid = sanitizeStr(userId, 128);
  const path = `users/${uid}/devices`;
  try {
    const q = query(collection(db, path), orderBy('lastSeenAt', 'desc'), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        userId: d.userId || uid,
        deviceId: d.deviceId || docSnap.id,
        deviceLabel: d.deviceLabel || 'Saved Device',
        platform: d.platform || 'Web',
        trusted: Boolean(d.trusted ?? true),
        createdAt: d.createdAt || null,
        lastSeenAt: d.lastSeenAt || null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function removeUserSavedDevice(userId: string, deviceId: string): Promise<void> {
  const uid = sanitizeStr(userId, 128);
  const devId = sanitizeStr(deviceId, 128);
  const path = `users/${uid}/devices/${devId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'devices', devId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserPersonalMemories(
  userId: string,
  onData: (items: PersonalMemoryRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const uid = sanitizeStr(userId, 128);
  const path = `users/${uid}/memories`;
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(40));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: PersonalMemoryRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const cat = d.category;
        return {
          id: docSnap.id,
          userId: d.userId || uid,
          title: d.title || 'Memory',
          content: d.content || '',
          category:
            cat === 'profile' || cat === 'preference' || cat === 'goal' || cat === 'creator'
              ? cat
              : 'note',
          pinned: Boolean(d.pinned),
          createdAt: d.createdAt || null,
          updatedAt: d.updatedAt || null,
        };
      });
      // Sort pinned first on client
      items.sort((a, b) => Number(b.pinned) - Number(a.pinned));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped: any) {
        if (onError) onError(wrapped);
      }
    }
  );
}

export async function createPersonalMemory(
  user: User,
  input: { title: string; content: string; category: MemoryCategory; pinned?: boolean }
): Promise<string> {
  const uid = sanitizeStr(user.uid, 128);
  const memoryId = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/memories/${memoryId}`;

  try {
    await setDoc(doc(db, 'users', uid, 'memories', memoryId), {
      userId: uid,
      title: sanitizeStr(input.title, 100),
      content: sanitizeStr(input.content, 600),
      category: input.category,
      pinned: Boolean(input.pinned),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return memoryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePersonalMemory(
  user: User,
  memoryId: string,
  patch: Partial<{ title: string; content: string; category: MemoryCategory; pinned: boolean }>
): Promise<void> {
  const uid = sanitizeStr(user.uid, 128);
  const cleanId = sanitizeStr(memoryId, 128);
  const path = `users/${uid}/memories/${cleanId}`;
  const updatePayload: Record<string, any> = { updatedAt: serverTimestamp() };
  if (patch.title !== undefined) updatePayload.title = sanitizeStr(patch.title, 100);
  if (patch.content !== undefined) updatePayload.content = sanitizeStr(patch.content, 600);
  if (patch.category !== undefined) updatePayload.category = patch.category;
  if (patch.pinned !== undefined) updatePayload.pinned = Boolean(patch.pinned);

  try {
    await updateDoc(doc(db, 'users', uid, 'memories', cleanId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePersonalMemory(userId: string, memoryId: string): Promise<void> {
  const uid = sanitizeStr(userId, 128);
  const cleanId = sanitizeStr(memoryId, 128);
  const path = `users/${uid}/memories/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'memories', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudChatSessions(userId: string): Promise<CloudChatSessionRecord[]> {
  const uid = sanitizeStr(userId, 128);
  const path = `users/${uid}/chatSessions`;
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const rawMsgs = Array.isArray(d.messages) ? d.messages : [];
      return {
        sessionId: d.sessionId || docSnap.id,
        title: d.title || 'Saved Chat',
        messageCount: typeof d.messageCount === 'number' ? d.messageCount : rawMsgs.length,
        messages: rawMsgs.slice(-100).map((m: any) => ({
          id: String(m.id || ''),
          role: m.role === 'user' ? 'user' : 'model',
          text: String(m.text || ''),
          timestamp: String(m.timestamp || new Date().toISOString()),
        })),
        updatedAt: d.updatedAt || null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudChatSession(
  user: User,
  session: {
    id: string;
    title: string;
    messages: Array<{ id: string; role: 'user' | 'model'; text: string; timestamp: string }>;
  }
): Promise<void> {
  if (!isUserCloudSyncEligible(user)) return;
  const uid = sanitizeStr(user.uid, 128);
  const cleanSessionId = sanitizeStr(session.id, 128).replace(/[^a-zA-Z0-9_-]/g, '_');
  const path = `users/${uid}/chatSessions/${cleanSessionId}`;
  const ref = doc(db, 'users', uid, 'chatSessions', cleanSessionId);

  // Keep payload compact and strictly bounded (<= 100 messages, truncated to prevent 1MB doc limit)
  const compactMessages: CloudChatMessagePayload[] = session.messages
    .filter((m) => m.text && m.text.trim().length > 0)
    .slice(-80)
    .map((m) => ({
      id: sanitizeStr(m.id, 80),
      role: m.role === 'user' ? 'user' : 'model',
      text: String(m.text).slice(0, 6000),
      timestamp: sanitizeStr(m.timestamp, 40),
    }));

  const cleanTitle = sanitizeStr(session.title || 'New Chat', 140) || 'New Chat';

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        title: cleanTitle,
        messageCount: compactMessages.length,
        messages: compactMessages,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: uid,
        sessionId: cleanSessionId,
        title: cleanTitle,
        messageCount: compactMessages.length,
        messages: compactMessages,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudChatSession(userId: string, sessionId: string): Promise<void> {
  const uid = sanitizeStr(userId, 128);
  const cleanId = sanitizeStr(sessionId, 128).replace(/[^a-zA-Z0-9_-]/g, '_');
  const path = `users/${uid}/chatSessions/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'chatSessions', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// OWNER VIEW: DIRECTORY USERS (GMAIL & PHONE FILES), SEARCH HISTORY & ANALYTICS
// ============================================================================

export type AuthChannelType = 'gmail' | 'username' | 'phone' | 'guest';
export type AccountStatusType = 'active' | 'flagged' | 'suspended';
export type SearchSourceType = 'aichat' | 'search' | 'voice' | 'youtube' | 'browser';

export interface UserPermissionsMap {
  location: string;
  microphone: string;
  notifications: string;
  camera: string;
}

export interface DirectoryUserRecord {
  userId: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  authChannel: AuthChannelType;
  providerId: string;
  permissions: UserPermissionsMap;
  locationLabel: string;
  loginCount: number;
  visitCount: number;
  lastLoginDate: string;
  lastVisitDate: string;
  ownerNote: string;
  accountStatus: AccountStatusType;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PublicSearchHistoryRecord {
  entryId: string;
  userId: string;
  displayName: string;
  contact: string;
  authChannel: AuthChannelType;
  query: string;
  source: SearchSourceType;
  dateKey: string;
  createdAt?: Timestamp | null;
}

export interface VisitLogRecord {
  visitId: string;
  userId: string;
  eventType: 'visit' | 'login';
  authChannel: AuthChannelType;
  dateKey: string;
  createdAt?: Timestamp | null;
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const GUEST_VISITOR_STORAGE_KEY = 'vayonex_guest_visitor_id_v1';

export function getOrCreateGuestVisitorProfile(): {
  guestId: string;
  displayName: string;
  tag: string;
} {
  let rawId = '';
  try {
    rawId = localStorage.getItem(GUEST_VISITOR_STORAGE_KEY) || '';
  } catch {
    // ignore storage restrictions
  }
  if (!/^guest_[A-Z0-9]{6,12}$/.test(rawId)) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    rawId = `guest_${code}`;
    try {
      localStorage.setItem(GUEST_VISITOR_STORAGE_KEY, rawId);
    } catch {
      // ignore storage restrictions
    }
  }
  const tag = rawId.replace(/^guest_/, '').slice(0, 6).toUpperCase();
  return {
    guestId: rawId,
    displayName: `Guest #${tag}`,
    tag,
  };
}

export function resolveUserAuthChannel(user: User): {
  authChannel: AuthChannelType;
  providerId: string;
} {
  if (isUsernameAccountEmail(user.email)) {
    return { authChannel: 'username', providerId: 'username' };
  }
  const providerIds = user.providerData?.map((p) => p.providerId).filter(Boolean) || [];
  if (user.phoneNumber && !user.email) {
    return { authChannel: 'phone', providerId: 'phone' };
  }
  if (providerIds.includes('phone') && !user.email) {
    return { authChannel: 'phone', providerId: 'phone' };
  }
  const primaryProvider = providerIds[0] || (user.email ? 'password' : 'phone');
  return {
    authChannel: user.email ? 'gmail' : 'phone',
    providerId: sanitizeStr(primaryProvider, 60) || 'password',
  };
}

function normalizePermissionsMap(
  input?: Partial<UserPermissionsMap>,
  existing?: Partial<UserPermissionsMap>
): UserPermissionsMap {
  const pick = (val: unknown, fallback: unknown) => {
    const s = sanitizeStr(typeof val === 'string' ? val : typeof fallback === 'string' ? fallback : 'prompt', 24);
    return s || 'prompt';
  };
  return {
    location: pick(input?.location, existing?.location),
    microphone: pick(input?.microphone, existing?.microphone),
    notifications: pick(input?.notifications, existing?.notifications),
    camera: pick(input?.camera, existing?.camera),
  };
}

export async function upsertDirectoryUser(
  user: User,
  options?: {
    permissions?: Partial<UserPermissionsMap>;
    locationLabel?: string;
    incrementLogin?: boolean;
    incrementVisit?: boolean;
  }
): Promise<void> {
  if (!isUserCloudSyncEligible(user)) return;
  const uid = sanitizeStr(user.uid, 128);
  const path = `directoryUsers/${uid}`;
  const ref = doc(db, 'directoryUsers', uid);
  const { authChannel, providerId } = resolveUserAuthChannel(user);
  const today = getTodayDateKey();
  const usernameHandle = extractUsernameHandle(user.email);
  const displayName = sanitizeStr(
    user.displayName || usernameHandle || (user.email ? user.email.split('@')[0] : user.phoneNumber) || 'Vayonex User',
    120
  );
  const email = sanitizeStr(usernameHandle || user.email || '', 200);
  const phoneNumber = sanitizeStr(user.phoneNumber || '', 40);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const prev = snap.data() as Partial<DirectoryUserRecord>;
      const nextPerms = normalizePermissionsMap(options?.permissions, prev.permissions);
      const nextLoc = sanitizeStr(
        options?.locationLabel !== undefined ? options.locationLabel : prev.locationLabel || '',
        160
      );
      const prevLogins = typeof prev.loginCount === 'number' && Number.isFinite(prev.loginCount) ? prev.loginCount : 0;
      const prevVisits = typeof prev.visitCount === 'number' && Number.isFinite(prev.visitCount) ? prev.visitCount : 0;
      await updateDoc(ref, {
        displayName: prev.displayName && prev.displayName.trim() ? prev.displayName : displayName,
        email,
        phoneNumber,
        authChannel,
        providerId,
        permissions: nextPerms,
        locationLabel: nextLoc,
        loginCount: Math.min(1000000, prevLogins + (options?.incrementLogin ? 1 : 0)),
        visitCount: Math.min(1000000, prevVisits + (options?.incrementVisit ? 1 : 0)),
        lastLoginDate: options?.incrementLogin ? today : sanitizeStr(prev.lastLoginDate || today, 20),
        lastVisitDate: options?.incrementVisit ? today : sanitizeStr(prev.lastVisitDate || today, 20),
        updatedAt: serverTimestamp(),
      });
    } else {
      const nextPerms = normalizePermissionsMap(options?.permissions);
      await setDoc(ref, {
        userId: uid,
        displayName,
        email,
        phoneNumber,
        authChannel,
        providerId,
        permissions: nextPerms,
        locationLabel: sanitizeStr(options?.locationLabel || '', 160),
        loginCount: options?.incrementLogin ? 1 : 1,
        visitCount: options?.incrementVisit ? 1 : 1,
        lastLoginDate: today,
        lastVisitDate: today,
        ownerNote: '',
        accountStatus: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Do not crash normal app flows if directory telemetry fails
  }
}

export async function logVisitOrLoginEvent(
  user: User,
  eventType: 'visit' | 'login'
): Promise<void> {
  if (!isUserCloudSyncEligible(user)) return;
  const uid = sanitizeStr(user.uid, 128);
  const { authChannel } = resolveUserAuthChannel(user);
  const visitId = `${eventType}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'visitLogs', visitId), {
      visitId,
      userId: uid,
      eventType,
      authChannel,
      dateKey: getTodayDateKey(),
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-fatal telemetry write
  }
}

export async function logPublicVisitEvent(
  user: User | null | undefined
): Promise<boolean> {
  const today = getTodayDateKey();
  const visitSessionKey = `vayonex_visit_logged_${today}`;
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(visitSessionKey) === '1') {
      return false;
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(visitSessionKey, '1');
    }
  } catch {
    // ignore storage errors
  }

  if (user && isUserCloudSyncEligible(user)) {
    await logVisitOrLoginEvent(user, 'visit');
    return true;
  }

  const guest = getOrCreateGuestVisitorProfile();
  const visitId = `visit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'visitLogs', visitId), {
      visitId,
      userId: guest.guestId,
      eventType: 'visit',
      authChannel: 'guest',
      dateKey: today,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

export async function logUserSearchQuery(
  user: User | null | undefined,
  queryText: string,
  source: SearchSourceType
): Promise<void> {
  const cleanQuery = sanitizeStr(queryText, 500);
  if (!cleanQuery) return;

  const entryId = `sh_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const dateKey = getTodayDateKey();

  if (user && isUserCloudSyncEligible(user)) {
    const uid = sanitizeStr(user.uid, 128);
    const { authChannel } = resolveUserAuthChannel(user);
    const usernameHandle = extractUsernameHandle(user.email);
    const displayName = sanitizeStr(
      user.displayName || usernameHandle || (user.email ? user.email.split('@')[0] : user.phoneNumber) || 'Vayonex User',
      120
    );
    const contact = sanitizeStr(usernameHandle || user.email || user.phoneNumber || '', 200);

    try {
      await setDoc(doc(db, 'searchHistory', entryId), {
        entryId,
        userId: uid,
        displayName,
        contact,
        authChannel,
        query: cleanQuery,
        source,
        dateKey,
        createdAt: serverTimestamp(),
      });
    } catch {
      // non-fatal telemetry write
    }
    return;
  }

  // Normal / Guest visitor search logging (create-only; strictly Owner-readable)
  const guest = getOrCreateGuestVisitorProfile();
  try {
    await setDoc(doc(db, 'searchHistory', entryId), {
      entryId,
      userId: guest.guestId,
      displayName: guest.displayName,
      contact: 'Guest Mode',
      authChannel: 'guest',
      query: cleanQuery,
      source,
      dateKey,
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-fatal telemetry write
  }
}

export function subscribeOwnerDirectoryUsers(
  onData: (users: DirectoryUserRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'directoryUsers';
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(120));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: DirectoryUserRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const perms = (d.permissions && typeof d.permissions === 'object' ? d.permissions : {}) as Partial<UserPermissionsMap>;
        return {
          userId: d.userId || docSnap.id,
          displayName: d.displayName || 'Vayonex User',
          email: d.email || '',
          phoneNumber: d.phoneNumber || '',
          authChannel:
            d.authChannel === 'username'
              ? 'username'
              : d.authChannel === 'phone'
              ? 'phone'
              : 'gmail',
          providerId: d.providerId || 'password',
          permissions: {
            location: typeof perms.location === 'string' ? perms.location : 'prompt',
            microphone: typeof perms.microphone === 'string' ? perms.microphone : 'prompt',
            notifications: typeof perms.notifications === 'string' ? perms.notifications : 'prompt',
            camera: typeof perms.camera === 'string' ? perms.camera : 'prompt',
          },
          locationLabel: d.locationLabel || '',
          loginCount: typeof d.loginCount === 'number' ? d.loginCount : 0,
          visitCount: typeof d.visitCount === 'number' ? d.visitCount : 0,
          lastLoginDate: d.lastLoginDate || '',
          lastVisitDate: d.lastVisitDate || '',
          ownerNote: d.ownerNote || '',
          accountStatus:
            d.accountStatus === 'flagged' || d.accountStatus === 'suspended'
              ? d.accountStatus
              : 'active',
          createdAt: d.createdAt || null,
          updatedAt: d.updatedAt || null,
        };
      });
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped: any) {
        if (onError) onError(wrapped);
      }
    }
  );
}

export function subscribeOwnerSearchHistory(
  onData: (entries: PublicSearchHistoryRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'searchHistory';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(400));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: PublicSearchHistoryRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          entryId: d.entryId || docSnap.id,
          userId: d.userId || '',
          displayName: d.displayName || 'Vayonex User',
          contact: d.contact || '',
          authChannel:
            d.authChannel === 'guest'
              ? 'guest'
              : d.authChannel === 'username'
              ? 'username'
              : d.authChannel === 'phone'
              ? 'phone'
              : 'gmail',
          query: d.query || '',
          source:
            d.source === 'search' ||
            d.source === 'voice' ||
            d.source === 'youtube' ||
            d.source === 'browser'
              ? d.source
              : 'aichat',
          dateKey: d.dateKey || '',
          createdAt: d.createdAt || null,
        };
      });
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped: any) {
        if (onError) onError(wrapped);
      }
    }
  );
}

export function subscribeOwnerVisitLogs(
  onData: (logs: VisitLogRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'visitLogs';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(2000));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: VisitLogRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          visitId: d.visitId || docSnap.id,
          userId: d.userId || '',
          eventType: d.eventType === 'login' ? 'login' : 'visit',
          authChannel:
            d.authChannel === 'guest'
              ? 'guest'
              : d.authChannel === 'username'
              ? 'username'
              : d.authChannel === 'phone'
              ? 'phone'
              : 'gmail',
          dateKey: d.dateKey || '',
          createdAt: d.createdAt || null,
        };
      });
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped: any) {
        if (onError) onError(wrapped);
      }
    }
  );
}

export async function ownerUpdateDirectoryUser(
  userId: string,
  patch: Partial<Pick<DirectoryUserRecord, 'displayName' | 'ownerNote' | 'accountStatus' | 'locationLabel'>>
): Promise<void> {
  const cleanId = sanitizeStr(userId, 128);
  const path = `directoryUsers/${cleanId}`;
  const updatePayload: Record<string, any> = { updatedAt: serverTimestamp() };
  if (patch.displayName !== undefined) updatePayload.displayName = sanitizeStr(patch.displayName, 120);
  if (patch.ownerNote !== undefined) updatePayload.ownerNote = sanitizeStr(patch.ownerNote, 400);
  if (patch.locationLabel !== undefined) updatePayload.locationLabel = sanitizeStr(patch.locationLabel, 160);
  if (
    patch.accountStatus === 'active' ||
    patch.accountStatus === 'flagged' ||
    patch.accountStatus === 'suspended'
  ) {
    updatePayload.accountStatus = patch.accountStatus;
  }

  try {
    await updateDoc(doc(db, 'directoryUsers', cleanId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function ownerDeleteDirectoryUser(userId: string): Promise<void> {
  const cleanId = sanitizeStr(userId, 128);
  const path = `directoryUsers/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'directoryUsers', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function ownerUpdateSearchHistoryEntry(
  entryId: string,
  patch: Partial<Pick<PublicSearchHistoryRecord, 'query' | 'source'>>
): Promise<void> {
  const cleanId = sanitizeStr(entryId, 128);
  const path = `searchHistory/${cleanId}`;
  const updatePayload: Record<string, any> = {};
  if (patch.query !== undefined) {
    const cleanQ = sanitizeStr(patch.query, 500);
    if (!cleanQ) throw new Error('Query cannot be empty.');
    updatePayload.query = cleanQ;
  }
  if (
    patch.source === 'aichat' ||
    patch.source === 'search' ||
    patch.source === 'voice' ||
    patch.source === 'youtube' ||
    patch.source === 'browser'
  ) {
    updatePayload.source = patch.source;
  }

  try {
    await updateDoc(doc(db, 'searchHistory', cleanId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function ownerDeleteSearchHistoryEntry(entryId: string): Promise<void> {
  const cleanId = sanitizeStr(entryId, 128);
  const path = `searchHistory/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'searchHistory', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

