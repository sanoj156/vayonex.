import { useState, useEffect } from 'react';
import { auth } from './firebaseAuth';
import { locationService, LocationState } from './locationService';
import { upsertDirectoryUser, UserPermissionsMap } from './firestoreDb';

export type PermissionAccessState = 'granted' | 'prompt' | 'denied' | 'unsupported';

export interface AppPermissionsSnapshot {
  location: PermissionAccessState;
  microphone: PermissionAccessState;
  notifications: PermissionAccessState;
  camera: PermissionAccessState;
  clipboard: PermissionAccessState;
  locationLabel: string;
}

type Listener = (snapshot: AppPermissionsSnapshot) => void;

function mapLocationStatus(loc: LocationState): PermissionAccessState {
  if (loc.status === 'granted') return 'granted';
  if (loc.status === 'denied') return 'denied';
  if (loc.status === 'unsupported') return 'unsupported';
  return 'prompt';
}

function getNotificationPermissionState(): PermissionAccessState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const p = Notification.permission;
  if (p === 'granted') return 'granted';
  if (p === 'denied') return 'denied';
  return 'prompt';
}

class PermissionsService {
  private snapshot: AppPermissionsSnapshot = {
    location: mapLocationStatus(locationService.getState()),
    microphone: 'prompt',
    notifications: getNotificationPermissionState(),
    camera: 'prompt',
    clipboard: typeof navigator !== 'undefined' && 'clipboard' in navigator ? 'prompt' : 'unsupported',
    locationLabel: locationService.getState().label || '',
  };

  private listeners = new Set<Listener>();
  private initialized = false;
  private lastSyncedHash = '';

  public getSnapshot(): AppPermissionsSnapshot {
    return { ...this.snapshot };
  }

  public toFirestoreMap(): UserPermissionsMap {
    return {
      location: this.snapshot.location,
      microphone: this.snapshot.microphone,
      notifications: this.snapshot.notifications,
      camera: this.snapshot.camera,
    };
  }

  private emit() {
    const copy = this.getSnapshot();
    this.listeners.forEach((fn) => fn(copy));
  }

  private setPatch(patch: Partial<AppPermissionsSnapshot>, syncCloud = true) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.emit();
    if (syncCloud) {
      void this.syncPermissionsToDirectory();
    }
  }

  public async syncPermissionsToDirectory(force = false): Promise<void> {
    const user = auth.currentUser;
    if (!user) return;
    const perms = this.toFirestoreMap();
    const locLabel = this.snapshot.locationLabel || '';
    const hash = `${user.uid}|${perms.location}|${perms.microphone}|${perms.notifications}|${perms.camera}|${locLabel}`;
    if (!force && hash === this.lastSyncedHash) return;
    this.lastSyncedHash = hash;
    await upsertDirectoryUser(user, {
      permissions: perms,
      locationLabel: locLabel,
    });
  }

  private initWatchers() {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    // Bridge locationService changes directly into unified permission snapshot
    locationService.subscribe((locState) => {
      const nextLoc = mapLocationStatus(locState);
      const nextLabel = locState.label || '';
      if (nextLoc !== this.snapshot.location || nextLabel !== this.snapshot.locationLabel) {
        this.setPatch({ location: nextLoc, locationLabel: nextLabel }, true);
      }
    });

    void this.refreshAllPermissions(false);
  }

  private async queryBrowserPermission(
    name: string,
    fallback: PermissionAccessState
  ): Promise<PermissionAccessState> {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
      return fallback;
    }
    try {
      const status = await navigator.permissions.query({ name: name as PermissionName });
      const mapped: PermissionAccessState =
        status.state === 'granted'
          ? 'granted'
          : status.state === 'denied'
          ? 'denied'
          : 'prompt';
      status.onchange = () => {
        const next: PermissionAccessState =
          status.state === 'granted'
            ? 'granted'
            : status.state === 'denied'
            ? 'denied'
            : 'prompt';
        if (name === 'microphone') this.setPatch({ microphone: next }, true);
        if (name === 'camera') this.setPatch({ camera: next }, true);
        if (name === 'clipboard-read') this.setPatch({ clipboard: next }, false);
      };
      return mapped;
    } catch {
      return fallback;
    }
  }

  public async refreshAllPermissions(syncCloud = true): Promise<AppPermissionsSnapshot> {
    const locState = locationService.getState();
    const location = mapLocationStatus(locState);
    const notifications = getNotificationPermissionState();

    const hasMedia =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');

    const [microphone, camera, clipboard] = await Promise.all([
      hasMedia
        ? this.queryBrowserPermission('microphone', this.snapshot.microphone)
        : Promise.resolve<PermissionAccessState>('unsupported'),
      hasMedia
        ? this.queryBrowserPermission('camera', this.snapshot.camera)
        : Promise.resolve<PermissionAccessState>('unsupported'),
      typeof navigator !== 'undefined' && 'clipboard' in navigator
        ? this.queryBrowserPermission('clipboard-read', 'granted')
        : Promise.resolve<PermissionAccessState>('unsupported'),
    ]);

    this.setPatch(
      {
        location,
        locationLabel: locState.label || '',
        microphone,
        notifications,
        camera,
        clipboard,
      },
      syncCloud
    );
    return this.getSnapshot();
  }

  public async requestMicrophone(): Promise<PermissionAccessState> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this.setPatch({ microphone: 'unsupported' }, true);
      return 'unsupported';
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Release immediately so the browser recording indicator turns off right away
      stream.getTracks().forEach((t) => t.stop());
      this.setPatch({ microphone: 'granted' }, true);
      return 'granted';
    } catch (err: any) {
      const denied =
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      const next: PermissionAccessState = denied ? 'denied' : 'prompt';
      this.setPatch({ microphone: next }, true);
      return next;
    }
  }

  public async requestCamera(): Promise<PermissionAccessState> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this.setPatch({ camera: 'unsupported' }, true);
      return 'unsupported';
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      stream.getTracks().forEach((t) => t.stop());
      this.setPatch({ camera: 'granted' }, true);
      return 'granted';
    } catch (err: any) {
      const denied =
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      const next: PermissionAccessState = denied ? 'denied' : 'prompt';
      this.setPatch({ camera: next }, true);
      return next;
    }
  }

  public async requestNotifications(): Promise<PermissionAccessState> {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      this.setPatch({ notifications: 'unsupported' }, true);
      return 'unsupported';
    }
    try {
      const result = await Notification.requestPermission();
      const mapped: PermissionAccessState =
        result === 'granted' ? 'granted' : result === 'denied' ? 'denied' : 'prompt';
      this.setPatch({ notifications: mapped }, true);
      return mapped;
    } catch {
      const fallback = getNotificationPermissionState();
      this.setPatch({ notifications: fallback }, true);
      return fallback;
    }
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    this.initWatchers();
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const permissionsService = new PermissionsService();

export function useAppPermissions() {
  const [state, setState] = useState<AppPermissionsSnapshot>(() =>
    permissionsService.getSnapshot()
  );

  useEffect(() => {
    return permissionsService.subscribe(setState);
  }, []);

  const essentialCount = [
    state.location,
    state.microphone,
    state.notifications,
    state.camera,
  ].filter((v) => v === 'granted').length;

  return {
    ...state,
    essentialGrantedCount: essentialCount,
    essentialTotalCount: 4,
    requestMicrophone: () => permissionsService.requestMicrophone(),
    requestCamera: () => permissionsService.requestCamera(),
    requestNotifications: () => permissionsService.requestNotifications(),
    refreshAllPermissions: () => permissionsService.refreshAllPermissions(true),
    syncPermissionsToDirectory: (force = false) =>
      permissionsService.syncPermissionsToDirectory(force),
  };
}
