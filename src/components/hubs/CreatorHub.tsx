import React, { useState, useEffect } from 'react';
import {
  Brain,
  Plus,
  Pin,
  Trash2,
  Edit3,
  Check,
  X,
  Search,
  Sparkles,
  Laptop,
  User as UserIcon,
  Cloud,
  ShieldAlert,
  RefreshCw,
  Send,
  Video,
  FileText,
  Megaphone,
  Lightbulb,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  PersonalMemoryRecord,
  MemoryCategory,
  UserPrivateProfileRecord,
  SavedDeviceRecord,
  isUserCloudSyncEligible,
  ensureUserPrivateProfile,
  createPersonalMemory,
  updatePersonalMemory,
  deletePersonalMemory,
  fetchUserSavedDevices,
  removeUserSavedDevice,
} from '../../services/firestoreDb';
import {
  getOrCreateDeviceId,
  resendVerificationEmail,
  reloadCurrentUser,
} from '../../services/firebaseAuth';
import { audioFx } from '../../services/audioFx';
import { MediaAnalyzerHub } from './MediaAnalyzerHub';

interface CreatorHubProps {
  currentUser: User | null;
  memories: PersonalMemoryRecord[];
  onLocalMemoriesChange?: (items: PersonalMemoryRecord[]) => void;
  onUserReloaded?: (user: User | null) => void;
  onOpenAuthModal: () => void;
  onLaunchPromptInChat: (prompt: string) => void;
}

const LOCAL_MEMORY_KEY = 'vayonex_local_personal_memories_v1';

const CATEGORY_OPTIONS: { id: MemoryCategory; label: string }[] = [
  { id: 'profile', label: 'About Me' },
  { id: 'creator', label: 'Creator Brand' },
  { id: 'preference', label: 'Preference' },
  { id: 'goal', label: 'Goal' },
  { id: 'note', label: 'Personal Note' },
];

const CREATOR_TEMPLATES = [
  {
    icon: Video,
    title: 'Short-Form & YouTube Script',
    description: 'Generate a high-retention hook, beat-by-beat script, and call-to-action.',
    prompt:
      'Write a high-retention 60-second video script with a strong 3-second hook, clear value points, and a natural outro tailored to my creator profile and personal memories.',
  },
  {
    icon: Lightbulb,
    title: 'Viral Hooks & Title Lab',
    description: 'Create 10 curiosity-driven titles and thumbnail concepts.',
    prompt:
      'Give me 10 original, high-CTR video titles and matching thumbnail text ideas aligned with my goals and audience.',
  },
  {
    icon: FileText,
    title: 'Structured Study & Content Outline',
    description: 'Turn any complex topic into crisp bullet points and examples.',
    prompt:
      'Help me build a structured, easy-to-remember master outline and checklist for my next project or study topic.',
  },
  {
    icon: Megaphone,
    title: 'Creator Bio & Social Post',
    description: 'Draft a polished profile bio and announcement post in your voice.',
    prompt:
      'Draft a crisp creator bio and an engaging social post in my preferred tone and language based on my saved personal memory.',
  },
];

export const CreatorHub: React.FC<CreatorHubProps> = ({
  currentUser,
  memories,
  onLocalMemoriesChange,
  onUserReloaded,
  onOpenAuthModal,
  onLaunchPromptInChat,
}) => {
  const cloudEligible = isUserCloudSyncEligible(currentUser);
  const currentDeviceId = getOrCreateDeviceId();

  // Memory composer state
  const [memTitle, setMemTitle] = useState('');
  const [memContent, setMemContent] = useState('');
  const [memCategory, setMemCategory] = useState<MemoryCategory>('profile');
  const [memPinned, setMemPinned] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MemoryCategory>('all');
  const [savingMemory, setSavingMemory] = useState(false);

  // Inline memory editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editCategory, setEditCategory] = useState<MemoryCategory>('note');

  // Creator Profile state
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const [fullName, setFullName] = useState(currentUser?.displayName || '');
  const [creatorTagline, setCreatorTagline] = useState('Vayonex Explorer & Creator');
  const [bio, setBio] = useState('');
  const [preferredLanguage, setPreferredLanguage] =
    useState<UserPrivateProfileRecord['preferredLanguage']>('auto');

  // Saved Devices state
  const [savedDevices, setSavedDevices] = useState<SavedDeviceRecord[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);

  // Verification banner & inline error state
  const [verifMsg, setVerifMsg] = useState<string | null>(null);
  const [verifBusy, setVerifBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Load Creator Profile & Saved Devices from Firestore when eligible
  useEffect(() => {
    if (!currentUser || !cloudEligible) {
      setSavedDevices([]);
      return;
    }

    let active = true;
    setProfileLoading(true);
    ensureUserPrivateProfile(currentUser)
      .then((profile) => {
        if (!active || !profile) return;
        setFullName(profile.fullName || currentUser.displayName || '');
        setCreatorTagline(profile.creatorTagline || 'Vayonex Explorer & Creator');
        setBio(profile.bio || '');
        setPreferredLanguage(profile.preferredLanguage || 'auto');
      })
      .catch(() => {})
      .finally(() => {
        if (active) setProfileLoading(false);
      });

    setDevicesLoading(true);
    fetchUserSavedDevices(currentUser.uid)
      .then((devs) => {
        if (active) setSavedDevices(devs);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setDevicesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentUser?.uid, cloudEligible]);

  const persistLocalMemories = (next: PersonalMemoryRecord[]) => {
    try {
      localStorage.setItem(LOCAL_MEMORY_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (onLocalMemoriesChange) onLocalMemoriesChange(next);
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = memTitle.trim();
    const cleanContent = memContent.trim();
    if (!cleanTitle || !cleanContent) return;

    audioFx.playClick();
    setActionError(null);
    setSavingMemory(true);
    try {
      if (currentUser && cloudEligible) {
        try {
          await createPersonalMemory(currentUser, {
            title: cleanTitle,
            content: cleanContent,
            category: memCategory,
            pinned: memPinned,
          });
        } catch {
          // Graceful local fallback if network or Firestore is temporarily unavailable
          const localItem: PersonalMemoryRecord = {
            id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            userId: currentUser.uid,
            title: cleanTitle.slice(0, 100),
            content: cleanContent.slice(0, 600),
            category: memCategory,
            pinned: memPinned,
          };
          persistLocalMemories(
            [localItem, ...memories].sort((a, b) => Number(b.pinned) - Number(a.pinned))
          );
          setActionError('Saved locally — cloud sync will retry once connected.');
        }
      } else {
        const localItem: PersonalMemoryRecord = {
          id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          userId: currentUser?.uid || 'local',
          title: cleanTitle.slice(0, 100),
          content: cleanContent.slice(0, 600),
          category: memCategory,
          pinned: memPinned,
        };
        const updated = [localItem, ...memories].sort(
          (a, b) => Number(b.pinned) - Number(a.pinned)
        );
        persistLocalMemories(updated);
      }
      audioFx.playAcknowledge();
      setMemTitle('');
      setMemContent('');
    } finally {
      setSavingMemory(false);
    }
  };

  const handleSaveMediaInsightToMemory = async (title: string, content: string) => {
    const cleanTitle = title.trim().slice(0, 100);
    const cleanContent = content.trim().slice(0, 600);
    if (!cleanTitle || !cleanContent) return;

    if (currentUser && cloudEligible) {
      try {
        await createPersonalMemory(currentUser, {
          title: cleanTitle,
          content: cleanContent,
          category: 'creator',
          pinned: false,
        });
        return;
      } catch {
        // Fallback to local memory if offline
      }
    }

    const localItem: PersonalMemoryRecord = {
      id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: currentUser?.uid || 'local',
      title: cleanTitle,
      content: cleanContent,
      category: 'creator',
      pinned: false,
    };
    persistLocalMemories(
      [localItem, ...memories].sort((a, b) => Number(b.pinned) - Number(a.pinned))
    );
  };

  const handleTogglePin = async (item: PersonalMemoryRecord) => {
    audioFx.playClick();
    setActionError(null);
    if (currentUser && cloudEligible && !item.id.startsWith('local_')) {
      await updatePersonalMemory(currentUser, item.id, { pinned: !item.pinned }).catch(() => {
        setActionError('Could not update pin state right now.');
      });
    } else {
      const updated = memories
        .map((m) => (m.id === item.id ? { ...m, pinned: !m.pinned } : m))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned));
      persistLocalMemories(updated);
    }
  };

  const handleDeleteMemory = async (item: PersonalMemoryRecord) => {
    audioFx.playClick();
    setActionError(null);
    if (currentUser && cloudEligible && !item.id.startsWith('local_')) {
      await deletePersonalMemory(currentUser.uid, item.id).catch(() => {
        setActionError('Could not delete memory right now.');
      });
    } else {
      persistLocalMemories(memories.filter((m) => m.id !== item.id));
    }
  };

  const startEditing = (item: PersonalMemoryRecord) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditContent(item.content);
    setEditCategory(item.category);
  };

  const saveEdit = async (item: PersonalMemoryRecord) => {
    const cleanTitle = editTitle.trim();
    const cleanContent = editContent.trim();
    if (!cleanTitle || !cleanContent) return;

    audioFx.playClick();
    setActionError(null);
    if (currentUser && cloudEligible && !item.id.startsWith('local_')) {
      await updatePersonalMemory(currentUser, item.id, {
        title: cleanTitle,
        content: cleanContent,
        category: editCategory,
      }).catch(() => {
        setActionError('Could not save memory changes right now.');
      });
    } else {
      const updated = memories.map((m) =>
        m.id === item.id
          ? { ...m, title: cleanTitle, content: cleanContent, category: editCategory }
          : m
      );
      persistLocalMemories(updated);
    }
    setEditingId(null);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !cloudEligible) return;
    setActionError(null);
    setProfileSaving(true);
    try {
      await ensureUserPrivateProfile(currentUser, {
        fullName,
        creatorTagline,
        bio,
        preferredLanguage,
      });
      audioFx.playAcknowledge();
      setProfileSavedToast(true);
      window.setTimeout(() => setProfileSavedToast(false), 2400);
    } catch {
      setActionError('Could not save profile to cloud right now. Please try again.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleRemoveDevice = async (deviceId: string) => {
    if (!currentUser) return;
    audioFx.playClick();
    setActionError(null);
    try {
      await removeUserSavedDevice(currentUser.uid, deviceId);
      setSavedDevices((prev) => prev.filter((d) => d.deviceId !== deviceId));
    } catch {
      setActionError('Could not remove saved device right now.');
    }
  };

  const handleResendVerification = async () => {
    setVerifBusy(true);
    setVerifMsg(null);
    try {
      await resendVerificationEmail();
      setVerifMsg('Verification email sent. Open your inbox, click the link, then tap Refresh.');
    } catch {
      setVerifMsg('Could not resend verification email right now. Please wait a minute and try again.');
    } finally {
      setVerifBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    setVerifBusy(true);
    setVerifMsg(null);
    try {
      const reloaded = await reloadCurrentUser();
      if (onUserReloaded) onUserReloaded(reloaded);
      if (reloaded?.emailVerified) {
        setVerifMsg('Email verified! Cloud personal memory sync is now active.');
      } else {
        setVerifMsg('Still waiting for email verification click. Check your inbox or spam folder.');
      }
    } finally {
      setVerifBusy(false);
    }
  };

  const filteredMemories = memories.filter((item) => {
    if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.content.toLowerCase().includes(q)
    );
  });

  const formatTimestamp = (ts?: { toDate?: () => Date } | null) => {
    try {
      if (!ts || typeof ts.toDate !== 'function') return 'Just now';
      return ts.toDate().toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return 'Saved';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-xl border border-slate-800 bg-[#0a1020]/95 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
            <Sparkles className="w-4 h-4" />
            <span>Creator Studio &amp; Personal Memory</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
            {fullName ? `${fullName}'s Creator Space` : 'Vayonex Creator Space'}
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Store facts about yourself, your content style, and long-term goals. Vayonex remembers them automatically across AI Chat, app reinstalls, and new devices.
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs">
          {currentUser && cloudEligible ? (
            <div className="flex items-center gap-2 text-emerald-300">
              <Cloud className="w-4 h-4" />
              <span>Cloud Memory Synced · {memories.length} saved</span>
            </div>
          ) : currentUser ? (
            <div className="flex items-center gap-2 text-amber-300">
              <ShieldAlert className="w-4 h-4" />
              <span>Verify email to enable cross-device sync</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs transition-colors cursor-pointer"
            >
              Sign In to Sync Cloud Memory
            </button>
          )}
        </div>
      </div>

      {/* Inline Action Error Banner */}
      {actionError && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-200">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Email Verification Notice (for Email/Password accounts not yet verified) */}
      {currentUser && !cloudEligible && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 text-xs text-amber-100">
            <div className="font-semibold text-amber-200">
              Verify your email ({currentUser.email}) to unlock cloud sync across devices
            </div>
            <p className="text-amber-200/80">
              {verifMsg ||
                'Your memories are saved locally right now. Once verified, they sync automatically to your private cloud vault.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={verifBusy}
              onClick={handleResendVerification}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-400/40 text-amber-200 text-xs font-medium cursor-pointer"
            >
              Resend Email
            </button>
            <button
              type="button"
              disabled={verifBusy}
              onClick={handleRefreshVerification}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${verifBusy ? 'animate-spin' : ''}`} />
              <span>I&apos;ve Verified</span>
            </button>
          </div>
        </div>
      )}

      {/* Embedded Creator Image & Video Analyzer */}
      <MediaAnalyzerHub
        currentUser={currentUser}
        personalMemories={memories}
        onContinueInChat={onLaunchPromptInChat}
        onSaveToMemory={handleSaveMediaInsightToMemory}
      />

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT COLUMN (7 cols): Persistent Personal Memory Bank + Creator Launchers */}
        <div className="lg:col-span-7 space-y-6">
          {/* Add New Personal Memory Card */}
          <form
            onSubmit={handleAddMemory}
            className="rounded-xl border border-slate-800 bg-[#0a1020]/95 p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Brain className="w-4 h-4 text-cyan-400" />
                <span>Add to Personal Memory</span>
              </div>
              <span className="text-xs text-slate-500">Injected automatically into AI Chat</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={memTitle}
                onChange={(e) => setMemTitle(e.target.value)}
                maxLength={100}
                placeholder="Memory title (e.g., My YouTube Niche)"
                className="sm:col-span-2 px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-cyan-500/70 text-sm text-white placeholder:text-slate-500 outline-none"
              />
              <select
                value={memCategory}
                onChange={(e) => setMemCategory(e.target.value as MemoryCategory)}
                className="px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-cyan-500/70 text-sm text-slate-200 outline-none"
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <textarea
              value={memContent}
              onChange={(e) => setMemContent(e.target.value)}
              maxLength={600}
              rows={3}
              placeholder="Write what Vayonex should always remember about you, your tone, study goals, or creator workflow..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-cyan-500/70 text-sm text-white placeholder:text-slate-500 outline-none resize-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={memPinned}
                  onChange={(e) => setMemPinned(e.target.checked)}
                  className="accent-cyan-400 rounded"
                />
                <span>Pin as priority memory</span>
              </label>

              <button
                type="submit"
                disabled={savingMemory || !memTitle.trim() || !memContent.trim()}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold transition-colors cursor-pointer"
              >
                {savingMemory ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>Save Memory</span>
              </button>
            </div>
          </form>

          {/* Saved Memories List */}
          <div className="rounded-xl border border-slate-800 bg-[#0a1020]/95 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-white">
                Saved Personal Memories ({filteredMemories.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter memories..."
                    className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder:text-slate-500 outline-none w-44"
                  />
                </div>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as any)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-300 outline-none"
                >
                  <option value="all">All Categories</option>
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredMemories.length === 0 ? (
              <div className="py-10 text-center space-y-1.5 border border-dashed border-slate-800 rounded-lg">
                <p className="text-sm text-slate-300">No personal memories saved yet.</p>
                <p className="text-xs text-slate-500">
                  Add your name, creator niche, language preference, or active project above so Vayonex personalizes every answer.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredMemories.map((item) => {
                  const isEditing = editingId === item.id;
                  const catLabel =
                    CATEGORY_OPTIONS.find((c) => c.id === item.category)?.label || item.category;

                  return (
                    <div
                      key={item.id}
                      className={`p-4 rounded-lg border transition-colors ${
                        item.pinned
                          ? 'bg-slate-900/80 border-cyan-500/35'
                          : 'bg-slate-950/70 border-slate-800/90'
                      }`}
                    >
                      {isEditing ? (
                        <div className="space-y-2.5">
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="flex-1 px-3 py-1.5 rounded bg-slate-950 border border-slate-700 text-sm text-white outline-none"
                            />
                            <select
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value as MemoryCategory)}
                              className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-slate-200 outline-none"
                            >
                              {CATEGORY_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <textarea
                            value={editContent}
                            onChange={(e) => setEditContent(e.target.value)}
                            rows={2}
                            className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-sm text-white outline-none resize-none"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 text-slate-300 text-xs cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Cancel</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => saveEdit(item)}
                              className="flex items-center gap-1 px-3 py-1 rounded bg-cyan-500 text-slate-950 font-semibold text-xs cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Save</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                                <span className="truncate">{item.title}</span>
                                <span className="text-[11px] font-normal text-slate-400">
                                  · {catLabel}
                                </span>
                                {item.pinned && (
                                  <span className="text-[11px] font-medium text-cyan-300">
                                    · Pinned
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleTogglePin(item)}
                                className={`p-1.5 rounded transition-colors cursor-pointer ${
                                  item.pinned
                                    ? 'text-cyan-300 hover:bg-cyan-500/10'
                                    : 'text-slate-500 hover:text-slate-200 hover:bg-slate-800'
                                }`}
                                title={item.pinned ? 'Unpin memory' : 'Pin memory'}
                              >
                                <Pin className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => startEditing(item)}
                                className="p-1.5 rounded text-slate-500 hover:text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
                                title="Edit memory"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteMemory(item)}
                                className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition-colors cursor-pointer"
                                title="Delete memory"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
                            {item.content}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Creator Quick Workflows (Launches right in AI Chat) */}
          <div className="rounded-xl border border-slate-800 bg-[#0a1020]/95 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Creator Studio Quick Launchers</h2>
              <span className="text-xs text-slate-500">Opens directly in AI Chat</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CREATOR_TEMPLATES.map((tpl, idx) => {
                const Icon = tpl.icon;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      audioFx.playClick();
                      onLaunchPromptInChat(tpl.prompt);
                    }}
                    className="p-4 rounded-lg bg-slate-950/75 hover:bg-slate-900 border border-slate-800 hover:border-amber-400/40 text-left space-y-1.5 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-slate-100 group-hover:text-amber-200">
                        <Icon className="w-4 h-4 text-amber-300 shrink-0" />
                        <span>{tpl.title}</span>
                      </div>
                      <Send className="w-3.5 h-3.5 text-slate-500 group-hover:text-amber-300 transition-colors" />
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">{tpl.description}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (5 cols): Creator Profile & Remembered Devices */}
        <div className="lg:col-span-5 space-y-6">
          {/* Creator Identity Profile */}
          <form
            onSubmit={handleSaveProfile}
            className="rounded-xl border border-slate-800 bg-[#0a1020]/95 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <UserIcon className="w-4 h-4 text-amber-300" />
                <span>Creator Profile</span>
              </div>
              {profileLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs text-slate-400 block">Display Name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your name"
                  disabled={!cloudEligible}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 focus:border-amber-400/70 text-sm text-white disabled:opacity-60 outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-slate-400 block">Creator Tagline / Niche</label>
                <input
                  type="text"
                  value={creatorTagline}
                  onChange={(e) => setCreatorTagline(e.target.value)}
                  placeholder="e.g., Tech Creator & Student"
                  disabled={!cloudEligible}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 focus:border-amber-400/70 text-sm text-white disabled:opacity-60 outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-slate-400 block">Bio &amp; Creative Voice</label>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  rows={3}
                  maxLength={300}
                  disabled={!cloudEligible}
                  placeholder="Describe your projects, tone, or audience..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 focus:border-amber-400/70 text-sm text-white disabled:opacity-60 outline-none resize-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-slate-400 block">Preferred Reply Language</label>
                <select
                  value={preferredLanguage}
                  onChange={(e) =>
                    setPreferredLanguage(
                      e.target.value as UserPrivateProfileRecord['preferredLanguage']
                    )
                  }
                  disabled={!cloudEligible}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 focus:border-amber-400/70 text-sm text-slate-200 disabled:opacity-60 outline-none"
                >
                  <option value="auto">Auto-Detect (Matches my prompt)</option>
                  <option value="english">English</option>
                  <option value="hinglish">Hinglish</option>
                  <option value="hindi">Hindi</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              {profileSavedToast ? (
                <span className="flex items-center gap-1.5 text-xs text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Profile saved to cloud</span>
                </span>
              ) : (
                <span className="text-xs text-slate-500">
                  {currentUser?.email || currentUser?.phoneNumber || 'Not signed in'}
                </span>
              )}

              <button
                type="submit"
                disabled={!cloudEligible || profileSaving}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-semibold transition-colors cursor-pointer"
              >
                {profileSaving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>

          {/* Remembered Devices Vault */}
          <div className="rounded-xl border border-slate-800 bg-[#0a1020]/95 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Laptop className="w-4 h-4 text-cyan-400" />
                <span>Remembered Devices</span>
              </div>
              {devicesLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Remembered devices skip the Sign-In screen — just pull the lamp cord to go straight into your Vayonex workspace.
            </p>

            {!cloudEligible ? (
              <div className="p-3.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-400">
                Sign in with a verified account to view and manage your remembered devices across platforms.
              </div>
            ) : savedDevices.length === 0 ? (
              <div className="p-3.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-400">
                This device will appear here automatically once synced.
              </div>
            ) : (
              <div className="space-y-2.5">
                {savedDevices.map((dev) => {
                  const isThisDevice = dev.deviceId === currentDeviceId;
                  return (
                    <div
                      key={dev.deviceId}
                      className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-950/80 border border-slate-800"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 flex items-center gap-2 truncate">
                          <span className="truncate">{dev.deviceLabel}</span>
                          {isThisDevice && (
                            <span className="text-[11px] font-medium text-emerald-300 shrink-0">
                              · This device
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Last active: {formatTimestamp(dev.lastSeenAt)}
                        </div>
                      </div>
                      {!isThisDevice && (
                        <button
                          type="button"
                          onClick={() => handleRemoveDevice(dev.deviceId)}
                          className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition-colors cursor-pointer shrink-0"
                          title="Remove device"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
