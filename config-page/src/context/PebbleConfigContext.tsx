import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Settings, WatchInfo, Capabilities, SolarInfo } from './types';
import { evaluateCapabilities } from '../utils/capabilities';
import { getDefaultSettings } from '../utils/defaultSettings';
import { migrateLegacyCities } from '../data/legacyCities';
import { matchThemeId, THEME_SELECTION_KEYS } from '../utils/themeUtils';
import { THEME_KINDS } from '../utils/themeKinds';
import { loadSavedThemes } from '../hooks/useSavedThemes';
import {
  isPebbleBridgeAvailable,
  PkjsAckResponse,
  PkjsPermissionsResponse,
  PkjsStateResponse,
  PluginSummary,
  sendToPkjs
} from '../utils/pebbleBridge';

export type ConnectionError = 'load' | 'sync' | null;
export type PreferredTempUnit = 'metric' | 'imperial' | null;

export const resolveIsImperial = (
  settingValue: unknown,
  preferredTempUnit: PreferredTempUnit
): boolean => {
  const num = Number(settingValue);
  if (num === 1) return true;
  if (num === 0) return false;
  return preferredTempUnit === 'imperial';
};

interface ConfigContextType {
  settings: Settings;
  plugins: PluginSummary[];
  pluginPermissions: Record<string, string>;
  appPermissions: Record<string, string>;
  preferredTempUnit: PreferredTempUnit;
  solar: SolarInfo | null;
  is24h: boolean;
  donationDismissed: boolean;
  dismissDonation: () => void;
  updateSetting: (key: string, value: unknown) => void;
  updateSettings: (partial: Record<string, unknown>) => void;
  isHydrating: boolean;
  connectionError: ConnectionError;
  isRetrying: boolean;
  retryConnection: () => void;
}

interface WatchInfoContextType {
  watchInfo: WatchInfo | null;
  capabilities: Capabilities;
}

const LIVE_SYNC_DEBOUNCE_MS = 200;
const PERMISSION_POLL_INTERVAL_MS = 1500;
const DONATION_DISMISSED_STORAGE_KEY = 'halcyon-donation-dismissed';
const IS_DEV = import.meta.env.DEV;

const loadLocalDonationDismissed = (): boolean => {
  try {
    return localStorage.getItem(DONATION_DISMISSED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
};

const saveLocalDonationDismissed = () => {
  try {
    localStorage.setItem(DONATION_DISMISSED_STORAGE_KEY, 'true');
  } catch {
    // Ignore storage failures; PKJS persists this state on real devices.
  }
};

const recordsEqual = (a: Record<string, string>, b: Record<string, string>): boolean => {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (a[key] !== b[key]) return false;
  }
  return true;
};

const ConfigContext = createContext<ConfigContextType | undefined>(undefined);
const WatchInfoContext = createContext<WatchInfoContextType | undefined>(undefined);

export const useConfig = () => {
  const context = useContext(ConfigContext);
  if (!context) throw new Error('useConfig must be used within a PebbleConfigProvider');
  return context;
};

export const useCapabilities = (): Capabilities => {
  const context = useContext(WatchInfoContext);
  if (!context) throw new Error('useCapabilities must be used within a PebbleConfigProvider');
  return context.capabilities;
};

export const useWatchInfo = (): WatchInfo | null => {
  const context = useContext(WatchInfoContext);
  if (!context) throw new Error('useWatchInfo must be used within a PebbleConfigProvider');
  return context.watchInfo;
};

const parseWatchInfo = (): WatchInfo | null => {
  try {
    const params = new URLSearchParams(window.location.search);
    const watchInfoStr = params.get('watchInfo');
    if (watchInfoStr) {
      return JSON.parse(decodeURIComponent(watchInfoStr));
    }
  } catch {
    console.warn('Failed to parse watchInfo from URL');
  }
  return null;
};

// Dev-only URL override for previewing permission banners in the browser, e.g.:
// ?permissions=all | ?permissions=location | ?permissions=weather | ?permissions=location,weather
const parseDevAppPermissions = (): Record<string, string> => {
  if (!IS_DEV) return {};
  try {
    const raw = new URLSearchParams(window.location.search).get('permissions');
    if (!raw) return {};
    const trimmed = raw.trim();
    if (trimmed.startsWith('{')) {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') return parsed as Record<string, string>;
      return {};
    }
    const result: Record<string, string> = {};
    for (const token of trimmed.toLowerCase().split(',').map((s) => s.trim())) {
      if (token === 'all' || token === 'denied' || token === '1' || token === 'true') {
        result.Location = 'denied';
        result['Internet/api.open-meteo.com'] = 'denied';
      } else if (token === 'location') {
        result.Location = 'denied';
      } else if (token === 'weather') {
        result['Internet/api.open-meteo.com'] = 'denied';
      }
    }
    return result;
  } catch {
    console.warn('Failed to parse permissions from URL');
    return {};
  }
};

// Dev-only URL overrides for previewing solar-based theme ordering/badges:
// ?solar=360,1080 | ?is24h=1
const parseDevSolar = (): SolarInfo | null => {
  if (!IS_DEV) return null;
  try {
    const raw = new URLSearchParams(window.location.search).get('solar');
    if (!raw) return null;
    const parts = raw.split(',').map((s) => Number(s.trim()));
    if (parts.length === 2 && parts.every((n) => Number.isFinite(n))) {
      return { sunriseMinute: parts[0], sunsetMinute: parts[1] };
    }
  } catch {
    console.warn('Failed to parse solar from URL');
  }
  return null;
};

const parseDevIs24h = (): boolean => {
  if (!IS_DEV) return false;
  const raw = new URLSearchParams(window.location.search).get('is24h');
  return raw === '1' || raw === 'true';
};

// Dev-only mock plugins for browser testing when PKJS/Pebble bridge is absent.
// Enabled by default in dev mode; disable with ?plugins=0 or ?plugins=none.
const DEV_MOCK_PLUGINS: PluginSummary[] = [
  {
    uuid: 'dev-weather',
    name: 'Weather',
    sources: [
      {
        category: 'weather',
        items: ['location'],
        properties: {
          name: ['shortText'],
          temperature: ['numericValue', 'shortText'],
          feels_like: ['numericValue', 'shortText'],
          condition: ['shortText'],
          daily_high: ['numericValue', 'shortText'],
          daily_low: ['numericValue', 'shortText'],
          humidity: ['numericValue', 'shortText'],
          precipitation: ['numericValue', 'shortText'],
          wind_speed: ['numericValue', 'shortText'],
          wind_direction: ['numericValue'],
          uv_index: ['numericValue', 'shortText'],
        },
        callerPermissions: [{ name: 'Weather' }],
      },
    ],
  },
  {
    uuid: 'dev-phone',
    name: 'Phone',
    sources: [
      {
        category: 'phone',
        items: ['phone_state'],
        properties: {
          battery_level: ['numericValue', 'shortText'],
        },
      },
    ],
  },
  {
    uuid: 'dev-calendar',
    name: 'Calendar',
    sources: [
      {
        category: 'calendar',
        items: ['event'],
        properties: {
          name: ['shortText'],
          starts_at: ['shortText', 'timestamp'],
          ends_at: ['shortText', 'timestamp'],
        },
        callerPermissions: [{ name: 'Calendar' }],
      },
    ],
  },
  {
    uuid: 'dev-music',
    name: 'Music',
    sources: [
      {
        category: 'music',
        items: ['track'],
        properties: {
          title: ['shortText'],
          artist: ['shortText'],
        },
      },
    ],
  },
  {
    uuid: 'dev-notifications',
    name: 'Notifications',
    sources: [
      {
        category: 'notifications',
        items: ['notification'],
        properties: {
          app: ['shortText'],
          title: ['shortText'],
        },
        callerPermissions: [{ name: 'Notifications' }],
      },
    ],
  },
];

const parseDevPlugins = (): PluginSummary[] => {
  if (!IS_DEV) return [];
  const raw = new URLSearchParams(window.location.search).get('plugins');
  if (raw === '0' || raw === 'false' || raw === 'none') return [];
  return DEV_MOCK_PLUGINS;
};

// Dev-only plugin permissions override, e.g. ?pluginPermissions=denied or ?pluginPermissions=weather,calendar
const parseDevPluginPermissions = (): Record<string, string> => {
  if (!IS_DEV) return {};
  const defaults: Record<string, string> = {
    Weather: 'granted',
    Calendar: 'granted',
    Notifications: 'granted',
  };
  const raw = new URLSearchParams(window.location.search).get('pluginPermissions');
  if (!raw) return defaults;
  const tokens = raw.toLowerCase().split(',').map((s) => s.trim());
  if (tokens.includes('all') || tokens.includes('denied') || tokens.includes('0') || tokens.includes('false')) {
    return { Weather: 'denied', Calendar: 'denied', Notifications: 'denied' };
  }
  for (const perm of Object.keys(defaults)) {
    if (tokens.includes(perm.toLowerCase())) {
      defaults[perm] = 'denied';
    }
  }
  return defaults;
};

const parseSolarInfo = (value: unknown): SolarInfo | null => {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as { sunriseMinute?: unknown; sunsetMinute?: unknown };
  if (
    typeof candidate.sunriseMinute === 'number' &&
    Number.isFinite(candidate.sunriseMinute) &&
    typeof candidate.sunsetMinute === 'number' &&
    Number.isFinite(candidate.sunsetMinute)
  ) {
    return {
      sunriseMinute: candidate.sunriseMinute,
      sunsetMinute: candidate.sunsetMinute
    };
  }
  return null;
};

// The theme selections aren't saved to the watch, so pick whichever
// theme of each kind the settings belong to
const applyThemeSelections = (s: Settings, capabilities: Capabilities): Settings => {
  const selections: Partial<Settings> = {};
  THEME_KINDS.forEach((kind) => {
    selections[kind.selectionKey] = matchThemeId(kind, s, capabilities, loadSavedThemes(kind));
  });
  return { ...s, ...selections };
};

const stripThemeSelections = (s: Settings): Record<string, unknown> => {
  const watchSettings: Record<string, unknown> = { ...s };
  THEME_SELECTION_KEYS.forEach((key) => delete watchSettings[key]);
  return watchSettings;
};

export const PebbleConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const hasBridgeOnMount = useMemo(() => isPebbleBridgeAvailable(), []);
  const isDevWithoutBridge = IS_DEV && !hasBridgeOnMount;

  const [watchInfo, setWatchInfo] = useState<WatchInfo | null>(() => parseWatchInfo());
  const capabilities = useMemo(() => evaluateCapabilities(watchInfo), [watchInfo]);
  const [isHydrating, setIsHydrating] = useState<boolean>(() => !isDevWithoutBridge);
  const [connectionError, setConnectionError] = useState<ConnectionError>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const [plugins, setPlugins] = useState<PluginSummary[]>(() =>
    isDevWithoutBridge ? parseDevPlugins() : []
  );
  const [pluginPermissions, setPluginPermissions] = useState<Record<string, string>>(() =>
    isDevWithoutBridge ? parseDevPluginPermissions() : {}
  );
  const [appPermissions, setAppPermissions] = useState<Record<string, string>>(() =>
    isDevWithoutBridge ? parseDevAppPermissions() : {}
  );
  const [preferredTempUnit, setPreferredTempUnit] = useState<PreferredTempUnit>(null);
  const [solar, setSolar] = useState<SolarInfo | null>(() =>
    isDevWithoutBridge ? parseDevSolar() : null
  );
  const [is24h, setIs24h] = useState<boolean>(() =>
    isDevWithoutBridge ? parseDevIs24h() : false
  );
  const [donationDismissed, setDonationDismissed] = useState<boolean>(loadLocalDonationDismissed);

  const [settings, setSettings] = useState<Settings>(() => {
    const initialCapabilities = evaluateCapabilities(parseWatchInfo());
    let loaded: Settings;
    try {
      const params = new URLSearchParams(window.location.search);
      const urlSettings = JSON.parse(params.get('settings') || '{}');
      loaded = { ...getDefaultSettings(initialCapabilities), ...migrateLegacyCities(urlSettings) };
    } catch {
      loaded = getDefaultSettings(initialCapabilities);
    }
    return applyThemeSelections(loaded, initialCapabilities);
  });

  const settingsRef = useRef<Settings>(settings);
  settingsRef.current = settings;

  const syncTimerRef = useRef<number | null>(null);
  const pendingSettingsRef = useRef<Settings | null>(null);
  const latestSyncIdRef = useRef(0);
  const latestLoadIdRef = useRef(0);

  const loadInitialState = useCallback(async () => {
    if (!isPebbleBridgeAvailable()) {
      if (IS_DEV) {
        setIsHydrating(false);
        setConnectionError(null);
      } else {
        setIsHydrating(false);
        setConnectionError('load');
      }
      return;
    }

    const loadId = ++latestLoadIdRef.current;
    try {
      const state = await sendToPkjs<PkjsStateResponse>({ type: 'getState' });
      if (latestLoadIdRef.current !== loadId) return;
      if (!state || state.error) {
        console.warn('Failed to load initial state from PKJS:', state?.error);
        setConnectionError('load');
        setIsHydrating(false);
        return;
      }

      const resolvedWatchInfo = state.watchInfo ?? null;
      const resolvedCapabilities = evaluateCapabilities(resolvedWatchInfo);
      const persisted = state.settings && typeof state.settings === 'object' ? state.settings : {};
      const merged: Settings = {
        ...getDefaultSettings(resolvedCapabilities),
        ...migrateLegacyCities(persisted)
      };
      setWatchInfo(resolvedWatchInfo);
      setPlugins(Array.isArray(state.plugins) ? state.plugins : []);
      setPluginPermissions(
        state.pluginPermissions && typeof state.pluginPermissions === 'object'
          ? state.pluginPermissions
          : {}
      );
      setAppPermissions(
        state.appPermissions && typeof state.appPermissions === 'object'
          ? state.appPermissions
          : {}
      );
      setPreferredTempUnit(
        state.preferredTempUnit === 'metric' || state.preferredTempUnit === 'imperial'
          ? state.preferredTempUnit
          : null
      );
      setSolar(parseSolarInfo(state.solar));
      setIs24h(Boolean(state.is24h));
      setDonationDismissed((prev) => prev || Boolean(state.donationDismissed));
      setSettings(applyThemeSelections(merged, resolvedCapabilities));
      setConnectionError(null);
      setIsHydrating(false);
    } catch (err) {
      console.warn('Failed to load initial state from PKJS:', err);
      if (latestLoadIdRef.current === loadId) {
        setConnectionError('load');
        setIsHydrating(false);
      }
    }
  }, []);

  const pushSettingsNow = useCallback(async (nextSettings: Settings) => {
    if (!isPebbleBridgeAvailable()) {
      if (!IS_DEV) {
        setConnectionError('sync');
      }
      return;
    }

    const syncId = ++latestSyncIdRef.current;
    try {
      const res = await sendToPkjs<PkjsAckResponse>({
        type: 'updateSettings',
        settings: stripThemeSelections(nextSettings)
      });
      if (latestSyncIdRef.current === syncId) {
        setConnectionError(res?.error ? 'sync' : null);
      }
    } catch (err) {
      console.warn('Failed to push settings to PKJS:', err);
      if (latestSyncIdRef.current === syncId) {
        setConnectionError('sync');
      }
    }
  }, []);

  const scheduleLiveSync = useCallback((nextSettings: Settings) => {
    if (IS_DEV && !isPebbleBridgeAvailable()) return;
    pendingSettingsRef.current = nextSettings;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      const toSend = pendingSettingsRef.current;
      pendingSettingsRef.current = null;
      if (toSend) {
        void pushSettingsNow(toSend);
      }
    }, LIVE_SYNC_DEBOUNCE_MS);
  }, [pushSettingsNow]);

  // Hydrate initial watchInfo and persisted settings from PKJS on mount
  useEffect(() => {
    if (isDevWithoutBridge) return;
    void loadInitialState();

    return () => {
      latestLoadIdRef.current++;
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, [isDevWithoutBridge, loadInitialState]);

  // Keep permission state in sync while the config page is open
  useEffect(() => {
    if (isDevWithoutBridge || isHydrating || connectionError === 'load') return;

    let cancelled = false;
    let inFlight = false;

    const refreshPermissions = async () => {
      if (cancelled || inFlight || document.hidden || !isPebbleBridgeAvailable()) return;
      inFlight = true;
      try {
        const res = await sendToPkjs<PkjsPermissionsResponse>({ type: 'getPermissions' });
        if (cancelled || !res || res.error) return;
        if (res.appPermissions && typeof res.appPermissions === 'object') {
          const next = res.appPermissions;
          setAppPermissions((prev) => (recordsEqual(prev, next) ? prev : next));
        }
        if (res.pluginPermissions && typeof res.pluginPermissions === 'object') {
          const next = res.pluginPermissions;
          setPluginPermissions((prev) => (recordsEqual(prev, next) ? prev : next));
        }
      } catch {
        // Ignore transient polling failures
      } finally {
        inFlight = false;
      }
    };

    const handleVisibilityOrFocus = () => {
      if (!document.hidden) {
        void refreshPermissions();
      }
    };

    const timer = window.setInterval(() => {
      void refreshPermissions();
    }, PERMISSION_POLL_INTERVAL_MS);

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [connectionError, isDevWithoutBridge, isHydrating]);

  const updateSetting = (key: string, value: unknown) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      scheduleLiveSync(next);
      return next;
    });
  };

  const updateSettings = (partial: Record<string, unknown>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      scheduleLiveSync(next);
      return next;
    });
  };

  const dismissDonation = useCallback(() => {
    setDonationDismissed(true);
    saveLocalDonationDismissed();
    if (isPebbleBridgeAvailable()) {
      void sendToPkjs<PkjsAckResponse>({ type: 'dismissDonation' }).catch((err) => {
        console.warn('Failed to persist donation dismissal to PKJS:', err);
      });
    }
  }, []);

  const retryConnection = useCallback(() => {
    setIsRetrying(true);
    void (async () => {
      try {
        if (connectionError === 'load') {
          await loadInitialState();
          return;
        }

        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        pendingSettingsRef.current = null;
        await pushSettingsNow(settingsRef.current);
      } finally {
        setIsRetrying(false);
      }
    })();
  }, [connectionError, loadInitialState, pushSettingsNow]);

  return (
    <WatchInfoContext.Provider value={{ watchInfo, capabilities }}>
      <ConfigContext.Provider
        value={{
          settings,
          plugins,
          pluginPermissions,
          appPermissions,
          preferredTempUnit,
          solar,
          is24h,
          donationDismissed,
          dismissDonation,
          updateSetting,
          updateSettings,
          isHydrating,
          connectionError,
          isRetrying,
          retryConnection
        }}
      >
        {children}
      </ConfigContext.Provider>
    </WatchInfoContext.Provider>
  );
};
