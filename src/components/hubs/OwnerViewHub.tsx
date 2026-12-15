import React, { useState, useEffect, useMemo } from 'react';
import {
  Shield,
  MapPin,
  Users,
  Radio,
  Search,
  ExternalLink,
  Copy,
  Check,
  Trash2,
  RefreshCw,
  Settings,
  Lock,
  Clock,
  LocateFixed,
  Loader2,
  AlertTriangle,
  KeyRound,
  Save,
  Megaphone,
  Mail,
  Phone,
  History,
  Edit3,
  X,
  Mic,
  Bell,
  Camera,
  TrendingUp,
  LogIn,
  FileText,
  AtSign,
  UserRound,
  CalendarDays,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  LocationCheckinRecord,
  LocationHistoryRecord,
  OwnerAppSettings,
  DEFAULT_OWNER_SETTINGS,
  PRIMARY_OWNER_EMAIL,
  PRIMARY_OWNER_PHONE,
  DirectoryUserRecord,
  PublicSearchHistoryRecord,
  VisitLogRecord,
  AccountStatusType,
  SearchSourceType,
  getTodayDateKey,
  checkIsOwnerOrAdmin,
  subscribeOwnerLocationCheckins,
  subscribeOwnerDirectoryUsers,
  subscribeOwnerSearchHistory,
  subscribeOwnerVisitLogs,
  fetchUserLocationHistory,
  deleteLocationCheckin,
  fetchOwnerAppSettings,
  saveOwnerAppSettings,
  ownerUpdateDirectoryUser,
  ownerDeleteDirectoryUser,
  ownerUpdateSearchHistoryEntry,
  ownerDeleteSearchHistoryEntry,
} from '../../services/firestoreDb';
import {
  FIREBASE_CONSOLE_PROVIDERS_URL,
  formatPublicContactLabel,
  logout,
} from '../../services/firebaseAuth';
import { useUserLocation } from '../../services/locationService';
import { audioFx } from '../../services/audioFx';

interface OwnerViewHubProps {
  currentUser: User | null;
  authReady: boolean;
  onOpenAuthModal: () => void;
}

type OwnerConsoleTab = 'username' | 'gmail' | 'phone' | 'history' | 'locations' | 'settings';

function formatTimestamp(ts: any): string {
  if (!ts) return 'Just now';
  try {
    const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
    return date.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Recent';
  }
}

function permBadgeClass(state: string): string {
  if (state === 'granted') return 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40';
  if (state === 'denied') return 'bg-rose-950/70 text-rose-300 border-rose-500/40';
  return 'bg-slate-900 text-slate-400 border-slate-700';
}

function permLabel(state: string): string {
  if (state === 'granted') return 'Allowed';
  if (state === 'denied') return 'Blocked';
  if (state === 'unsupported') return 'N/A';
  return 'Not set';
}

export const OwnerViewHub: React.FC<OwnerViewHubProps> = ({
  currentUser,
  authReady,
  onOpenAuthModal,
}) => {
  const [isOwnerVerified, setIsOwnerVerified] = useState(false);
  const [checkingRole, setCheckingRole] = useState(true);
  const [activeSubTab, setActiveSubTab] = useState<OwnerConsoleTab>('history');

  // Live Owner Datasets
  const [directoryUsers, setDirectoryUsers] = useState<DirectoryUserRecord[]>([]);
  const [searchHistory, setSearchHistory] = useState<PublicSearchHistoryRecord[]>([]);
  const [visitLogs, setVisitLogs] = useState<VisitLogRecord[]>([]);
  const [checkins, setCheckins] = useState<LocationCheckinRecord[]>([]);

  // Selection & Filters
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const [selectedDirectoryUid, setSelectedDirectoryUid] = useState<string | null>(null);
  const [historySearchTerm, setHistorySearchTerm] = useState('');
  const [historySourceFilter, setHistorySourceFilter] = useState<'all' | SearchSourceType>('all');
  const [historyVisitorFilter, setHistoryVisitorFilter] = useState<'all' | 'guest' | 'signed_in'>('all');
  const [locSearchTerm, setLocSearchTerm] = useState('');
  const [locStatusFilter, setLocStatusFilter] = useState<'all' | 'live_tracking' | 'active'>('all');
  const [selectedLocUserId, setSelectedLocUserId] = useState<string | null>(null);
  const [locationTrail, setLocationTrail] = useState<LocationHistoryRecord[]>([]);
  const [loadingTrail, setLoadingTrail] = useState(false);

  // Inline Editing State — Directory User File
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserLocation, setEditUserLocation] = useState('');
  const [editUserStatus, setEditUserStatus] = useState<AccountStatusType>('active');
  const [editUserNote, setEditUserNote] = useState('');
  const [savingUserEdit, setSavingUserEdit] = useState(false);

  // Inline Editing State — History Entry
  const [editingHistoryId, setEditingHistoryId] = useState<string | null>(null);
  const [editHistoryQuery, setEditHistoryQuery] = useState('');
  const [editHistorySource, setEditHistorySource] = useState<SearchSourceType>('aichat');
  const [savingHistoryEdit, setSavingHistoryEdit] = useState(false);

  // Feedback & Utility
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Owner Global Settings
  const [settings, setSettings] = useState<OwnerAppSettings>(DEFAULT_OWNER_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);

  const { status: localGeoStatus, requestLocation, syncNow } = useUserLocation();
  const [syncingSelf, setSyncingSelf] = useState(false);

  const flashToast = (msg: string) => {
    setStatusToast(msg);
    window.setTimeout(() => setStatusToast((cur) => (cur === msg ? null : cur)), 2800);
  };

  // Verify Owner/Admin access whenever auth user changes
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    setCheckingRole(true);
    setErrorBanner(null);

    if (!currentUser) {
      setIsOwnerVerified(false);
      setCheckingRole(false);
      return;
    }

    checkIsOwnerOrAdmin(currentUser)
      .then((allowed) => {
        if (!cancelled) {
          setIsOwnerVerified(allowed);
          setCheckingRole(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsOwnerVerified(false);
          setCheckingRole(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, currentUser?.uid, currentUser?.email, currentUser?.phoneNumber, currentUser?.emailVerified]);

  // Subscribe to all Owner collections once verified
  useEffect(() => {
    if (!authReady || !currentUser || !isOwnerVerified) {
      setDirectoryUsers([]);
      setSearchHistory([]);
      setVisitLogs([]);
      setCheckins([]);
      return;
    }

    const unsubDir = subscribeOwnerDirectoryUsers(
      (rows) => setDirectoryUsers(rows),
      (err) => setErrorBanner(err?.message || 'Unable to load user directory files.')
    );
    const unsubHist = subscribeOwnerSearchHistory(
      (rows) => setSearchHistory(rows),
      (err) => setErrorBanner(err?.message || 'Unable to load user search history.')
    );
    const unsubVisits = subscribeOwnerVisitLogs(
      (rows) => setVisitLogs(rows),
      () => {}
    );
    const unsubLoc = subscribeOwnerLocationCheckins(
      (rows) => setCheckins(rows),
      () => {}
    );

    fetchOwnerAppSettings()
      .then((cfg) => setSettings(cfg))
      .catch(() => {});

    return () => {
      unsubDir();
      unsubHist();
      unsubVisits();
      unsubLoc();
    };
  }, [authReady, currentUser?.uid, isOwnerVerified]);

  // Real-time Analytics KPIs (Includes BOTH Guest & Google Visitors)
  const todayKey = getTodayDateKey();
  const analytics = useMemo(() => {
    const usernameUsers = directoryUsers.filter((u) => u.authChannel === 'username');
    const gmailUsers = directoryUsers.filter((u) => u.authChannel === 'gmail');
    const phoneUsers = directoryUsers.filter((u) => u.authChannel === 'phone');

    const allVisitEvents = visitLogs.filter((v) => v.eventType === 'visit');
    const guestVisitsTotal = allVisitEvents.filter((v) => v.authChannel === 'guest').length;
    const signedInVisitsLogs = allVisitEvents.filter((v) => v.authChannel !== 'guest').length;

    const todayVisitEvents = allVisitEvents.filter((v) => v.dateKey === todayKey);
    const todayVisits = todayVisitEvents.length;
    const todayGuestVisits = todayVisitEvents.filter((v) => v.authChannel === 'guest').length;
    const todayGoogleVisits = todayVisitEvents.filter((v) => v.authChannel !== 'guest').length;
    const todayUniqueVisitors = new Set(todayVisitEvents.map((v) => v.userId).filter(Boolean)).size;

    const totalLoginsFromLogs = visitLogs.filter((v) => v.eventType === 'login').length;
    const todayLogins = visitLogs.filter((v) => v.eventType === 'login' && v.dateKey === todayKey).length;

    const sumUserVisits = directoryUsers.reduce((acc, u) => acc + (u.visitCount || 0), 0);
    const sumUserLogins = directoryUsers.reduce((acc, u) => acc + (u.loginCount || 0), 0);

    const todaySearches = searchHistory.filter((s) => s.dateKey === todayKey).length;
    const guestSearchesTotal = searchHistory.filter((s) => s.authChannel === 'guest').length;
    const signedInSearchesTotal = searchHistory.length - guestSearchesTotal;

    // Build daily visits & searches summary for recent days (newest first, max 7 days)
    const dailyMap = new Map<string, { dateKey: string; visits: number; guestVisits: number; searches: number }>();
    dailyMap.set(todayKey, { dateKey: todayKey, visits: 0, guestVisits: 0, searches: 0 });
    for (const v of allVisitEvents) {
      if (!v.dateKey) continue;
      const entry = dailyMap.get(v.dateKey) || { dateKey: v.dateKey, visits: 0, guestVisits: 0, searches: 0 };
      entry.visits += 1;
      if (v.authChannel === 'guest') entry.guestVisits += 1;
      dailyMap.set(v.dateKey, entry);
    }
    for (const s of searchHistory) {
      if (!s.dateKey) continue;
      const entry = dailyMap.get(s.dateKey) || { dateKey: s.dateKey, visits: 0, guestVisits: 0, searches: 0 };
      entry.searches += 1;
      dailyMap.set(s.dateKey, entry);
    }
    const dailyBreakdown = Array.from(dailyMap.values())
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .slice(0, 7);

    return {
      totalVisits: guestVisitsTotal + Math.max(signedInVisitsLogs, sumUserVisits),
      guestVisitsTotal,
      signedInVisitsTotal: Math.max(signedInVisitsLogs, sumUserVisits),
      todayVisits,
      todayGuestVisits,
      todayGoogleVisits,
      todayUniqueVisitors,
      totalLogins: Math.max(totalLoginsFromLogs, sumUserLogins),
      todayLogins,
      totalSearches: searchHistory.length,
      todaySearches,
      guestSearchesTotal,
      signedInSearchesTotal,
      dailyBreakdown,
      usernameCount: usernameUsers.length,
      gmailCount: gmailUsers.length,
      phoneCount: phoneUsers.length,
      liveGpsCount: checkins.length,
    };
  }, [directoryUsers, visitLogs, searchHistory, checkins, todayKey]);

  // Filtered Username / Gmail / Phone user file list
  const activeChannelUsers = useMemo(() => {
    const targetChannel =
      activeSubTab === 'username'
        ? 'username'
        : activeSubTab === 'phone'
        ? 'phone'
        : 'gmail';
    const q = userSearchTerm.trim().toLowerCase();
    return directoryUsers.filter((u) => {
      if (u.authChannel !== targetChannel) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phoneNumber.toLowerCase().includes(q) ||
        u.locationLabel.toLowerCase().includes(q) ||
        u.ownerNote.toLowerCase().includes(q)
      );
    });
  }, [directoryUsers, activeSubTab, userSearchTerm]);

  const selectedDirectoryUser = useMemo(() => {
    if (!activeChannelUsers.length) return null;
    return activeChannelUsers.find((u) => u.userId === selectedDirectoryUid) || activeChannelUsers[0];
  }, [activeChannelUsers, selectedDirectoryUid]);

  const selectedUserHistory = useMemo(() => {
    if (!selectedDirectoryUser) return [];
    return searchHistory.filter((h) => h.userId === selectedDirectoryUser.userId);
  }, [searchHistory, selectedDirectoryUser]);

  // Filtered All Search History (Guests + Signed-in Users)
  const filteredSearchHistory = useMemo(() => {
    const q = historySearchTerm.trim().toLowerCase();
    return searchHistory.filter((h) => {
      if (historySourceFilter !== 'all' && h.source !== historySourceFilter) return false;
      if (historyVisitorFilter === 'guest' && h.authChannel !== 'guest') return false;
      if (historyVisitorFilter === 'signed_in' && h.authChannel === 'guest') return false;
      if (!q) return true;
      return (
        h.query.toLowerCase().includes(q) ||
        h.displayName.toLowerCase().includes(q) ||
        h.contact.toLowerCase().includes(q) ||
        h.userId.toLowerCase().includes(q)
      );
    });
  }, [searchHistory, historySearchTerm, historySourceFilter, historyVisitorFilter]);

  // Filtered Locations
  const filteredCheckins = useMemo(() => {
    const q = locSearchTerm.trim().toLowerCase();
    return checkins.filter((rec) => {
      if (locStatusFilter !== 'all' && rec.trackingStatus !== locStatusFilter) return false;
      if (!q) return true;
      return (
        rec.displayName.toLowerCase().includes(q) ||
        rec.email.toLowerCase().includes(q) ||
        rec.label.toLowerCase().includes(q) ||
        rec.city.toLowerCase().includes(q)
      );
    });
  }, [checkins, locSearchTerm, locStatusFilter]);

  const selectedLocationRecord = useMemo(() => {
    if (!filteredCheckins.length) return null;
    return filteredCheckins.find((r) => r.userId === selectedLocUserId) || filteredCheckins[0];
  }, [filteredCheckins, selectedLocUserId]);

  useEffect(() => {
    if (!isOwnerVerified || !selectedLocationRecord?.userId) {
      setLocationTrail([]);
      return;
    }
    let cancelled = false;
    setLoadingTrail(true);
    fetchUserLocationHistory(selectedLocationRecord.userId)
      .then((entries) => {
        if (!cancelled) setLocationTrail(entries);
      })
      .catch(() => {
        if (!cancelled) setLocationTrail([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingTrail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOwnerVerified, selectedLocationRecord?.userId, selectedLocationRecord?.updatedAt?.seconds]);

  // Start editing a user dossier
  const beginEditUser = (u: DirectoryUserRecord) => {
    audioFx.playClick();
    setEditingUserId(u.userId);
    setEditUserName(u.displayName);
    setEditUserLocation(u.locationLabel);
    setEditUserStatus(u.accountStatus);
    setEditUserNote(u.ownerNote);
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUserId) return;
    setSavingUserEdit(true);
    setErrorBanner(null);
    try {
      await ownerUpdateDirectoryUser(editingUserId, {
        displayName: editUserName.trim() || 'Vayonex User',
        locationLabel: editUserLocation.trim(),
        accountStatus: editUserStatus,
        ownerNote: editUserNote.trim(),
      });
      setEditingUserId(null);
      audioFx.playAcknowledge();
      flashToast('User file updated.');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Unable to update user file.');
    } finally {
      setSavingUserEdit(false);
    }
  };

  const handleDeleteUserFile = async (userId: string) => {
    audioFx.playClick();
    setDeletingId(userId);
    try {
      await ownerDeleteDirectoryUser(userId);
      if (selectedDirectoryUid === userId) setSelectedDirectoryUid(null);
      if (editingUserId === userId) setEditingUserId(null);
      audioFx.playAcknowledge();
      flashToast('User file removed.');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Unable to delete user file.');
    } finally {
      setDeletingId(null);
    }
  };

  const beginEditHistory = (entry: PublicSearchHistoryRecord) => {
    audioFx.playClick();
    setEditingHistoryId(entry.entryId);
    setEditHistoryQuery(entry.query);
    setEditHistorySource(entry.source);
  };

  const handleSaveHistoryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHistoryId || !editHistoryQuery.trim()) return;
    setSavingHistoryEdit(true);
    setErrorBanner(null);
    try {
      await ownerUpdateSearchHistoryEntry(editingHistoryId, {
        query: editHistoryQuery.trim(),
        source: editHistorySource,
      });
      setEditingHistoryId(null);
      audioFx.playAcknowledge();
      flashToast('Search history entry updated.');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Unable to update history entry.');
    } finally {
      setSavingHistoryEdit(false);
    }
  };

  const handleDeleteHistoryEntry = async (entryId: string) => {
    audioFx.playClick();
    setDeletingId(entryId);
    try {
      await ownerDeleteSearchHistoryEntry(entryId);
      if (editingHistoryId === entryId) setEditingHistoryId(null);
      audioFx.playAcknowledge();
      flashToast('History entry deleted.');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Unable to delete history entry.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteLocationRecord = async (userId: string) => {
    audioFx.playClick();
    setDeletingId(userId);
    try {
      await deleteLocationCheckin(userId);
      if (selectedLocUserId === userId) setSelectedLocUserId(null);
      audioFx.playAcknowledge();
      flashToast('GPS record deleted.');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Could not remove location record.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleCopyCoords = (rec: LocationCheckinRecord) => {
    navigator.clipboard
      .writeText(`${rec.latitude.toFixed(6)}, ${rec.longitude.toFixed(6)} (${rec.label || rec.city})`)
      .catch(() => {});
    setCopiedId(rec.userId);
    audioFx.playClick();
    window.setTimeout(() => setCopiedId((cur) => (cur === rec.userId ? null : cur)), 1800);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    audioFx.playClick();
    setSavingSettings(true);
    try {
      await saveOwnerAppSettings(currentUser, {
        allowLocationSync: settings.allowLocationSync,
        requireLocationConsentBanner: settings.requireLocationConsentBanner,
        ownerBannerMessage: settings.ownerBannerMessage,
      });
      audioFx.playAcknowledge();
      flashToast('Owner settings saved & broadcast live.');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Unable to save owner settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSyncOwnerSelf = async () => {
    audioFx.playClick();
    setSyncingSelf(true);
    try {
      if (localGeoStatus !== 'granted') {
        await requestLocation();
      } else {
        await syncNow();
      }
      audioFx.playAcknowledge();
    } finally {
      setSyncingSelf(false);
    }
  };

  // Loading state
  if (!authReady || checkingRole) {
    return (
      <div className="min-h-[420px] rounded-xl bg-slate-950/90 border border-cyan-500/25 flex flex-col items-center justify-center gap-3 p-8 text-center">
        <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
        <div className="font-hud text-sm uppercase tracking-wider text-cyan-300">
          Verifying Owner Credentials...
        </div>
      </div>
    );
  }

  // Strict Owner Access Gate
  if (!currentUser || !isOwnerVerified) {
    return (
      <div className="min-h-[440px] rounded-xl bg-slate-950/90 border border-amber-500/35 flex flex-col items-center justify-center p-8 text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
          <Lock className="w-8 h-8" />
        </div>
        <div className="space-y-2 max-w-lg">
          <div className="text-[11px] font-mono-tech uppercase tracking-widest text-amber-400">
            OWNER ONLY CONSOLE
          </div>
          <h2 className="font-hud text-2xl font-bold text-white uppercase tracking-wider">
            Restricted to Verified Owner
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Owner View is accessible exclusively to{' '}
            <strong className="text-cyan-300">{PRIMARY_OWNER_EMAIL}</strong> or verified owner mobile{' '}
            <strong className="text-cyan-300">{PRIMARY_OWNER_PHONE}</strong>.
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            audioFx.playClick();
            if (currentUser) await logout();
            onOpenAuthModal();
          }}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-hud text-xs uppercase font-bold tracking-wider transition-colors cursor-pointer"
        >
          <KeyRound className="w-4 h-4" />
          <span>Sign In as Owner</span>
        </button>
      </div>
    );
  }

  const subTabs: Array<{ id: OwnerConsoleTab; label: string; icon: any; count?: number }> = [
    { id: 'history', label: 'Live History', icon: History, count: analytics.totalSearches },
    { id: 'gmail', label: 'Google Users', icon: Mail, count: analytics.gmailCount },
    ...(analytics.usernameCount > 0
      ? [{ id: 'username' as OwnerConsoleTab, label: 'Username Files', icon: AtSign, count: analytics.usernameCount }]
      : []),
    ...(analytics.phoneCount > 0
      ? [{ id: 'phone' as OwnerConsoleTab, label: 'Phone Files', icon: Phone, count: analytics.phoneCount }]
      : []),
    { id: 'locations', label: 'Live GPS', icon: MapPin, count: analytics.liveGpsCount },
    { id: 'settings', label: 'Owner Controls', icon: Settings },
  ];

  return (
    <div className="space-y-5">
      {/* Owner Header Banner */}
      <div className="p-4 rounded-xl bg-slate-900/90 border border-emerald-500/35 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-300">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] font-mono-tech text-emerald-400 uppercase tracking-widest flex items-center gap-2">
              <span>VERIFIED OWNER // {currentUser.email || currentUser.phoneNumber}</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <h2 className="font-hud text-lg text-white uppercase tracking-wider font-bold">
              Vayonex Owner Control Center
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingSelf}
            onClick={handleSyncOwnerSelf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-400/50 text-xs font-mono-tech transition-colors cursor-pointer disabled:opacity-50"
          >
            {syncingSelf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <LocateFixed className="w-3.5 h-3.5" />
            )}
            <span>Sync My GPS</span>
          </button>
          <a
            href={FIREBASE_CONSOLE_PROVIDERS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-mono-tech transition-colors"
          >
            <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
            <span>Firebase Auth</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {errorBanner && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="break-words">{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {statusToast && (
        <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{statusToast}</span>
        </div>
      )}

      {/* Essential Owner KPI Metrics Grid (Real-Time Live Counters) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-3.5 rounded-xl bg-slate-950/90 border border-emerald-500/35 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-emerald-300 font-mono-tech">
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Today Visits
            </span>
            <CalendarDays className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="font-hud text-2xl font-bold text-emerald-200 tabular-nums">
            {analytics.todayVisits}
          </div>
          <div className="text-[11px] text-slate-400 font-mono-tech">
            Guest: {analytics.todayGuestVisits} · Google: {analytics.todayGoogleVisits}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-950/90 border border-cyan-500/30 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-cyan-300 font-mono-tech">
            <span>Total Visits</span>
            <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="font-hud text-2xl font-bold text-white tabular-nums">
            {analytics.totalVisits}
          </div>
          <div className="text-[11px] text-slate-400 font-mono-tech">
            Guest: {analytics.guestVisitsTotal} · Google: {analytics.signedInVisitsTotal}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-950/90 border border-amber-500/30 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-amber-300 font-mono-tech">
            <span>Total Searches</span>
            <Search className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="font-hud text-2xl font-bold text-amber-200 tabular-nums">
            {analytics.totalSearches}
          </div>
          <div className="text-[11px] text-amber-300/80 font-mono-tech">
            Today: {analytics.todaySearches} · Guest: {analytics.guestSearchesTotal}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-950/90 border border-blue-500/25 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-tech">
            <span>Total Logins</span>
            <LogIn className="w-3.5 h-3.5 text-blue-400" />
          </div>
          <div className="font-hud text-2xl font-bold text-blue-200 tabular-nums">
            {analytics.totalLogins}
          </div>
          <div className="text-[11px] text-blue-300/80 font-mono-tech">
            Today: {analytics.todayLogins}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-950/90 border border-purple-500/25 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-tech">
            <span>Google Users</span>
            <Mail className="w-3.5 h-3.5 text-purple-400" />
          </div>
          <div className="font-hud text-2xl font-bold text-purple-200 tabular-nums">
            {analytics.gmailCount}
          </div>
          <div className="text-[11px] text-slate-500">Saved accounts</div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-tech">
            <span>Live GPS</span>
            <Radio className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="font-hud text-2xl font-bold text-white tabular-nums">
            {analytics.liveGpsCount}
          </div>
          <div className="text-[11px] text-slate-500">Synced coordinates</div>
        </div>
      </div>

      {/* Owner Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-xl bg-slate-950/90 border border-slate-800">
        {subTabs.map((t) => {
          const Icon = t.icon;
          const active = activeSubTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                audioFx.playClick();
                setActiveSubTab(t.id);
                setSelectedDirectoryUid(null);
                setEditingUserId(null);
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-900 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {typeof t.count === 'number' && (
                <span
                  className={`text-[10px] font-mono-tech px-1.5 py-0.5 rounded tabular-nums ${
                    active ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-900 text-cyan-300'
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* USERNAME, GMAIL & PHONE USER FILES (FULL DOSSIER + PERMISSIONS + HISTORY + OWNER EDIT) */}
      {(activeSubTab === 'username' || activeSubTab === 'gmail' || activeSubTab === 'phone') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: File List */}
          <div className="lg:col-span-5 rounded-xl bg-slate-950/90 border border-cyan-500/25 flex flex-col overflow-hidden">
            <div className="p-3.5 border-b border-slate-800 bg-slate-900/70 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-white">
                <span className="flex items-center gap-2">
                  {activeSubTab === 'username' ? (
                    <AtSign className="w-4 h-4 text-purple-400" />
                  ) : activeSubTab === 'gmail' ? (
                    <Mail className="w-4 h-4 text-blue-400" />
                  ) : (
                    <Phone className="w-4 h-4 text-purple-400" />
                  )}
                  <span>
                    {activeSubTab === 'username'
                      ? 'Username Account Files (@username)'
                      : activeSubTab === 'gmail'
                      ? 'Gmail / Google User Files'
                      : 'Phone Verified User Files'}
                  </span>
                </span>
                <span className="text-[11px] font-mono-tech text-slate-400">
                  {activeChannelUsers.length} files
                </span>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearchTerm}
                  onChange={(e) => setUserSearchTerm(e.target.value)}
                  placeholder={
                    activeSubTab === 'username'
                      ? 'Search @username, name, location, note...'
                      : activeSubTab === 'gmail'
                      ? 'Search name, Gmail, location, note...'
                      : 'Search name, phone number, location...'
                  }
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-800/80 max-h-[520px] overflow-y-auto">
              {activeChannelUsers.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <FileText className="w-8 h-8 text-slate-600 mx-auto" />
                  <div className="text-sm font-semibold text-slate-300">
                    No {activeSubTab === 'username' ? '@username' : activeSubTab === 'gmail' ? 'Gmail' : 'Phone'} user files yet
                  </div>
                  <p className="text-xs text-slate-500 max-w-xs mx-auto">
                    Whenever someone creates a {activeSubTab === 'username' ? '@username & password account' : activeSubTab === 'gmail' ? 'Google / Gmail account' : 'Phone OTP account'}, their profile, granted permissions, and search history automatically appear here.
                  </p>
                </div>
              ) : (
                activeChannelUsers.map((u) => {
                  const selected = selectedDirectoryUser?.userId === u.userId;
                  const grantedCount = Object.values(u.permissions).filter((p) => p === 'granted').length;
                  return (
                    <button
                      key={u.userId}
                      type="button"
                      onClick={() => {
                        audioFx.playClick();
                        setSelectedDirectoryUid(u.userId);
                        setEditingUserId(null);
                      }}
                      className={`w-full text-left p-3.5 transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                        selected
                          ? 'bg-cyan-500/12 border-l-2 border-l-cyan-400'
                          : 'hover:bg-slate-900/70'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-white truncate">
                            {u.displayName}
                          </span>
                          {u.accountStatus !== 'active' && (
                            <span
                              className={`text-[10px] font-mono-tech uppercase px-1.5 py-0.5 rounded border ${
                                u.accountStatus === 'suspended'
                                  ? 'bg-rose-950/70 text-rose-300 border-rose-500/40'
                                  : 'bg-amber-950/70 text-amber-300 border-amber-500/40'
                              }`}
                            >
                              {u.accountStatus}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-cyan-300 font-mono-tech truncate">
                          {activeSubTab === 'phone'
                            ? u.phoneNumber || formatPublicContactLabel(u.email)
                            : formatPublicContactLabel(u.email, u.phoneNumber)}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-400">
                          <span>{grantedCount}/4 perms</span>
                          <span>·</span>
                          <span>{u.visitCount} visits</span>
                          <span>·</span>
                          <span>{u.loginCount} logins</span>
                        </div>
                      </div>
                      <div className="text-[10px] font-mono-tech text-slate-500 shrink-0">
                        {formatTimestamp(u.updatedAt)}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Complete User File Dossier + Edit Controls + Their History */}
          <div className="lg:col-span-7 rounded-xl bg-slate-950/90 border border-cyan-500/25 p-5 space-y-5">
            {!selectedDirectoryUser ? (
              <div className="h-full min-h-[340px] flex flex-col items-center justify-center text-center text-slate-500 text-xs space-y-2">
                <Users className="w-7 h-7 text-slate-700" />
                <span>Select a user file on the left to inspect permissions, full history, or edit</span>
              </div>
            ) : (
              <>
                {/* Dossier Header + Edit/Delete */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-white">
                        {selectedDirectoryUser.displayName}
                      </h3>
                      <span
                        className={`text-[10px] font-mono-tech uppercase px-2 py-0.5 rounded border ${
                          selectedDirectoryUser.accountStatus === 'active'
                            ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40'
                            : selectedDirectoryUser.accountStatus === 'flagged'
                            ? 'bg-amber-950/70 text-amber-300 border-amber-500/40'
                            : 'bg-rose-950/70 text-rose-300 border-rose-500/40'
                        }`}
                      >
                        {selectedDirectoryUser.accountStatus}
                      </span>
                    </div>
                    <div className="text-xs font-mono-tech text-cyan-300">
                      {formatPublicContactLabel(
                        selectedDirectoryUser.email,
                        selectedDirectoryUser.phoneNumber
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Provider: {selectedDirectoryUser.providerId} · Visits: {selectedDirectoryUser.visitCount} · Logins: {selectedDirectoryUser.loginCount} · Last active: {formatTimestamp(selectedDirectoryUser.updatedAt)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        editingUserId === selectedDirectoryUser.userId
                          ? setEditingUserId(null)
                          : beginEditUser(selectedDirectoryUser)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-400/45 text-xs font-semibold cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{editingUserId === selectedDirectoryUser.userId ? 'Cancel' : 'Edit File'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === selectedDirectoryUser.userId}
                      onClick={() => handleDeleteUserFile(selectedDirectoryUser.userId)}
                      className="p-2 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-500/35 cursor-pointer disabled:opacity-50"
                      title="Delete user file"
                    >
                      {deletingId === selectedDirectoryUser.userId ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Inline Owner Edit Form */}
                {editingUserId === selectedDirectoryUser.userId && (
                  <form
                    onSubmit={handleSaveUserEdit}
                    className="p-4 rounded-xl bg-slate-900/95 border border-cyan-500/40 space-y-3 text-xs"
                  >
                    <div className="font-semibold text-cyan-200 uppercase font-mono-tech text-[11px]">
                      Owner Full Edit — User File
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-slate-400 block">Display Name</label>
                        <input
                          type="text"
                          maxLength={120}
                          value={editUserName}
                          onChange={(e) => setEditUserName(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-400"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-slate-400 block">Account Status</label>
                        <select
                          value={editUserStatus}
                          onChange={(e) => setEditUserStatus(e.target.value as AccountStatusType)}
                          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-400"
                        >
                          <option value="active">Active</option>
                          <option value="flagged">Flagged</option>
                          <option value="suspended">Suspended</option>
                        </select>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-slate-400 block">Location Label</label>
                      <input
                        type="text"
                        maxLength={160}
                        value={editUserLocation}
                        onChange={(e) => setEditUserLocation(e.target.value)}
                        placeholder="City, State"
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-slate-400 block">Owner Private Note</label>
                      <textarea
                        rows={2}
                        maxLength={400}
                        value={editUserNote}
                        onChange={(e) => setEditUserNote(e.target.value)}
                        placeholder="Add private notes about this user..."
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-400 resize-none"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingUserId(null)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingUserEdit}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {savingUserEdit ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>Save Changes</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Permissions Allowed by User */}
                <div className="space-y-2.5">
                  <div className="text-xs font-mono-tech uppercase text-cyan-400">
                    Permissions Granted by User
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    {[
                      {
                        label: 'Location',
                        icon: MapPin,
                        state: selectedDirectoryUser.permissions.location,
                      },
                      {
                        label: 'Microphone',
                        icon: Mic,
                        state: selectedDirectoryUser.permissions.microphone,
                      },
                      {
                        label: 'Notifications',
                        icon: Bell,
                        state: selectedDirectoryUser.permissions.notifications,
                      },
                      {
                        label: 'Camera',
                        icon: Camera,
                        state: selectedDirectoryUser.permissions.camera,
                      },
                    ].map((p) => {
                      const Icon = p.icon;
                      return (
                        <div
                          key={p.label}
                          className={`p-2.5 rounded-lg border space-y-1 ${permBadgeClass(p.state)}`}
                        >
                          <div className="flex items-center gap-1.5 font-medium">
                            <Icon className="w-3.5 h-3.5" />
                            <span>{p.label}</span>
                          </div>
                          <div className="text-[11px] font-mono-tech">{permLabel(p.state)}</div>
                        </div>
                      );
                    })}
                  </div>
                  {selectedDirectoryUser.locationLabel && (
                    <div className="text-xs text-slate-300 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Last Location: {selectedDirectoryUser.locationLabel}</span>
                    </div>
                  )}
                  {selectedDirectoryUser.ownerNote && (
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-amber-200">
                      <span className="text-slate-400 font-mono-tech mr-1.5">Owner Note:</span>
                      {selectedDirectoryUser.ownerNote}
                    </div>
                  )}
                </div>

                {/* User's Total Search History */}
                <div className="space-y-2.5 pt-2 border-t border-slate-800">
                  <div className="flex items-center justify-between text-xs font-mono-tech uppercase text-cyan-400">
                    <span>User&apos;s Search &amp; Query History</span>
                    <span className="text-slate-400">{selectedUserHistory.length} records</span>
                  </div>
                  <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                    {selectedUserHistory.length === 0 ? (
                      <div className="text-xs text-slate-500 py-4 text-center">
                        No searches recorded for this user yet.
                      </div>
                    ) : (
                      selectedUserHistory.map((h) => (
                        <div
                          key={h.entryId}
                          className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="text-slate-100 break-words">{h.query}</p>
                            <div className="text-[10px] font-mono-tech text-slate-500 flex items-center gap-2">
                              <span className="uppercase text-cyan-400">{h.source}</span>
                              <span>·</span>
                              <span>{formatTimestamp(h.createdAt)}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteHistoryEntry(h.entryId)}
                            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                            title="Delete history entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: LIVE PUBLIC + USER SEARCH HISTORY & DAILY VISITS BREAKDOWN */}
      {activeSubTab === 'history' && (
        <div className="space-y-4">
          {/* Daily Visits & Searches Summary Strip */}
          <div className="rounded-xl bg-slate-950/90 border border-emerald-500/25 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-mono-tech uppercase text-emerald-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Live Daily Visits &amp; Searches (Guests + Google Users)</span>
              </div>
              <div className="text-[11px] font-mono-tech text-slate-400">
                Unique Visitors Today: <strong className="text-emerald-300">{analytics.todayUniqueVisitors}</strong> · Total All-Time Visits:{' '}
                <strong className="text-cyan-300">{analytics.totalVisits}</strong>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {analytics.dailyBreakdown.map((day) => {
                const isToday = day.dateKey === todayKey;
                return (
                  <div
                    key={day.dateKey}
                    className={`p-2.5 rounded-lg border text-xs font-mono-tech space-y-1 ${
                      isToday
                        ? 'bg-emerald-950/40 border-emerald-500/45'
                        : 'bg-slate-900/70 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px]">
                      <span className={isToday ? 'text-emerald-300 font-bold' : 'text-slate-400'}>
                        {isToday ? 'TODAY' : day.dateKey.slice(5)}
                      </span>
                      <span className="text-slate-500">{day.dateKey.slice(0, 4)}</span>
                    </div>
                    <div className="text-sm font-bold text-white tabular-nums">
                      {day.visits} <span className="text-[10px] font-normal text-slate-400">visits</span>
                    </div>
                    <div className="text-[10px] text-cyan-300/90 tabular-nums">
                      {day.searches} searches · {day.guestVisits} guest
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/90 border border-cyan-500/25 overflow-hidden">
            <div className="p-4 border-b border-slate-800 bg-slate-900/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={historySearchTerm}
                    onChange={(e) => setHistorySearchTerm(e.target.value)}
                    placeholder="Filter by search query, Guest ID, user name, or Gmail..."
                    className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>

                {/* Visitor Type Filter: All / Guests / Google Users */}
                <div className="flex items-center gap-1.5 text-xs">
                  {(
                    [
                      { id: 'all', label: `All (${analytics.totalSearches})` },
                      { id: 'guest', label: `Guests (${analytics.guestSearchesTotal})` },
                      { id: 'signed_in', label: `Google (${analytics.signedInSearchesTotal})` },
                    ] as const
                  ).map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        audioFx.playClick();
                        setHistoryVisitorFilter(v.id);
                      }}
                      className={`px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                        historyVisitorFilter === v.id
                          ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50 font-medium'
                          : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Source Filter */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'All Sources' },
                      { id: 'aichat', label: 'AI Chat' },
                      { id: 'search', label: 'Web Search' },
                      { id: 'voice', label: 'Voice HUD' },
                      { id: 'youtube', label: 'YouTube' },
                      { id: 'browser', label: 'Browser' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        audioFx.playClick();
                        setHistorySourceFilter(f.id);
                      }}
                      className={`px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                        historySourceFilter === f.id
                          ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50 font-medium'
                          : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-tech text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>LIVE STREAM ACTIVE</span>
                </span>
              </div>
            </div>

            <div className="divide-y divide-slate-800/80 max-h-[540px] overflow-y-auto">
              {filteredSearchHistory.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <History className="w-8 h-8 text-slate-600 mx-auto" />
                  <div className="text-sm font-semibold text-slate-300">No search history recorded yet</div>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Every search or prompt submitted by normal Guest visitors or Google users across AI Chat, Media Analyzer, Live Search, Voice HUD, YouTube, and Browser appears here live.
                  </p>
                </div>
              ) : (
                filteredSearchHistory.map((item) => {
                  const isEditing = editingHistoryId === item.entryId;
                  const isGuest = item.authChannel === 'guest';
                  return (
                    <div key={item.entryId} className="p-4 hover:bg-slate-900/50 transition-colors">
                      {isEditing ? (
                        <form onSubmit={handleSaveHistoryEdit} className="space-y-2.5 text-xs">
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              maxLength={500}
                              value={editHistoryQuery}
                              onChange={(e) => setEditHistoryQuery(e.target.value)}
                              className="flex-1 min-w-[200px] px-3 py-2 rounded-lg bg-slate-950 border border-cyan-400 text-white focus:outline-none"
                            />
                            <select
                              value={editHistorySource}
                              onChange={(e) => setEditHistorySource(e.target.value as SearchSourceType)}
                              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
                            >
                              <option value="aichat">AI Chat</option>
                              <option value="search">Web Search</option>
                              <option value="voice">Voice HUD</option>
                              <option value="youtube">YouTube</option>
                              <option value="browser">Browser</option>
                            </select>
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingHistoryId(null)}
                              className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={savingHistoryEdit}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold cursor-pointer"
                            >
                              {savingHistoryEdit ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Save className="w-3.5 h-3.5" />
                              )}
                              <span>Save</span>
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0 space-y-1.5">
                            <p className="text-sm text-white break-words leading-relaxed">
                              {item.query}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tech text-slate-400">
                              <span className="inline-flex items-center gap-1 text-slate-200 font-semibold">
                                {isGuest && <UserRound className="w-3 h-3 text-emerald-400" />}
                                {item.displayName}
                              </span>
                              <span className={isGuest ? 'text-emerald-300/90' : 'text-cyan-300'}>
                                {isGuest ? 'Guest Visitor' : formatPublicContactLabel(item.contact)}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded border uppercase text-[10px] ${
                                  isGuest
                                    ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40'
                                    : item.authChannel === 'username'
                                    ? 'bg-purple-950/70 text-purple-300 border-purple-500/40'
                                    : item.authChannel === 'phone'
                                    ? 'bg-amber-950/70 text-amber-300 border-amber-500/40'
                                    : 'bg-blue-950/70 text-blue-300 border-blue-500/40'
                                }`}
                              >
                                {isGuest ? 'GUEST' : item.authChannel}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 uppercase text-[10px]">
                                {item.source}
                              </span>
                              <span className="inline-flex items-center gap-1 text-slate-500">
                                <Clock className="w-3 h-3" />
                                {formatTimestamp(item.createdAt)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => beginEditHistory(item)}
                              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-700 cursor-pointer"
                              title="Edit search entry"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === item.entryId}
                              onClick={() => handleDeleteHistoryEntry(item.entryId)}
                              className="p-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-500/35 cursor-pointer disabled:opacity-50"
                              title="Delete search entry"
                            >
                              {deletingId === item.entryId ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: LIVE GPS LOCATIONS & TRAIL */}
      {activeSubTab === 'locations' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-xl bg-slate-950/90 border border-cyan-500/25 flex flex-col overflow-hidden">
            <div className="p-3.5 border-b border-slate-800 bg-slate-900/70 flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={locSearchTerm}
                  onChange={(e) => setLocSearchTerm(e.target.value)}
                  placeholder="Search user, contact, or city..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div className="flex items-center gap-1 text-[11px] font-mono-tech">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'live_tracking', label: 'Live' },
                    { id: 'active', label: 'Active' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setLocStatusFilter(f.id)}
                    className={`px-2.5 py-1 rounded-md border cursor-pointer ${
                      locStatusFilter === f.id
                        ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                        : 'bg-slate-950 text-slate-400 border-slate-800'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-800/80 max-h-[440px] overflow-y-auto">
              {filteredCheckins.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <MapPin className="w-8 h-8 text-slate-600 mx-auto" />
                  <div className="text-sm font-semibold text-slate-300">
                    No synced GPS check-ins yet
                  </div>
                </div>
              ) : (
                filteredCheckins.map((rec) => {
                  const isSelected = selectedLocationRecord?.userId === rec.userId;
                  return (
                    <button
                      key={rec.userId}
                      type="button"
                      onClick={() => setSelectedLocUserId(rec.userId)}
                      className={`w-full text-left p-4 transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                        isSelected
                          ? 'bg-cyan-500/10 border-l-2 border-l-cyan-400'
                          : 'hover:bg-slate-900/70'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-semibold text-white truncate">
                          {rec.displayName}
                        </div>
                        <div className="text-xs text-slate-400 truncate">
                          {formatPublicContactLabel(rec.email)}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-cyan-300 font-mono-tech">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {rec.label || `${rec.latitude.toFixed(4)}, ${rec.longitude.toFixed(4)}`}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0 text-[11px] font-mono-tech text-slate-400">
                        <div>{formatTimestamp(rec.updatedAt)}</div>
                        <div className="text-[10px] text-slate-500">±{Math.round(rec.accuracy)}m</div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl bg-slate-950/90 border border-cyan-500/25 p-4 space-y-4">
            {!selectedLocationRecord ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center text-slate-500 text-xs space-y-2">
                <LocateFixed className="w-7 h-7 text-slate-700" />
                <span>Select a synced user to inspect coordinates &amp; trail</span>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      {selectedLocationRecord.displayName}
                    </div>
                    <div className="text-xs font-mono-tech text-cyan-400 truncate">
                      {formatPublicContactLabel(selectedLocationRecord.email)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={deletingId === selectedLocationRecord.userId}
                    onClick={() => handleDeleteLocationRecord(selectedLocationRecord.userId)}
                    className="p-2 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-500/35 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2 text-xs">
                  <div className="text-white font-semibold">{selectedLocationRecord.label}</div>
                  <div className="grid grid-cols-2 gap-2 font-mono-tech text-[11px]">
                    <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                      <div className="text-slate-500 text-[10px]">LATITUDE</div>
                      <div className="text-cyan-300">{selectedLocationRecord.latitude.toFixed(6)}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                      <div className="text-slate-500 text-[10px]">LONGITUDE</div>
                      <div className="text-cyan-300">{selectedLocationRecord.longitude.toFixed(6)}</div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => handleCopyCoords(selectedLocationRecord)}
                    className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 cursor-pointer"
                  >
                    {copiedId === selectedLocationRecord.userId ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === selectedLocationRecord.userId ? 'Copied' : 'Copy GPS'}</span>
                  </button>
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${encodeURIComponent(
                      selectedLocationRecord.latitude
                    )}&mlon=${encodeURIComponent(selectedLocationRecord.longitude)}#map=15/${encodeURIComponent(
                      selectedLocationRecord.latitude
                    )}/${encodeURIComponent(selectedLocationRecord.longitude)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/50 font-medium"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Open Map</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <div className="flex items-center justify-between text-[11px] font-mono-tech uppercase text-cyan-400">
                    <span>GPS Trail History</span>
                    {loadingTrail && <RefreshCw className="w-3 h-3 animate-spin" />}
                  </div>
                  <div className="space-y-1.5 max-h-[160px] overflow-y-auto">
                    {locationTrail.length === 0 ? (
                      <div className="text-[11px] text-slate-500 py-2">No previous GPS points yet.</div>
                    ) : (
                      locationTrail.map((h) => (
                        <div
                          key={h.id}
                          className="p-2 rounded-lg bg-slate-900/70 border border-slate-800/80 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="truncate text-slate-200">{h.label}</div>
                          <div className="text-[10px] font-mono-tech text-slate-400 shrink-0">
                            {formatTimestamp(h.createdAt)}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: OWNER GLOBAL CONTROLS */}
      {activeSubTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="p-5 rounded-xl bg-slate-950/90 border border-cyan-500/25 space-y-4"
        >
          <div className="flex items-center gap-2 font-hud text-sm uppercase tracking-wider text-cyan-300 font-bold border-b border-slate-800 pb-3">
            <Settings className="w-4 h-4 text-cyan-400" />
            <span>Global Owner Controls &amp; Broadcast Banner</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.allowLocationSync}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, allowLocationSync: e.target.checked }))
                }
                className="mt-0.5 accent-cyan-400"
              />
              <div>
                <div className="font-semibold text-white">Allow User Location Sync</div>
                <div className="text-slate-400 mt-0.5">
                  Sync user GPS coordinates and permission updates into your Owner Console.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.requireLocationConsentBanner}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    requireLocationConsentBanner: e.target.checked,
                  }))
                }
                className="mt-0.5 accent-cyan-400"
              />
              <div>
                <div className="font-semibold text-white">Show Permission Consent Notice</div>
                <div className="text-slate-400 mt-0.5">
                  Encourage users to grant location &amp; essential permissions via the side Permissions button.
                </div>
              </div>
            </label>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-mono-tech text-slate-300">
              <Megaphone className="w-3.5 h-3.5 text-cyan-400" />
              <span>Owner Broadcast Banner (visible across Vayonex)</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={240}
                value={settings.ownerBannerMessage}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, ownerBannerMessage: e.target.value }))
                }
                placeholder="e.g., Welcome to Vayonex! Try the new Image & Video Analyzer."
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-hud text-xs uppercase font-bold tracking-wider cursor-pointer whitespace-nowrap"
              >
                {savingSettings ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Save Controls</span>
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
