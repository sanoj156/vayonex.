import { InboundNotification } from '../types';
import { audioFx } from './audioFx';
import { voiceService } from './voiceService';

type NotificationSubscriber = (notifications: InboundNotification[], latest?: InboundNotification) => void;

class NotificationService {
  private notifications: InboundNotification[] = [
    {
      id: 'notif_1',
      sourceApp: 'gmail',
      appName: 'Gmail',
      sender: 'Pepper Potts',
      title: 'Stark Industries Board Meeting Rescheduled',
      preview: 'Tony, I moved the quarterly sustainability presentation to 3 PM tomorrow. Don’t be late please.',
      timestamp: new Date(Date.now() - 1000 * 60 * 12),
      isRead: false,
      priority: 'urgent',
    },
    {
      id: 'notif_2',
      sourceApp: 'messages',
      appName: 'Google Messages',
      sender: 'Peter Parker',
      title: 'Web shooter formula update',
      preview: 'Mr. Stark! The tensile strength is 30% higher now. Can I stop by the workshop today?',
      timestamp: new Date(Date.now() - 1000 * 60 * 45),
      isRead: false,
      priority: 'normal',
    },
    {
      id: 'notif_3',
      sourceApp: 'calendar',
      appName: 'Google Calendar',
      sender: 'Google Calendar',
      title: 'Upcoming: Mark 85 Arc Calibration',
      preview: 'Sub-Level 3 Lab Workshop in 45 minutes.',
      timestamp: new Date(Date.now() - 1000 * 60 * 90),
      isRead: true,
      priority: 'normal',
    },
  ];

  private subscribers: NotificationSubscriber[] = [];
  private isVoiceAlertsEnabled: boolean = false;
  private isConnectedToAllApps: boolean = true;

  constructor() {
    // Check local storage if available
    try {
      const stored = localStorage.getItem('jarvis_chromeos_notifications');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.notifications = parsed.map((n: any) => ({
            ...n,
            timestamp: new Date(n.timestamp),
          }));
        }
      }
    } catch (_) {}
  }

  private save() {
    try {
      localStorage.setItem('jarvis_chromeos_notifications', JSON.stringify(this.notifications.slice(0, 30)));
    } catch (_) {}
  }

  private notifySubscribers(latest?: InboundNotification) {
    this.save();
    this.subscribers.forEach((sub) => sub([...this.notifications], latest));
  }

  public subscribe(fn: NotificationSubscriber): () => void {
    this.subscribers.push(fn);
    fn([...this.notifications]);
    return () => {
      this.subscribers = this.subscribers.filter((s) => s !== fn);
    };
  }

  public getNotifications(): InboundNotification[] {
    return [...this.notifications];
  }

  public getUnreadCount(): number {
    return this.notifications.filter((n) => !n.isRead).length;
  }

  public setVoiceAlertsEnabled(enabled: boolean) {
    this.isVoiceAlertsEnabled = enabled;
  }

  public getVoiceAlertsEnabled(): boolean {
    return this.isVoiceAlertsEnabled;
  }

  public setAllAppsConnected(connected: boolean) {
    this.isConnectedToAllApps = connected;
  }

  public getAllAppsConnected(): boolean {
    return this.isConnectedToAllApps;
  }

  // Core Dispatcher: plays chime and speaks aloud via J.A.R.V.I.S.
  public dispatchNotification(params: {
    sourceApp: 'gmail' | 'messages' | 'chat' | 'calendar' | 'system';
    appName?: string;
    sender: string;
    title: string;
    preview: string;
    priority?: 'normal' | 'urgent';
  }): InboundNotification {
    const appNameMap = {
      gmail: 'Gmail',
      messages: 'Google Messages',
      chat: 'Google Chat',
      calendar: 'Google Calendar',
      system: 'Chrome OS System',
    };

    const newNotif: InboundNotification = {
      id: 'notif_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      sourceApp: params.sourceApp,
      appName: params.appName || appNameMap[params.sourceApp],
      sender: params.sender,
      title: params.title,
      preview: params.preview,
      timestamp: new Date(),
      isRead: false,
      priority: params.priority || 'normal',
    };

    this.notifications.unshift(newNotif);

    // 1. Play alert chime
    audioFx.playAlert();

    // 2. Announce vocally via Jarvis if voice alerts are enabled
    if (this.isVoiceAlertsEnabled) {
      let voiceAnnouncement = '';
      if (params.sourceApp === 'gmail') {
        voiceAnnouncement = `Sir, aapko ${params.sender} se ek naya Gmail email mila hai. Subject hai: "${params.title}".`;
      } else if (params.sourceApp === 'messages' || params.sourceApp === 'chat') {
        voiceAnnouncement = `Boss, ${params.sender} ka ek naya text message aaya hai: "${params.preview}".`;
      } else if (params.sourceApp === 'calendar') {
        voiceAnnouncement = `Sir, Google Calendar ka alert hai: "${params.title}".`;
      } else {
        voiceAnnouncement = `Sir, Chrome OS alert: ${params.title}.`;
      }

      // Speak after 400ms chime delay
      setTimeout(() => {
        voiceService.speak(voiceAnnouncement).catch(console.warn);
      }, 400);
    }

    this.notifySubscribers(newNotif);
    return newNotif;
  }

  public markAsRead(id: string) {
    this.notifications = this.notifications.map((n) =>
      n.id === id ? { ...n, isRead: true } : n
    );
    this.notifySubscribers();
  }

  public markAllAsRead() {
    this.notifications = this.notifications.map((n) => ({ ...n, isRead: true }));
    this.notifySubscribers();
  }

  public clearNotification(id: string) {
    this.notifications = this.notifications.filter((n) => n.id !== id);
    this.notifySubscribers();
  }

  public clearAll() {
    this.notifications = [];
    this.notifySubscribers();
  }

  // Pre-configured simulators for instant interactive testing
  public simulateGmail() {
    const senders = ['Pepper Potts', 'Nick Fury', 'Bruce Banner', 'Google Security Team'];
    const subjects = [
      'Stark Industries Defense Contract Review',
      'Avengers Compound Telemetry Report',
      'Gamma radiation stabilizer test logs',
      'New device sign-in from Chrome OS Flex',
    ];
    const previews = [
      'Tony, please verify the authorization credentials before noon.',
      'We picked up energy fluctuations near Sector 4. Check radar feeds.',
      'The new nanite housing is performing above threshold. Great work.',
      'Your account was successfully verified on the holographic terminal.',
    ];
    const idx = Math.floor(Math.random() * senders.length);

    return this.dispatchNotification({
      sourceApp: 'gmail',
      sender: senders[idx],
      title: subjects[idx],
      preview: previews[idx],
      priority: idx === 1 ? 'urgent' : 'normal',
    });
  }

  public simulateText() {
    const contacts = ['Peter Parker', 'James Rhodes (War Machine)', 'Happy Hogan', 'Ned Leeds'];
    const texts = [
      'Mr. Stark, can you check my suit diagnostics when you get a minute?',
      'Tony, flight tests for Mark 85 thrusters are complete. All green.',
      'Boss, I have your favorite cheeseburgers ready at the workshop.',
      'Hey Mr. Stark! Peter said your holographic AI is insane, is this Jarvis?',
    ];
    const idx = Math.floor(Math.random() * contacts.length);

    return this.dispatchNotification({
      sourceApp: 'messages',
      sender: contacts[idx],
      title: 'Incoming Text Message',
      preview: texts[idx],
      priority: 'normal',
    });
  }

  public simulateGoogleChat() {
    return this.dispatchNotification({
      sourceApp: 'chat',
      sender: 'Stark R&D Team',
      title: 'Sub-Level Lab Group',
      preview: 'Arc Reactor magnetic pulse test passed with 99.8% efficiency!',
      priority: 'normal',
    });
  }
}

export const notificationService = new NotificationService();
