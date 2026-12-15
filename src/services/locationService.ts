import { useState, useEffect } from 'react';
import { auth } from './firebaseAuth';
import {
  syncLocationCheckinToFirestore,
  deleteLocationCheckin,
  fetchOwnerAppSettings,
  isUserCloudSyncEligible,
} from './firestoreDb';

export type LocationAccessStatus =
  | 'idle'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'unsupported'
  | 'error';

export interface UserLocationPayload {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  label?: string;
  city?: string;
  state?: string;
  country?: string;
  displayName?: string;
}

export interface LocationState {
  status: LocationAccessStatus;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  label: string;
  city: string;
  state: string;
  country: string;
  displayName: string;
  updatedAt: number | null;
  errorMessage: string | null;
  isWatching: boolean;
  shareWithOwner: boolean;
  lastSyncedAt: number | null;
}

const STORAGE_KEY = 'vayonex_user_location_v1';
const SHARE_PREF_KEY = 'vayonex_location_share_owner_v1';

const DEFAULT_STATE: LocationState = {
  status: 'idle',
  latitude: null,
  longitude: null,
  accuracy: null,
  label: '',
  city: '',
  state: '',
  country: '',
  displayName: '',
  updatedAt: null,
  errorMessage: null,
  isWatching: false,
  shareWithOwner: true,
  lastSyncedAt: null,
};

type Listener = (state: LocationState) => void;

class LocationService {
  private state: LocationState = { ...DEFAULT_STATE };
  private listeners = new Set<Listener>();
  private watchId: number | null = null;
  private initialized = false;
  private pendingRequest: Promise<LocationState> | null = null;
  private lastCloudSyncAt = 0;
  private lastHistoryWriteAt = 0;

  constructor() {
    this.hydrateFromStorage();
  }

  private hydrateFromStorage() {
    if (typeof window === 'undefined') return;
    try {
      const sharePref = localStorage.getItem(SHARE_PREF_KEY);
      const shareWithOwner = sharePref === null ? true : sharePref === 'true';
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        this.state = { ...DEFAULT_STATE, shareWithOwner };
        return;
      }
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.latitude === 'number' &&
        typeof parsed.longitude === 'number'
      ) {
        this.state = {
          ...DEFAULT_STATE,
          status: 'granted',
          latitude: parsed.latitude,
          longitude: parsed.longitude,
          accuracy: typeof parsed.accuracy === 'number' ? parsed.accuracy : null,
          label: typeof parsed.label === 'string' ? parsed.label : '',
          city: typeof parsed.city === 'string' ? parsed.city : '',
          state: typeof parsed.state === 'string' ? parsed.state : '',
          country: typeof parsed.country === 'string' ? parsed.country : '',
          displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '',
          updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
          errorMessage: null,
          isWatching: false,
          shareWithOwner,
        };
      }
    } catch {
      // ignore storage errors
    }
  }

  private persistToStorage() {
    if (typeof window === 'undefined') return;
    try {
      if (
        this.state.status === 'granted' &&
        this.state.latitude !== null &&
        this.state.longitude !== null
      ) {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            latitude: this.state.latitude,
            longitude: this.state.longitude,
            accuracy: this.state.accuracy,
            label: this.state.label,
            city: this.state.city,
            state: this.state.state,
            country: this.state.country,
            displayName: this.state.displayName,
            updatedAt: this.state.updatedAt,
          })
        );
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }

  private emit() {
    const snapshot = { ...this.state };
    this.listeners.forEach((listener) => listener(snapshot));
  }

  private setState(patch: Partial<LocationState>) {
    this.state = { ...this.state, ...patch };
    this.persistToStorage();
    this.emit();
  }

  public getState(): LocationState {
    return { ...this.state };
  }

  public getLocationPayload(): UserLocationPayload | null {
    if (
      this.state.status !== 'granted' ||
      this.state.latitude === null ||
      this.state.longitude === null
    ) {
      return null;
    }
    return {
      latitude: this.state.latitude,
      longitude: this.state.longitude,
      accuracy: this.state.accuracy,
      label: this.state.label || undefined,
      city: this.state.city || undefined,
      state: this.state.state || undefined,
      country: this.state.country || undefined,
      displayName: this.state.displayName || undefined,
    };
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    this.initPermissionSync();
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  // Silently check if browser already granted geolocation permission; if so, refresh silently
  private initPermissionSync() {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    if (!('geolocation' in navigator)) {
      this.setState({
        status: 'unsupported',
        errorMessage: 'Your browser does not support location access.',
      });
      return;
    }

    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((permStatus) => {
          if (permStatus.state === 'granted' && this.state.latitude === null) {
            void this.requestLocation();
          } else if (permStatus.state === 'denied') {
            this.setState({
              status: 'denied',
              errorMessage: 'Location permission is blocked in browser settings.',
              isWatching: false,
            });
          }

          permStatus.onchange = () => {
            if (permStatus.state === 'granted') {
              void this.requestLocation();
            } else if (permStatus.state === 'denied') {
              this.stopLiveTracking();
              this.setState({
                status: 'denied',
                latitude: null,
                longitude: null,
                accuracy: null,
                label: '',
                city: '',
                state: '',
                country: '',
                displayName: '',
                errorMessage: 'Location permission was blocked in browser settings.',
              });
            }
          };
        })
        .catch(() => {
          // Permissions API not supported for geolocation in some browsers
        });
    }
  }

  private async reverseGeocode(lat: number, lng: number): Promise<{
    label: string;
    city: string;
    state: string;
    country: string;
    displayName: string;
  }> {
    const coordFallback = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    try {
      const res = await fetch(
        `/api/location/reverse?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
      );
      if (!res.ok) {
        return {
          label: coordFallback,
          city: '',
          state: '',
          country: '',
          displayName: coordFallback,
        };
      }
      const data = await res.json();
      const city = typeof data.city === 'string' ? data.city : '';
      const state = typeof data.state === 'string' ? data.state : '';
      const country = typeof data.country === 'string' ? data.country : '';
      const label =
        typeof data.label === 'string' && data.label.trim()
          ? data.label.trim()
          : [city, state, country].filter(Boolean).join(', ') || coordFallback;
      const displayName =
        typeof data.displayName === 'string' && data.displayName.trim()
          ? data.displayName.trim()
          : label;

      return { label, city, state, country, displayName };
    } catch {
      return {
        label: coordFallback,
        city: '',
        state: '',
        country: '',
        displayName: coordFallback,
      };
    }
  }

  private async applyPosition(pos: GeolocationPosition): Promise<LocationState> {
    const latitude = pos.coords.latitude;
    const longitude = pos.coords.longitude;
    const accuracy = typeof pos.coords.accuracy === 'number' ? Math.round(pos.coords.accuracy) : null;
    const coordText = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;

    this.setState({
      status: 'granted',
      latitude,
      longitude,
      accuracy,
      label: this.state.label || coordText,
      updatedAt: Date.now(),
      errorMessage: null,
    });

    const geo = await this.reverseGeocode(latitude, longitude);
    this.setState({
      status: 'granted',
      latitude,
      longitude,
      accuracy,
      label: geo.label,
      city: geo.city,
      state: geo.state,
      country: geo.country,
      displayName: geo.displayName,
      updatedAt: Date.now(),
      errorMessage: null,
    });

    void this.syncCurrentLocationToCloud(false);

    return this.getState();
  }

  public async syncCurrentLocationToCloud(force = false): Promise<boolean> {
    const user = auth.currentUser;
    const isVerified = isUserCloudSyncEligible(user);
    if (
      !user ||
      !isVerified ||
      !this.state.shareWithOwner ||
      this.state.status !== 'granted' ||
      this.state.latitude === null ||
      this.state.longitude === null
    ) {
      return false;
    }

    const now = Date.now();
    // Quota guard: throttle automatic syncs to at most once every 15s unless forced
    if (!force && now - this.lastCloudSyncAt < 15000) {
      return false;
    }

    try {
      const settings = await fetchOwnerAppSettings().catch(() => ({
        allowLocationSync: true,
      }));
      if (!settings.allowLocationSync) {
        return false;
      }

      const shouldRecordHistory = force || now - this.lastHistoryWriteAt >= 60000;
      await syncLocationCheckinToFirestore(
        user,
        {
          latitude: this.state.latitude,
          longitude: this.state.longitude,
          accuracy: this.state.accuracy,
          label: this.state.label,
          city: this.state.city,
          state: this.state.state,
          country: this.state.country,
          displayNameFull: this.state.displayName,
          trackingStatus: this.state.isWatching ? 'live_tracking' : 'active',
        },
        shouldRecordHistory
      );

      this.lastCloudSyncAt = now;
      if (shouldRecordHistory) {
        this.lastHistoryWriteAt = now;
      }
      this.setState({ lastSyncedAt: now });
      return true;
    } catch (err) {
      console.warn('Location cloud sync skipped:', err);
      return false;
    }
  }

  public setShareWithOwner(enabled: boolean) {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(SHARE_PREF_KEY, String(enabled));
      } catch {}
    }
    this.setState({ shareWithOwner: enabled });
    if (enabled) {
      void this.syncCurrentLocationToCloud(true);
    } else if (auth.currentUser) {
      void deleteLocationCheckin(auth.currentUser.uid).catch(() => {});
      this.setState({ lastSyncedAt: null });
    }
  }

  private handleGeoError(err: GeolocationPositionError): LocationState {
    let status: LocationAccessStatus = 'error';
    let errorMessage = 'Unable to get your location right now. Please try again.';

    if (err.code === err.PERMISSION_DENIED) {
      status = 'denied';
      errorMessage =
        'Location access was denied. Please allow Location permission in your browser address bar and try again.';
    } else if (err.code === err.POSITION_UNAVAILABLE) {
      errorMessage = 'Location signal is currently unavailable on this device.';
    } else if (err.code === err.TIMEOUT) {
      errorMessage = 'Location request timed out. Please try again.';
    }

    this.setState({
      status,
      errorMessage,
      isWatching: false,
    });
    return this.getState();
  }

  private getCurrentPositionAsync(options: PositionOptions): Promise<GeolocationPosition> {
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, options);
    });
  }

  public async requestLocation(): Promise<LocationState> {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      this.setState({
        status: 'unsupported',
        errorMessage: 'Geolocation is not supported by this browser.',
      });
      return this.getState();
    }

    if (this.pendingRequest) {
      return this.pendingRequest;
    }

    this.setState({
      status: 'requesting',
      errorMessage: null,
    });

    this.pendingRequest = (async () => {
      try {
        let pos: GeolocationPosition;
        try {
          pos = await this.getCurrentPositionAsync({
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 30000,
          });
        } catch (firstErr: any) {
          // If permission was explicitly denied, do not retry
          if (firstErr && firstErr.code === 1) {
            throw firstErr;
          }
          // Desktop/laptop fallback with network-based accuracy
          pos = await this.getCurrentPositionAsync({
            enableHighAccuracy: false,
            timeout: 12000,
            maximumAge: 120000,
          });
        }

        return await this.applyPosition(pos);
      } catch (err: any) {
        return this.handleGeoError(err);
      } finally {
        this.pendingRequest = null;
      }
    })();

    return this.pendingRequest;
  }

  public startLiveTracking() {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      this.setState({
        status: 'unsupported',
        errorMessage: 'Geolocation is not supported by this browser.',
      });
      return;
    }

    this.stopLiveTracking();
    this.setState({ isWatching: true, errorMessage: null });

    this.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        void this.applyPosition(pos);
      },
      (err) => {
        this.stopLiveTracking();
        this.handleGeoError(err);
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 15000,
      }
    );
  }

  public stopLiveTracking() {
    if (this.watchId !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    if (this.state.isWatching) {
      this.setState({ isWatching: false });
    }
  }

  public clearLocation() {
    this.stopLiveTracking();
    const keepShare = this.state.shareWithOwner;
    if (auth.currentUser) {
      void deleteLocationCheckin(auth.currentUser.uid).catch(() => {});
    }
    this.state = { ...DEFAULT_STATE, shareWithOwner: keepShare };
    this.persistToStorage();
    this.emit();
  }
}

export const locationService = new LocationService();

export function useUserLocation() {
  const [locationState, setLocationState] = useState<LocationState>(() =>
    locationService.getState()
  );

  useEffect(() => {
    return locationService.subscribe(setLocationState);
  }, []);

  return {
    ...locationState,
    locationPayload: locationService.getLocationPayload(),
    requestLocation: () => locationService.requestLocation(),
    startLiveTracking: () => locationService.startLiveTracking(),
    stopLiveTracking: () => locationService.stopLiveTracking(),
    clearLocation: () => locationService.clearLocation(),
    setShareWithOwner: (enabled: boolean) => locationService.setShareWithOwner(enabled),
    syncNow: () => locationService.syncCurrentLocationToCloud(true),
  };
}
