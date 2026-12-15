import React, { useState, useEffect } from 'react';
import {
  Calendar as CalendarIcon,
  Clock,
  MapPin,
  Plus,
  Trash2,
  RefreshCw,
  ExternalLink,
  CheckCircle,
} from 'lucide-react';
import { CalendarEvent } from '../types';
import { fetchCalendarEvents, createCalendarEvent, deleteCalendarEvent } from '../services/calendarApi';
import { googleSignIn, getAccessToken } from '../services/firebaseAuth';
import { ConfirmationModal } from './ConfirmationModal';
import { audioFx } from '../services/audioFx';

interface CalendarHubProps {
  isAuthenticated: boolean;
  onAuthChange: (authed: boolean) => void;
  onVoiceCommandHint?: (hint: string) => void;
}

export const CalendarHub: React.FC<CalendarHubProps> = ({
  isAuthenticated,
  onAuthChange,
  onVoiceCommandHint,
}) => {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // New Event Modal State
  const [isNewEventOpen, setIsNewEventOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [newStartTime, setNewStartTime] = useState('14:00');
  const [newEndTime, setNewEndTime] = useState('15:00');
  const [newLocation, setNewLocation] = useState('Vayonex Command Lab');

  // Confirmation Modal State for adding/deleting events
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    details: { label: string; value: string }[];
    isDestructive: boolean;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    details: [],
    isDestructive: false,
    onConfirm: () => {},
  });

  const loadEvents = async () => {
    const token = await getAccessToken();
    if (!token) return;

    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchCalendarEvents();
      setEvents(data);
    } catch (err: any) {
      console.error('Error fetching calendar events:', err);
      setError(err.message || 'Failed to sync with Cloud Calendar.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      loadEvents();
    }
  }, [isAuthenticated]);

  const handleGoogleLogin = async () => {
    try {
      setIsLoading(true);
      const res = await googleSignIn();
      if (res?.accessToken) {
        onAuthChange(true);
        audioFx.playAcknowledge();
      }
    } catch (err: any) {
      console.error('Login error:', err);
      setError(err.message || 'Sign in failed');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequestCreateEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const startDateTime = `${newDate}T${newStartTime}:00`;
    const endDateTime = `${newDate}T${newEndTime}:00`;

    // Open Stark Confirmation Modal (Required by Workspace Integration rules)
    setConfirmModal({
      isOpen: true,
      title: 'Schedule Calendar Event',
      message: 'Authorize Vayonex to create this event in your primary Calendar?',
      details: [
        { label: 'Event Title', value: newTitle },
        { label: 'Start Time', value: `${newDate} at ${newStartTime}` },
        { label: 'End Time', value: `${newDate} at ${newEndTime}` },
        { label: 'Location', value: newLocation || 'Not specified' },
      ],
      isDestructive: false,
      onConfirm: async () => {
        try {
          setIsLoading(true);
          setConfirmModal((m) => ({ ...m, isOpen: false }));
          await createCalendarEvent({
            summary: newTitle,
            startDateTime,
            endDateTime,
            location: newLocation,
          });
          setIsNewEventOpen(false);
          setNewTitle('');
          await loadEvents();
        } catch (err: any) {
          setError(err.message || 'Failed to create event');
        } finally {
          setIsLoading(false);
        }
      },
    });
  };

  const handleRequestDeleteEvent = (event: CalendarEvent) => {
    // Open Stark Confirmation Modal (Required by Workspace Integration rules)
    setConfirmModal({
      isOpen: true,
      title: 'Delete Calendar Event',
      message: `Are you sure you want to permanently delete "${event.summary}" from your Calendar?`,
      details: [
        { label: 'Event', value: event.summary },
        { label: 'Event ID', value: event.id },
      ],
      isDestructive: true,
      onConfirm: async () => {
        try {
          setIsLoading(true);
          setConfirmModal((m) => ({ ...m, isOpen: false }));
          await deleteCalendarEvent(event.id);
          await loadEvents();
        } catch (err: any) {
          setError(err.message || 'Failed to delete event');
        } finally {
          setIsLoading(false);
        }
      },
    });
  };

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="p-4 rounded-lg bg-slate-900/90 border border-cyan-500/30 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
            <CalendarIcon className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs font-mono-tech text-cyan-400 uppercase tracking-widest">
              CLOUD WORKSPACE // PRIMARY CALENDAR
            </div>
            <div className="font-hud text-lg text-slate-100 uppercase tracking-wider font-semibold">
              Mission Schedule & Agenda
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isAuthenticated ? (
            <>
              <button
                onClick={() => {
                  audioFx.playClick();
                  loadEvents();
                }}
                disabled={isLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono-tech uppercase bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 rounded transition-all"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>Sync</span>
              </button>
              <button
                onClick={() => {
                  audioFx.playClick();
                  setIsNewEventOpen(true);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-hud uppercase bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold border border-cyan-300 rounded transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Schedule Event</span>
              </button>
              <a
                href="https://calendar.google.com"
                target="_blank"
                rel="noreferrer"
                className="p-2 rounded bg-slate-800 text-slate-400 hover:text-cyan-300 border border-slate-700"
                title="Open Calendar in new tab"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            </>
          ) : (
            <button
              onClick={handleGoogleLogin}
              className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-hud text-xs uppercase font-bold transition-all shadow-lg shadow-cyan-500/20"
            >
              Connect Calendar Account
            </button>
          )}
        </div>
      </div>

      {/* Error notification */}
      {error && (
        <div className="p-3 rounded bg-red-950/40 border border-red-500/50 text-red-300 text-xs font-mono-tech flex items-center justify-between">
          <span>SYSTEM ERROR: {error}</span>
          <button onClick={() => setError(null)} className="underline hover:text-white">Dismiss</button>
        </div>
      )}

      {/* Content Body */}
      {!isAuthenticated ? (
        <div className="p-12 text-center rounded-lg bg-slate-900/60 border border-cyan-500/20 space-y-4">
          <CalendarIcon className="w-12 h-12 text-cyan-400 mx-auto opacity-70" />
          <h3 className="font-hud text-lg text-slate-100 uppercase">Calendar Account Authentication Required</h3>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Authorize Vayonex with your workspace account to synchronize your real calendar events, check your daily itinerary, and schedule meetings via voice.
          </p>
          <button
            onClick={handleGoogleLogin}
            className="mt-4 px-5 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-hud text-xs uppercase font-bold transition-all shadow-lg shadow-cyan-500/20"
          >
            Connect Account
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {events.length === 0 && !isLoading ? (
            <div className="p-8 text-center rounded-lg bg-slate-900/60 border border-cyan-500/20 text-slate-400">
              <CheckCircle className="w-8 h-8 text-cyan-400 mx-auto mb-2 opacity-60" />
              <p className="text-sm">No upcoming events scheduled on your primary calendar. You are free, Sir.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {events.map((evt) => {
                const startStr = evt.start.dateTime || evt.start.date || '';
                const startDate = startStr ? new Date(startStr) : null;
                const formattedTime = startDate
                  ? startDate.toLocaleDateString(undefined, {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'Time unspecified';

                return (
                  <div
                    key={evt.id}
                    className="p-4 rounded-lg bg-slate-900/80 border border-cyan-500/20 hover:border-cyan-500/50 transition-all flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between">
                        <h4 className="text-base font-semibold text-slate-100">{evt.summary}</h4>
                        <button
                          onClick={() => handleRequestDeleteEvent(evt)}
                          className="p-1 text-slate-500 hover:text-red-400 transition-colors"
                          title="Delete event"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="mt-2 space-y-1 text-xs font-mono-tech text-cyan-400">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-cyan-500" />
                          <span>{formattedTime}</span>
                        </div>
                        {evt.location && (
                          <div className="flex items-center gap-1.5 text-slate-400">
                            <MapPin className="w-3.5 h-3.5 text-slate-500" />
                            <span>{evt.location}</span>
                          </div>
                        )}
                      </div>

                      {evt.description && (
                        <p className="mt-2 text-xs text-slate-300 line-clamp-2">
                          {evt.description}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Schedule Event Dialog */}
      {isNewEventOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-md bg-slate-950 border border-cyan-500/50 rounded-lg p-6 shadow-2xl text-slate-100">
            <h3 className="font-hud text-lg text-cyan-300 uppercase mb-4">
              Schedule New Mission / Event
            </h3>
            <form onSubmit={handleRequestCreateEvent} className="space-y-4">
              <div>
                <label className="text-xs font-mono-tech text-cyan-400 uppercase block mb-1">
                  Event Title
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Tony Stark Lab Review"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border border-cyan-500/30 rounded text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="text-xs font-mono-tech text-cyan-400 uppercase block mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border border-cyan-500/30 rounded text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-mono-tech text-cyan-400 uppercase block mb-1">
                    Start Time
                  </label>
                  <input
                    type="time"
                    required
                    value={newStartTime}
                    onChange={(e) => setNewStartTime(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border border-cyan-500/30 rounded text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="text-xs font-mono-tech text-cyan-400 uppercase block mb-1">
                    End Time
                  </label>
                  <input
                    type="time"
                    required
                    value={newEndTime}
                    onChange={(e) => setNewEndTime(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border border-cyan-500/30 rounded text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-mono-tech text-cyan-400 uppercase block mb-1">
                  Location / Zone
                </label>
                <input
                  type="text"
                  placeholder="e.g. Vayonex Command Lab"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border border-cyan-500/30 rounded text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewEventOpen(false)}
                  className="px-4 py-2 text-xs font-mono-tech uppercase bg-slate-800 text-slate-300 rounded hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-hud uppercase bg-cyan-500 text-slate-950 font-bold rounded hover:bg-cyan-400"
                >
                  Next (Review & Confirm)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal required for destructive/mutating actions */}
      <ConfirmationModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        details={confirmModal.details}
        isDestructive={confirmModal.isDestructive}
        confirmLabel={confirmModal.isDestructive ? 'Delete Event' : 'Authorize & Save'}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal((m) => ({ ...m, isOpen: false }))}
      />

      {/* Voice Prompt Suggestions */}
      {onVoiceCommandHint && (
        <div className="p-3 bg-slate-950/60 rounded border border-cyan-500/15 flex items-center justify-between text-xs font-mono-tech text-slate-400">
          <span className="text-cyan-400 uppercase">Vayonex Calendar Commands:</span>
          <div className="flex flex-wrap gap-2">
            {[
              "Vayonex, what's on my calendar today?",
              'Vayonex, check my schedule for tomorrow',
              'Vayonex, schedule a meeting at 4 PM',
            ].map((cmd, i) => (
              <button
                key={i}
                onClick={() => onVoiceCommandHint(cmd)}
                className="px-2 py-0.5 rounded bg-cyan-950/50 hover:bg-cyan-900/50 text-cyan-300 border border-cyan-500/30 transition-colors"
              >
                "{cmd}"
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
