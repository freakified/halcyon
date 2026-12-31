import React from 'react';
import { useConfig, useCapabilities, resolveIsImperial } from '../context/PebbleConfigContext';
import { SolarInfo } from '../context/types';
import {
  Page,
  Section,
  Toggle,
  ColorPicker,
  Select,
  ThemePicker,
  SelectCards,
  CustomThemePanel,
  WidgetSelector,
  DonationLink,
  AltTimezoneSection,
  LocationSection,
  PermissionBanners,
  PermissionBannerItem,
  Icon,
  ICONS,
} from '../components';
import { useSavedThemes } from '../hooks/useSavedThemes';
import customWidgetsIconUrl from '../assets/custom-widgets-icon.svg';
import { DAY_COLOR_THEMES, NIGHT_COLOR_THEMES, WIDGET_THEMES } from '../utils/themeKinds';
import {
  ALT_TIMEZONE_WIDGET_IDS,
  ALT_TIMEZONE2_WIDGET_IDS,
  WEATHER_WIDGET_IDS,
  containsWidgets,
  getPendingPluginPermissions,
  getWidgetOptions,
} from '../data/widgetTypes';

const formatWidgetList = (labels: string[]): string => {
  if (labels.length <= 1) return labels[0] || 'this widget';
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`;
};

const getCurrentMinutes = (): number => {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
};

// Mirrors isNightTime() in src/c/solarUtils.c
const isNightTime = (currentMinutes: number, solar: SolarInfo): boolean =>
  currentMinutes >= solar.sunsetMinute || currentMinutes < solar.sunriseMinute;

const formatSolarTime = (minutes: number, is24h: boolean): string => {
  const normalized = ((Math.floor(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  const mm = m < 10 ? `0${m}` : String(m);
  if (is24h) {
    return `${String(h).padStart(2, '0')}:${mm}`;
  }
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${mm} ${ampm}`;
};

export const SettingsPage: React.FC = () => {
  const {
    settings,
    updateSetting,
    plugins,
    pluginPermissions,
    appPermissions,
    preferredTempUnit,
    solar,
    is24h,
    isHydrating,
    connectionError,
  } = useConfig();
  const capabilities = useCapabilities();
  const useGps = !!settings.SETTING_USE_GPS_LOCATION;
  const locationPerm = appPermissions.Location;
  const showLocationPermissionWarning =
    useGps && (locationPerm === 'prompt' || locationPerm === 'denied');
  const weatherInternetPerm = appPermissions['Internet/api.open-meteo.com'];
  const showWeatherPermissionWarning =
    weatherInternetPerm === 'prompt' || weatherInternetPerm === 'denied';
  const widgetValues = [
    settings.SETTING_WIDGET_UPPER_SECONDARY,
    settings.SETTING_WIDGET_UPPER_PRIMARY,
    settings.SETTING_WIDGET_LOWER_PRIMARY,
    settings.SETTING_WIDGET_LOWER_SECONDARY,
  ];
  const altWidgetSelected = containsWidgets(widgetValues, ALT_TIMEZONE_WIDGET_IDS);
  const alt2WidgetSelected = containsWidgets(widgetValues, ALT_TIMEZONE2_WIDGET_IDS);
  const weatherWidgetSelected = containsWidgets(widgetValues, WEATHER_WIDGET_IDS);

  const pendingPluginPermissions = React.useMemo(() => {
    if (plugins.length === 0) return [];
    const lang = Number(settings.SETTING_LANGUAGE) || 0;
    const isImperial = resolveIsImperial(settings.SETTING_TEMP_UNIT, preferredTempUnit);
    const altLabel = String(settings.SETTING_ALT_LABEL || 'TYO');
    const altLabel2 = String(settings.SETTING_ALT_LABEL2 || 'UTC');
    const options = getWidgetOptions(lang, capabilities, isImperial, altLabel, altLabel2, plugins);
    const activeSlots = [
      { slotLabel: 'Upper text 2', value: String(settings.SETTING_WIDGET_UPPER_SECONDARY ?? '') },
      { slotLabel: 'Upper text 1', value: String(settings.SETTING_WIDGET_UPPER_PRIMARY ?? '') },
      { slotLabel: 'Lower text 1', value: String(settings.SETTING_WIDGET_LOWER_PRIMARY ?? '') },
      { slotLabel: 'Lower text 2', value: String(settings.SETTING_WIDGET_LOWER_SECONDARY ?? '') },
    ];
    return getPendingPluginPermissions(activeSlots, plugins, pluginPermissions, options);
  }, [
    capabilities,
    pluginPermissions,
    plugins,
    preferredTempUnit,
    settings.SETTING_ALT_LABEL,
    settings.SETTING_ALT_LABEL2,
    settings.SETTING_LANGUAGE,
    settings.SETTING_TEMP_UNIT,
    settings.SETTING_WIDGET_LOWER_PRIMARY,
    settings.SETTING_WIDGET_LOWER_SECONDARY,
    settings.SETTING_WIDGET_UPPER_PRIMARY,
    settings.SETTING_WIDGET_UPPER_SECONDARY,
  ]);

  const permissionBanners = React.useMemo<PermissionBannerItem[]>(() => {
    const shieldIcon = (
      <span className="halite-inline-icon" aria-label="shield icon">
        <Icon path={ICONS.SHIELD} />
      </span>
    );
    const items: PermissionBannerItem[] = [];
    if (showLocationPermissionWarning) {
      items.push({
        key: 'location',
        title: 'Location permission needed.',
        description: (
          <>
            Needed for {weatherWidgetSelected ? 'weather and sunrise/sunset' : 'sunrise and sunset'}{' '}
            times. Tap the {shieldIcon} at the top of the screen to enable it, or switch to manual
            location.
          </>
        ),
      });
    }
    if (weatherWidgetSelected && showWeatherPermissionWarning) {
      items.push({
        key: 'weather-internet',
        title: 'Internet access permission needed.',
        description: (
          <>
            Tap the {shieldIcon} at the top of the screen to enable access to api.open-meteo.com in
            order to fetch weather data, or disable weather widgets.
          </>
        ),
      });
    }
    for (const item of pendingPluginPermissions) {
      items.push({
        key: `plugin-${item.sourceKey}`,
        title: `${item.pluginName} permission needed.`,
        description: (
          <>
            Needed for {formatWidgetList(item.widgetLabels)}. Tap the {shieldIcon} at the top of the
            screen to enable it.
          </>
        ),
      });
    }
    return items;
  }, [
    pendingPluginPermissions,
    showLocationPermissionWarning,
    showWeatherPermissionWarning,
    weatherWidgetSelected,
  ]);

  const activeThemes = React.useMemo(() => DAY_COLOR_THEMES.presets(capabilities), [capabilities]);

  const activeNightThemes = React.useMemo(
    () => NIGHT_COLOR_THEMES.presets(capabilities),
    [capabilities],
  );

  const widgetThemes = React.useMemo(() => WIDGET_THEMES.presets(capabilities), [capabilities]);

  const daySavedThemes = useSavedThemes(DAY_COLOR_THEMES);
  const nightSavedThemes = useSavedThemes(NIGHT_COLOR_THEMES);
  const savedWidgetThemes = useSavedThemes(WIDGET_THEMES);

  const getDaySavedTheme = () =>
    daySavedThemes.savedThemes.find((t) => t.id === settings.SETTING_THEME);

  const getNightSavedTheme = () =>
    nightSavedThemes.savedThemes.find((t) => t.id === settings.SETTING_NIGHT_THEME);

  const getSavedWidgetTheme = () =>
    savedWidgetThemes.savedThemes.find((t) => t.id === settings.SETTING_WIDGET_THEME);

  const [nowMinutes, setNowMinutes] = React.useState<number>(getCurrentMinutes);
  React.useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMinutes(getCurrentMinutes());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const nightThemeEnabled = settings.SETTING_USE_NIGHT_THEME === 1;
  const isCurrentlyNight = solar !== null && isNightTime(nowMinutes, solar);

  // Lock the day/night section order once initial state has loaded so toggling
  // night theme doesn't jump the layout under the user's finger.
  const lockedNightFirstRef = React.useRef<boolean | null>(null);
  if (!isHydrating && connectionError !== 'load' && lockedNightFirstRef.current === null) {
    lockedNightFirstRef.current = nightThemeEnabled && isCurrentlyNight;
  }
  const nightFirst = lockedNightFirstRef.current ?? false;

  const dayActiveBadge =
    nightThemeEnabled && solar && !isCurrentlyNight
      ? `Active until ${formatSolarTime(solar.sunsetMinute, is24h)}`
      : undefined;
  const nightActiveBadge =
    nightThemeEnabled && solar && isCurrentlyNight
      ? `Active until ${formatSolarTime(solar.sunriseMinute, is24h)}`
      : undefined;

  const dayThemeSection = (
    <Section
      key="day-theme"
      title={nightThemeEnabled ? 'Day Theme' : 'Theme'}
      badge={dayActiveBadge}
    >
      <ThemePicker
        messageKey="SETTING_THEME"
        themes={activeThemes}
        savedThemes={daySavedThemes.savedThemes}
        label="Theme preset"
      />
      <CustomThemePanel
        themeId={settings.SETTING_THEME}
        savedTheme={getDaySavedTheme()}
        onSave={daySavedThemes.saveTheme}
        onDelete={daySavedThemes.deleteTheme}
        onImport={daySavedThemes.importTheme}
        onExport={daySavedThemes.exportTheme}
        onSelectTheme={(id) => updateSetting('SETTING_THEME', id)}
        importTitle={DAY_COLOR_THEMES.importTitle}
      />
      {settings.SETTING_THEME === 'custom' && (
        <>
          <ColorPicker label="Time color" messageKey="SETTING_TIME_COLOR" bwAllowGrey={false} />
          <ColorPicker
            label="Widget text color (primary)"
            messageKey="SETTING_SUBTEXT_PRIMARY_COLOR"
            bwAllowGrey={false}
          />
          <ColorPicker
            label="Widget text color (secondary)"
            messageKey="SETTING_SUBTEXT_SECONDARY_COLOR"
            bwAllowGrey={false}
          />
          <ColorPicker label="Background color" messageKey="SETTING_BG_COLOR" />
          <ColorPicker label="Ring day section color" messageKey="SETTING_RING_DAY_COLOR" />
          <ColorPicker
            label="Ring sunrise section color"
            messageKey="SETTING_RING_SUNRISE_COLOR"
          />
          <ColorPicker label="Ring sunset section color" messageKey="SETTING_RING_SUNSET_COLOR" />
          <ColorPicker label="Ring night section color" messageKey="SETTING_RING_NIGHT_COLOR" />
          <ColorPicker
            label="Dial marker color (primary)"
            messageKey="SETTING_PIP_COLOR_PRIMARY"
          />
          <ColorPicker
            label="Dial marker color (secondary)"
            messageKey="SETTING_PIP_COLOR_SECONDARY"
          />
          <ColorPicker
            label="Ring outline color"
            messageKey="SETTING_RING_STROKE_COLOR"
            bwAllowGrey={false}
          />
          <ColorPicker
            label="Sun outline color"
            messageKey="SETTING_SUN_STROKE_COLOR"
            bwAllowGrey={false}
          />
          <ColorPicker label="Sun fill color" messageKey="SETTING_SUN_FILL_COLOR" />
        </>
      )}
    </Section>
  );

  const nightThemeSection = (
    <Section key="night-theme" title="Night Theme" badge={nightActiveBadge}>
      <Toggle
        label="Enable night theme"
        description="If enabled, the selected color scheme will be shown after sunset."
        messageKey="SETTING_USE_NIGHT_THEME"
      />
      {nightThemeEnabled && (
        <>
          <ThemePicker
            messageKey="SETTING_NIGHT_THEME"
            label="Night theme preset"
            themes={activeNightThemes}
            watchPreviewProps={{ isNight: true }}
            savedThemes={nightSavedThemes.savedThemes}
          />
          <CustomThemePanel
            themeId={settings.SETTING_NIGHT_THEME}
            savedTheme={getNightSavedTheme()}
            watchPreviewProps={{ isNight: true }}
            onSave={nightSavedThemes.saveTheme}
            onDelete={nightSavedThemes.deleteTheme}
            onImport={nightSavedThemes.importTheme}
            onExport={nightSavedThemes.exportTheme}
            onSelectTheme={(id) => updateSetting('SETTING_NIGHT_THEME', id)}
            importTitle={NIGHT_COLOR_THEMES.importTitle}
          />
          {settings.SETTING_NIGHT_THEME === 'custom' && (
            <>
              <ColorPicker
                label="Time color"
                messageKey="SETTING_NIGHT_TIME_COLOR"
                bwAllowGrey={false}
              />
              <ColorPicker
                label="Widget text color (primary)"
                messageKey="SETTING_NIGHT_SUBTEXT_PRIMARY_COLOR"
                bwAllowGrey={false}
              />
              <ColorPicker
                label="Widget text color (secondary)"
                messageKey="SETTING_NIGHT_SUBTEXT_SECONDARY_COLOR"
                bwAllowGrey={false}
              />
              <ColorPicker label="Background color" messageKey="SETTING_NIGHT_BG_COLOR" />
              <ColorPicker
                label="Ring day section color"
                messageKey="SETTING_NIGHT_RING_DAY_COLOR"
              />
              <ColorPicker
                label="Ring sunrise section color"
                messageKey="SETTING_NIGHT_RING_SUNRISE_COLOR"
              />
              <ColorPicker
                label="Ring sunset section color"
                messageKey="SETTING_NIGHT_RING_SUNSET_COLOR"
              />
              <ColorPicker
                label="Ring night section color"
                messageKey="SETTING_NIGHT_RING_NIGHT_COLOR"
              />
              <ColorPicker
                label="Dial marker color (primary)"
                messageKey="SETTING_NIGHT_PIP_COLOR_PRIMARY"
                bwAllowGrey={false}
              />
              <ColorPicker
                label="Dial marker color (secondary)"
                messageKey="SETTING_NIGHT_PIP_COLOR_SECONDARY"
                bwAllowGrey={false}
              />
              <ColorPicker
                label="Ring outline color"
                messageKey="SETTING_NIGHT_RING_STROKE_COLOR"
                bwAllowGrey={false}
              />
              <ColorPicker
                label="Sun outline color"
                messageKey="SETTING_NIGHT_SUN_STROKE_COLOR"
                bwAllowGrey={false}
              />
              <ColorPicker label="Sun fill color" messageKey="SETTING_NIGHT_SUN_FILL_COLOR" />
            </>
          )}
        </>
      )}
    </Section>
  );

  return (
    <Page>
      <PermissionBanners items={permissionBanners} />

      {nightFirst ? (
        <>
          {nightThemeSection}
          {dayThemeSection}
        </>
      ) : (
        <>
          {dayThemeSection}
          {nightThemeSection}
        </>
      )}

      <Section id="section-widgets" title="Widgets">
        <ThemePicker
          messageKey="SETTING_WIDGET_THEME"
          themes={widgetThemes}
          savedThemes={savedWidgetThemes.savedThemes}
          label="Widget preset"
          customIcon={customWidgetsIconUrl}
        />
        <CustomThemePanel
          themeId={settings.SETTING_WIDGET_THEME}
          savedTheme={getSavedWidgetTheme()}
          onSave={savedWidgetThemes.saveTheme}
          onDelete={savedWidgetThemes.deleteTheme}
          onImport={savedWidgetThemes.importTheme}
          onExport={savedWidgetThemes.exportTheme}
          onSelectTheme={(id) => updateSetting('SETTING_WIDGET_THEME', id)}
          importTitle={WIDGET_THEMES.importTitle}
          customizeIcon={ICONS.EDIT}
        />
        {/* the panel above already previews the live widgets */}
        {settings.SETTING_WIDGET_THEME === 'custom' && <WidgetSelector showPreview={false} />}
        <div className="halite-info-text">
          <span className="halite-info-icon" aria-hidden="true">
            <Icon path={ICONS.INFO} />
          </span>
          <div className="halite-info-content">
            Widget themes are still a work in progress! If you can think of a good one, please send
            it along via the <strong>contact developer</strong> option in the Pebble app!
          </div>
        </div>
      </Section>

      {altWidgetSelected && (
        <AltTimezoneSection
          title="Alternate Time Zone 1"
          zoneKey="SETTING_ALT_ZONE"
          cityKey="SETTING_ALT_CITY"
          labelKey="SETTING_ALT_LABEL"
        />
      )}

      {alt2WidgetSelected && (
        <AltTimezoneSection
          title="Alternate Time Zone 2"
          zoneKey="SETTING_ALT_ZONE2"
          cityKey="SETTING_ALT_CITY2"
          labelKey="SETTING_ALT_LABEL2"
        />
      )}

      <LocationSection />

      {weatherWidgetSelected && (
        <Section id="section-weather" title="Weather">
          <Select
            label="Weather Units"
            messageKey="SETTING_TEMP_UNIT"
            options={[
              {
                label: 'Auto',
                value: 2,
              },
              { label: 'Metric (Celsius, KM/H)', value: 0 },
              { label: 'Imperial (Fahrenheit, MPH)', value: 1 },
            ]}
          />
        </Section>
      )}

      <Section title="Text">
        <SelectCards
          label="Font size"
          messageKey="SETTING_USE_LARGE_FONTS"
          options={[
            { label: 'Compact', value: 2 },
            { label: 'Standard', value: 0 },
            { label: 'Large', value: 1 },
          ]}
          optionSettings={{
            '2': { SETTING_USE_LARGE_FONTS: 2 },
            '0': { SETTING_USE_LARGE_FONTS: 0 },
            '1': { SETTING_USE_LARGE_FONTS: 1 },
          }}
        />
        {(Number(settings.SETTING_USE_LARGE_FONTS) !== 2 ||
          capabilities.DISPLAY_200x228 ||
          capabilities.DISPLAY_260x260_ROUND) && (
            <Toggle
              label="Use smaller font for outer widgets"
              description="Display the top and bottom widgets in a smaller font"
              messageKey="SETTING_USE_PRIMARY_WIDGET_FONT"
              invert
            />
          )}
      </Section>

      <Section title="Status Icon">
        <Toggle
          label="Show quiet time and watch disconnected status icon"
          description="Show a small icon at the top of the screen during Quiet Time or when your phone is disconnected"
          messageKey="SETTING_STATUS_BAR_ENABLED"
        />
        {!!settings.SETTING_STATUS_BAR_ENABLED && (
          <Toggle
            label="Always show connection status"
            description="Also show the icon while connected to your phone, not just when disconnected"
            messageKey="SETTING_STATUS_SHOW_CONNECTION"
          />
        )}
      </Section>

      <Section title="General">
        <Select
          label="Language"
          messageKey="SETTING_LANGUAGE"
          options={[
            { label: 'English (US)', value: 0 },
            { label: 'English (UK)', value: 37 },
            { label: 'Bahasa Indonesia', value: 30 },
            { label: 'Català', value: 15 },
            { label: 'Čeština', value: 7 },
            { label: 'Cymraeg', value: 32 },
            { label: 'Dansk', value: 21 },
            { label: 'Deutsch', value: 2 },
            { label: 'Eesti', value: 18 },
            { label: 'Español', value: 3 },
            { label: 'Euskara', value: 19 },
            { label: 'Français', value: 1 },
            { label: 'Gaeilge', value: 26 },
            { label: 'Galego', value: 33 },
            { label: 'Hrvatski', value: 25 },
            { label: 'Italiano', value: 4 },
            { label: 'Latviešu', value: 27 },
            { label: 'Lietuvių', value: 22 },
            { label: 'Magyar', value: 24 },
            { label: 'Nederlands', value: 5 },
            { label: 'Norsk', value: 16 },
            { label: 'Polski', value: 11 },
            { label: 'Português', value: 8 },
            { label: 'Română', value: 14 },
            { label: 'Srpski', value: 28 },
            { label: 'Slovenčina', value: 12 },
            { label: 'Slovenščina', value: 23 },
            { label: 'Suomi', value: 20 },
            { label: 'Svenska', value: 10 },
            { label: 'Tiếng Việt', value: 13 },
            { label: 'Türkçe', value: 6 },
            { label: 'Ελληνικά', value: 9, category: 'Requires language pack' },
            { label: 'Русский', value: 17, category: 'Requires language pack' },
            { label: 'Українська', value: 31, category: 'Requires language pack' },
            { label: 'עברית', value: 36, category: 'Requires language pack' },
            { label: '中文', value: 29, category: 'Requires language pack' },
            { label: '日本語', value: 34, category: 'Requires language pack' },
            { label: '한국어', value: 35, category: 'Requires language pack' },
          ]}
        />
        <Toggle
          label="Show leading zero"
          description="Display time as 09:30 instead of 9:30"
          messageKey="SETTING_SHOW_LEADING_ZERO"
        />
        <Select
          label="Dial Markings"
          messageKey="SETTING_PIP_VISIBILITY"
          options={[
            { label: 'All (Every Hour)', value: 0 },
            { label: 'Only major (Every 3 hours)', value: 1 },
            { label: 'None', value: 2 },
          ]}
        />
      </Section>
      <p className="halite-sync-note">
        <span className="halite-sync-note-icon" aria-hidden="true">
          <Icon path={ICONS.INFO} />
        </span>
        <span>Settings are automatically synced to your Pebble.</span>
      </p>
      <DonationLink />
    </Page>
  );
};
