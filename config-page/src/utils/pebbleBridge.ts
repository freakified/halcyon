import { SolarInfo, WatchInfo } from '../context/types';

interface PebbleReadyEvent {
  type: 'ready';
  target: string;
}

interface PebbleMessageEvent {
  type: 'message';
  target: string;
  data: unknown;
}

interface PebbleConfigBridge {
  sendMessage: (target: 'pkjs' | 'plugin', message: unknown) => Promise<unknown>;
  readyTargets?: () => string[];
  addEventListener?: (
    type: 'ready' | 'message',
    callback: (event: PebbleReadyEvent | PebbleMessageEvent) => void
  ) => void;
  removeEventListener?: (
    type: 'ready' | 'message',
    callback: (event: PebbleReadyEvent | PebbleMessageEvent) => void
  ) => void;
}

declare global {
  interface Window {
    Pebble?: PebbleConfigBridge;
  }
}

export interface PluginSourceSummary {
  category: string;
  items: string[];
  properties?: Record<string, string[]>;
  supportsMultiple?: boolean;
  callerPermissions?: Array<{ name: string }>;
}

export interface PluginSummary {
  uuid: string;
  name: string;
  sources?: PluginSourceSummary[];
}

export interface PkjsStateResponse {
  watchInfo?: WatchInfo | null;
  settings?: Record<string, unknown>;
  plugins?: PluginSummary[];
  pluginPermissions?: Record<string, string>;
  appPermissions?: Record<string, string>;
  preferredTempUnit?: 'metric' | 'imperial' | null;
  solar?: SolarInfo | null;
  is24h?: boolean;
  donationDismissed?: boolean;
  error?: string;
}

export interface PkjsPermissionsResponse {
  pluginPermissions?: Record<string, string>;
  appPermissions?: Record<string, string>;
  error?: string;
}

export interface PkjsAckResponse {
  ok?: boolean;
  error?: string;
}

export function isPebbleBridgeAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.Pebble?.sendMessage === 'function';
}

let pkjsReadyPromise: Promise<void> | null = null;

/**
 * Resolves once the Pebble config-page bridge reports the 'pkjs' target ready.
 * Falls back after a short timeout so calls still attempt if ready fired early.
 */
export function waitForPkjsReady(timeoutMs = 2000): Promise<void> {
  if (!isPebbleBridgeAvailable()) {
    return Promise.resolve();
  }

  const bridge = window.Pebble!;
  if (bridge.readyTargets?.().includes('pkjs')) {
    return Promise.resolve();
  }

  if (!pkjsReadyPromise) {
    pkjsReadyPromise = new Promise<void>((resolve) => {
      if (!bridge.addEventListener) {
        resolve();
        return;
      }

      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        bridge.removeEventListener?.('ready', onReady);
        window.clearTimeout(timer);
        resolve();
      };

      const onReady = (event: PebbleReadyEvent | PebbleMessageEvent) => {
        if (event.type === 'ready' && event.target === 'pkjs') {
          finish();
        }
      };

      const timer = window.setTimeout(finish, timeoutMs);
      bridge.addEventListener('ready', onReady);

      // Re-check in case ready became true before listener attached
      if (bridge.readyTargets?.().includes('pkjs')) {
        finish();
      }
    });
  }

  return pkjsReadyPromise;
}

export async function sendToPkjs<T = unknown>(message: unknown): Promise<T> {
  if (!isPebbleBridgeAvailable()) {
    throw new Error('Pebble config bridge is not available');
  }
  await waitForPkjsReady();
  return (await window.Pebble!.sendMessage('pkjs', message)) as T;
}
