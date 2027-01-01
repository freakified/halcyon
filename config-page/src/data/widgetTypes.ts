// Widget type definitions — shared between the config page Select dropdowns
// and the WatchPreview component. Previews are computed at render time so they
// reflect the user's selected language.

import { Capabilities } from '../context/types';
import { PluginSummary } from '../utils/pebbleBridge';
import { renderPreview } from './i18nPreview';

export interface WidgetOption {
  value: string;
  label: string;
  preview: string;
  category?: string;
}

/** Anything only offered on watches with a given capability */
interface RequiresCapability {
  /** Only offer this on watches with this capability */
  requires?: keyof Capabilities;
}

export const isAvailable = (item: RequiresCapability, capabilities: Capabilities): boolean =>
  !item.requires || !!capabilities[item.requires];

export interface WidgetToken extends RequiresCapability {
  token: string;
  label: string;
  category: string;
  isPlugin?: boolean;
  hasNumericValue?: boolean;
}

export type WidgetTokenId = string;

interface WidgetOptionTemplate extends RequiresCapability {
  value: string;
  label: string;
  category?: string;
}

/**
 * The built-in widgets' format strings, by name. The widget selector lists
 * these; presets and defaults build on them too, so they stay in step.
 */
export const WIDGETS = {
  NONE: '',
  // Date/time
  DATE: '{local_date}',
  ALT_TZ: '{alt_tz}',
  ALT_TZ2: '{alt_tz2}',
  NUMERIC_DATE: '{year}-{month_num}-{day0}',
  DAY_NUMBER: '{t:DAY} {day_of_year}',
  WEEK_NUMBER: '{t:WEEK} {week_of_year}',
  YEAR: '{year}',
  // Solar
  NEXT_SOLAR: '{next_solar}',
  // Health
  STEPS: '{steps} {t:STEPS}',
  DISTANCE: '{dist} {dist_unit}',
  HEART_RATE: '{hr} {t:BPM}',
  // Device
  BATTERY: '{t:BATTERY} {batt}%',
  ALARM: '{alarm}',
  // Weather
  FORECAST: '{temp}° ({thi}°/{tlo}°)',
  CONDITION: '{cond}',
  HUMIDITY: '{hum}% {t:HUMIDITY}',
  WIND: '{wind} {wind_unit} {wind_dir}',
  UV_INDEX: '{t:UV} {uv}',
  DEW_POINT: '{t:DPT} {dew}°',
  RAIN: '{t:RAIN} {pop}%',
} as const;

const WIDGET_TEMPLATES: WidgetOptionTemplate[] = [
  { value: WIDGETS.NONE, label: 'None' },
  // Date/time
  { value: WIDGETS.DATE, label: 'Date', category: 'Date & Time' },
  { value: WIDGETS.ALT_TZ, label: 'Alternate Time Zone 1', category: 'World Time' },
  { value: WIDGETS.ALT_TZ2, label: 'Alternate Time Zone 2', category: 'World Time' },
  { value: WIDGETS.NUMERIC_DATE, label: 'Numeric Date', category: 'Date & Time' },
  { value: WIDGETS.DAY_NUMBER, label: 'Day Number', category: 'Date & Time' },
  { value: WIDGETS.WEEK_NUMBER, label: 'Week Number', category: 'Date & Time' },
  { value: WIDGETS.YEAR, label: 'Year', category: 'Date & Time' },
  // Solar
  { value: WIDGETS.NEXT_SOLAR, label: 'Next sunrise/sunset', category: 'Solar' },
  // Health
  { value: WIDGETS.STEPS, label: 'Steps', category: 'Health', requires: 'HEALTH' },
  { value: WIDGETS.DISTANCE, label: 'Distance Walked', category: 'Health', requires: 'HEALTH' },
  { value: WIDGETS.HEART_RATE, label: 'Current Heart Rate', category: 'Health', requires: 'HRM' },
  // Device
  { value: WIDGETS.BATTERY, label: 'Battery %', category: 'Device' },
  { value: WIDGETS.ALARM, label: 'Next Alarm', category: 'Device', requires: 'ALARMS' },
  // Weather
  { value: WIDGETS.FORECAST, label: 'Temperature (Current & Forecast)', category: 'Weather' },
  { value: WIDGETS.CONDITION, label: 'Current Condition', category: 'Weather' },
  { value: WIDGETS.HUMIDITY, label: 'Humidity', category: 'Weather' },
  { value: WIDGETS.WIND, label: 'Wind', category: 'Weather' },
  { value: WIDGETS.UV_INDEX, label: 'UV Index', category: 'Weather' },
  { value: WIDGETS.DEW_POINT, label: 'Dew Point', category: 'Weather' },
  { value: WIDGETS.RAIN, label: 'Chance of Rain', category: 'Weather' },
  // Custom
  { value: '__custom__', label: 'Custom…', category: 'Custom' },
];

export const WIDGET_TOKENS: WidgetToken[] = [
  { token: '{local_date}', label: 'Local Date', category: 'Date & Time' },
  { token: '{alt_tz}', label: 'Alt TZ Full', category: 'World Time' },
  { token: '{alt_tz_label}', label: 'Alt TZ Label', category: 'World Time' },
  { token: '{alt_tz_time}', label: 'Alt TZ Time', category: 'World Time' },
  { token: '{alt_tz_day}', label: 'Alt TZ Day', category: 'World Time' },
  { token: '{alt_tz2}', label: 'Alt TZ 2 Full', category: 'World Time' },
  { token: '{alt_tz2_label}', label: 'Alt TZ 2 Label', category: 'World Time' },
  { token: '{alt_tz2_time}', label: 'Alt TZ 2 Time', category: 'World Time' },
  { token: '{alt_tz2_day}', label: 'Alt TZ 2 Day', category: 'World Time' },
  { token: '{day_name}', label: 'Day Name', category: 'Date & Time' },
  { token: '{month_name}', label: 'Month Name', category: 'Date & Time' },
  { token: '{day0}', label: 'Day (Leading Zero)', category: 'Date & Time' },
  { token: '{day}', label: 'Day', category: 'Date & Time' },
  { token: '{month_num}', label: 'Month No.', category: 'Date & Time' },
  { token: '{year}', label: 'Year', category: 'Date & Time' },
  { token: '{year_short}', label: 'Year (2-Digit)', category: 'Date & Time' },
  { token: '{day_of_year}', label: 'Day No.', category: 'Date & Time' },
  { token: '{week_of_year}', label: 'Week No.', category: 'Date & Time' },
  { token: '{sunrise}', label: 'Sunrise', category: 'Solar' },
  { token: '{sunset}', label: 'Sunset', category: 'Solar' },
  { token: '{next_solar}', label: 'Next sunrise/sunset', category: 'Solar' },
  { token: '{next_solar_label}', label: 'Rise/Set Label', category: 'Solar' },
  { token: '{next_solar_time}', label: 'Solar Time', category: 'Solar' },
  { token: '{steps}', label: 'Steps', category: 'Health & Device', requires: 'HEALTH' },
  { token: '{dist}', label: 'Distance', category: 'Health & Device', requires: 'HEALTH' },
  { token: '{dist_unit}', label: 'Dist. Unit', category: 'Health & Device', requires: 'HEALTH' },
  { token: '{hr}', label: 'Heart Rate', category: 'Health & Device', requires: 'HRM' },
  { token: '{batt}', label: 'Battery', category: 'Health & Device' },
  { token: '{t:PHONE}', label: 'Phone Label', category: 'Health & Device' },
  { token: '{t:NOTIF}', label: 'Notifications Label', category: 'Health & Device' },
  { token: '{alarm}', label: 'Next Alarm Time', category: 'Health & Device', requires: 'ALARMS' },
  { token: '{temp}', label: 'Current Temp', category: 'Weather' },
  { token: '{thi}', label: 'Today\'s High Temp', category: 'Weather' },
  { token: '{tlo}', label: 'Today\' Low Temp', category: 'Weather' },
  { token: '{cond}', label: 'Condition', category: 'Weather' },
  { token: '{cond_day}', label: 'Today\'s Forecast Condition', category: 'Weather' },
  { token: '{hum}', label: 'Current Humidity', category: 'Weather' },
  { token: '{wind}', label: 'Current Wind', category: 'Weather' },
  { token: '{wind_unit}', label: 'Wind Unit', category: 'Weather' },
  { token: '{wind_dir}', label: 'Current Wind Dir.', category: 'Weather' },
  { token: '{uv}', label: 'UV Index', category: 'Weather' },
  { token: '{rain}', label: 'Rain (Amount)', category: 'Weather' },
  { token: '{pop}', label: 'Rain (Probability)', category: 'Weather' },
  { token: '{dew}', label: 'Dew Point', category: 'Weather' },
  { token: '{temp_unit}', label: 'Temp Unit', category: 'Weather' },
];

export const ALT_TIMEZONE_WIDGET_IDS = ['alt_tz', 'alt_tz_label', 'alt_tz_time', 'alt_tz_day'];

export const ALT_TIMEZONE2_WIDGET_IDS = ['alt_tz2', 'alt_tz2_label', 'alt_tz2_time', 'alt_tz2_day'];

export const WEATHER_WIDGET_IDS = WIDGET_TOKENS.filter((token) => token.category === 'Weather').map(
  (token) => token.token,
);

const normalizeWidgetTokenId = (id: WidgetTokenId) =>
  id.startsWith('{') && id.endsWith('}') ? id : `{${id}}`;

export const containsWidgets = (
  widgetValues: Array<string | null | undefined>,
  tokenIds: WidgetTokenId[],
): boolean => {
  const tokens = tokenIds.map(normalizeWidgetTokenId);
  return widgetValues.some((value) => tokens.some((token) => value?.includes(token)));
};

const DISPLAYABLE_PLUGIN_SHAPES = new Set(['shortText', 'longText', 'numericValue', 'boolean']);
const HIDDEN_PLUGIN_CATEGORIES = new Set(['watch', 'preferences']);
const HIDDEN_PLUGIN_SOURCES = new Set(['phone/find_my_phone']);
const PLUGIN_TOKEN_RE = /\{p:([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)\.([a-zA-Z0-9_-]+)(?::([a-zA-Z0-9_-]+))?\}/g;

interface CuratedPluginPreset {
  value: string;
  label: string;
  category: string;
  requiredProperties: string[];
}

const CURATED_PLUGIN_PRESETS: CuratedPluginPreset[] = [
  {
    value: '{t:PHONE} {p:phone/phone_state.battery_level}',
    label: 'Phone Battery',
    category: 'Device',
    requiredProperties: ['phone/phone_state.battery_level'],
  },
  {
    value: '{p:calendar/event.starts_at} {p:calendar/event.name}',
    label: 'Next Calendar Event',
    category: 'Calendar',
    requiredProperties: ['calendar/event.starts_at', 'calendar/event.name'],
  },
  {
    value: '{p:music/track.title} - {p:music/track.artist}',
    label: 'Now Playing',
    category: 'Music',
    requiredProperties: ['music/track.title', 'music/track.artist'],
  },
  {
    value: '{t:NOTIF} {p:notifications/notification._count}',
    label: 'Notifications',
    category: 'Device',
    requiredProperties: ['notifications/notification.app'],
  },
  {
    value: '{p:muninn/stats.daysRemaining}',
    label: 'Battery Days Left (Muninn)',
    category: 'Third Party',
    requiredProperties: ['muninn/stats.daysRemaining'],
  },
];

const humanizeSlug = (slug: string): string =>
  slug
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[_-\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

const isDisplayableProperty = (shapes?: string[]): boolean => {
  if (!Array.isArray(shapes) || shapes.length === 0) return false;
  return shapes.some((shape) => DISPLAYABLE_PLUGIN_SHAPES.has(shape));
};

const getAvailablePluginPropertySet = (plugins: PluginSummary[]): Set<string> => {
  const available = new Set<string>();
  for (const plugin of plugins) {
    for (const source of plugin.sources ?? []) {
      const properties = source.properties ?? {};
      for (const item of source.items) {
        for (const [propName, shapes] of Object.entries(properties)) {
          if (isDisplayableProperty(shapes)) {
            available.add(`${source.category}/${item}.${propName}`);
          }
        }
      }
    }
  }
  return available;
};

export const getPluginWidgetTokens = (plugins: PluginSummary[]): WidgetToken[] => {
  const tokens: WidgetToken[] = [];
  const seen = new Set<string>();

  for (const plugin of plugins) {
    const sources = plugin.sources ?? [];
    for (const source of sources) {
      if (HIDDEN_PLUGIN_CATEGORIES.has(source.category)) continue;
      const properties = source.properties ?? {};
      const propEntries = Object.entries(properties).filter(([, shapes]) => isDisplayableProperty(shapes));
      if (propEntries.length === 0) continue;

      const categoryLabel = `Plugin: ${plugin.name || humanizeSlug(source.category)}`;
      const visibleItems = source.items.filter(
        (item) => !HIDDEN_PLUGIN_SOURCES.has(`${source.category}/${item}`),
      );
      if (visibleItems.length === 0) continue;
      const multiItem = visibleItems.length > 1;

      for (const item of visibleItems) {
        if (source.category === 'notifications' && item === 'notification') {
          const countToken = '{p:notifications/notification._count}';
          if (!seen.has(countToken)) {
            seen.add(countToken);
            tokens.push({ token: countToken, label: 'Count', category: categoryLabel, isPlugin: true });
          }
        }
        for (const [propName, shapes] of propEntries) {
          const token = `{p:${source.category}/${item}.${propName}}`;
          if (seen.has(token)) continue;
          seen.add(token);

          const propLabel = humanizeSlug(propName);
          const label = multiItem ? `${humanizeSlug(item)} · ${propLabel}` : propLabel;
          const hasNumericValue = Array.isArray(shapes) && shapes.includes('numericValue');
          tokens.push({ token, label, category: categoryLabel, isPlugin: true, hasNumericValue });

          if (hasNumericValue) {
            const valToken = `{p:${source.category}/${item}.${propName}:val}`;
            if (!seen.has(valToken)) {
              seen.add(valToken);
              tokens.push({
                token: valToken,
                label: `${label} (No Unit)`,
                category: categoryLabel,
                isPlugin: true,
                hasNumericValue: true,
              });
            }
          }
        }
      }
    }
  }

  return tokens;
};

export interface PendingPluginPermission {
  sourceKey: string;
  pluginName: string;
  missingPermissions: string[];
  widgetLabels: string[];
}

export const getPendingPluginPermissions = (
  slots: Array<{ slotLabel: string; value: string }>,
  plugins: PluginSummary[],
  pluginPermissions: Record<string, string>,
  options: WidgetOption[],
): PendingPluginPermission[] => {
  const sourceInfo = new Map<string, { pluginName: string; perms: string[] }>();

  for (const plugin of plugins) {
    for (const source of plugin.sources ?? []) {
      const perms = (source.callerPermissions ?? [])
        .map((p) => p?.name)
        .filter((name): name is string => Boolean(name));
      if (perms.length === 0) continue;

      for (const item of source.items) {
        const key = `${source.category}/${item}`;
        const existing = sourceInfo.get(key);
        if (!existing) {
          sourceInfo.set(key, {
            pluginName: plugin.name || humanizeSlug(source.category),
            perms: [...perms],
          });
        } else {
          for (const perm of perms) {
            if (!existing.perms.includes(perm)) existing.perms.push(perm);
          }
        }
      }
    }
  }

  const labelByValue = new Map<string, string>();
  for (const opt of options) {
    if (opt.value && opt.value !== '__custom__') {
      labelByValue.set(opt.value, opt.label);
    }
  }

  const pendingBySource = new Map<string, PendingPluginPermission>();

  for (const slot of slots) {
    if (!slot.value || !slot.value.includes('{p:')) continue;
    PLUGIN_TOKEN_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = PLUGIN_TOKEN_RE.exec(slot.value)) !== null) {
      const sourceKey = `${match[1]}/${match[2]}`;
      const info = sourceInfo.get(sourceKey);
      if (!info) continue;

      const missing = info.perms.filter((perm) => pluginPermissions[perm] !== 'granted');
      if (missing.length === 0) continue;

      const widgetLabel = labelByValue.get(slot.value) || slot.slotLabel;
      const existing = pendingBySource.get(sourceKey);
      if (!existing) {
        pendingBySource.set(sourceKey, {
          sourceKey,
          pluginName: info.pluginName,
          missingPermissions: missing,
          widgetLabels: [widgetLabel],
        });
      } else if (!existing.widgetLabels.includes(widgetLabel)) {
        existing.widgetLabels.push(widgetLabel);
      }
    }
  }

  return Array.from(pendingBySource.values());
};

/** The tokens the custom widget editor offers on this watch */
export const getWidgetTokens = (
  capabilities: Capabilities,
  plugins: PluginSummary[] = [],
): WidgetToken[] => [
  ...WIDGET_TOKENS.filter((token) => isAvailable(token, capabilities)),
  ...getPluginWidgetTokens(plugins),
];

export const getWidgetOptions = (
  lang: number,
  capabilities: Capabilities,
  isImperial: boolean = false,
  altLabel: string = 'TYO',
  altLabel2: string = 'UTC',
  plugins: PluginSummary[] = [],
): WidgetOption[] => {
  const builtIn = WIDGET_TEMPLATES.filter((t) => isAvailable(t, capabilities)).map((t) => {
    const preview =
      t.value && t.value !== '__custom__'
        ? renderPreview(t.value, lang, isImperial, altLabel, altLabel2)
        : '';
    return { value: t.value, label: t.label, preview, category: t.category };
  });

  const availableProps = getAvailablePluginPropertySet(plugins);
  const curatedPlugins = CURATED_PLUGIN_PRESETS.filter((preset) =>
    preset.requiredProperties.every((prop) => availableProps.has(prop)),
  ).map((preset) => ({
    value: preset.value,
    label: preset.label,
    preview: renderPreview(preset.value, lang, isImperial, altLabel, altLabel2),
    category: preset.category,
  }));

  return [...builtIn, ...curatedPlugins];
};

// Look up the rendered preview for a stored format string. Used by WatchPreview
// when the saved value matches a preset (or even if it doesn't — we just
// substitute tokens against the current language).
export const getPreviewForValue = (
  value: string | undefined,
  lang: number,
  isImperial: boolean = false,
  altLabel: string = 'TYO',
  altLabel2: string = 'UTC',
): string => {
  if (!value) return '';
  if (value === '__custom__') return '';
  return renderPreview(value, lang, isImperial, altLabel, altLabel2);
};
