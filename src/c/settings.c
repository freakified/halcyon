#include "settings.h"
#include "solarUtils.h"
#include "utils.h"
#include "widgets.h"
#include <pebble.h>

Settings globalSettings;

static ColorTheme s_current_theme;
static bool s_theme_initialized = false;

static void populateStoredSettingsExtra(StoredSettingsExtra *storedSettingsExtra) {
  strncpy(storedSettingsExtra->altCityLabel, globalSettings.altCityLabel,
          ALT_CITY_LABEL_LEN);
  storedSettingsExtra->altCityLabel[ALT_CITY_LABEL_LEN - 1] = '\0';
  storedSettingsExtra->altCityUtcOffset = globalSettings.altCityUtcOffset;
  strncpy(storedSettingsExtra->altCity2Label, globalSettings.altCity2Label,
          ALT_CITY_LABEL_LEN);
  storedSettingsExtra->altCity2Label[ALT_CITY_LABEL_LEN - 1] = '\0';
  storedSettingsExtra->altCity2UtcOffset = globalSettings.altCity2UtcOffset;
  storedSettingsExtra->localUtcOffset = globalSettings.localUtcOffset;
  storedSettingsExtra->usePrimaryFontForAllWidgets =
      globalSettings.usePrimaryFontForAllWidgets;
  storedSettingsExtra->enableStatusBar = globalSettings.enableStatusBar;
  storedSettingsExtra->statusShowConnection =
      globalSettings.statusShowConnection;
}

void Settings_init() { Settings_loadFromStorage(); }

void Settings_deinit() { Settings_saveToStorage(); }

void Settings_loadFromStorage() {
  // set all the defaults!
  // text colors
  globalSettings.timeColor = DEFAULT_TIME_COLOR;
  globalSettings.subtextPrimaryColor = DEFAULT_SUBTEXT_PRIMARY_COLOR;
  globalSettings.subtextSecondaryColor = DEFAULT_SUBTEXT_SECONDARY_COLOR;

  // decoration colors
  globalSettings.bgColor = DEFAULT_BG_COLOR;
  globalSettings.pipColorPrimary = DEFAULT_PIP_COLOR_PRIMARY;
  globalSettings.pipColorSecondary = DEFAULT_PIP_COLOR_SECONDARY;
  globalSettings.ringStrokeColor = DEFAULT_RING_STROKE_COLOR;
  globalSettings.ringNightColor = DEFAULT_RING_NIGHT_COLOR;
  globalSettings.ringDayColor = DEFAULT_RING_DAY_COLOR;
  globalSettings.ringSunriseColor = DEFAULT_RING_SUNRISE_COLOR;
  globalSettings.ringSunsetColor = DEFAULT_RING_SUNSET_COLOR;
  globalSettings.sunStrokeColor = DEFAULT_SUN_STROKE_COLOR;
  globalSettings.sunFillColor = DEFAULT_SUN_FILL_COLOR;

  // night theme colors
  globalSettings.nightTimeColor = DEFAULT_NIGHT_TIME_COLOR;
  globalSettings.nightSubtextPrimaryColor = DEFAULT_NIGHT_SUBTEXT_PRIMARY_COLOR;
  globalSettings.nightSubtextSecondaryColor =
      DEFAULT_NIGHT_SUBTEXT_SECONDARY_COLOR;
  globalSettings.nightBgColor = DEFAULT_NIGHT_BG_COLOR;
  globalSettings.nightPipColorPrimary = DEFAULT_NIGHT_PIP_COLOR_PRIMARY;
  globalSettings.nightPipColorSecondary = DEFAULT_NIGHT_PIP_COLOR_SECONDARY;
  globalSettings.nightRingStrokeColor = DEFAULT_NIGHT_RING_STROKE_COLOR;
  globalSettings.nightRingNightColor = DEFAULT_NIGHT_RING_NIGHT_COLOR;
  globalSettings.nightRingDayColor = DEFAULT_NIGHT_RING_DAY_COLOR;
  globalSettings.nightRingSunriseColor = DEFAULT_NIGHT_RING_SUNRISE_COLOR;
  globalSettings.nightRingSunsetColor = DEFAULT_NIGHT_RING_SUNSET_COLOR;
  globalSettings.nightSunStrokeColor = DEFAULT_NIGHT_SUN_STROKE_COLOR;
  globalSettings.nightSunFillColor = DEFAULT_NIGHT_SUN_FILL_COLOR;

  // various appearance settings
  globalSettings.useNightTheme = true;
  globalSettings.widgetFontSize = FONT_SIZE_STANDARD;
  globalSettings.showLeadingZero = false;
  globalSettings.pipVisibility = PIP_SHOW_ALL;
  globalSettings.tempUnit = TEMP_UNIT_CELSIUS;
  globalSettings.language = 0;

  // widget slot defaults
  // Weather-dependent slots use placeholders until JS sends real data.
  // This prevents raw tokens like "{temp}°" from flashing on first run.
  strncpy(globalSettings.widgetUpperSecondary, "--° (--° / --°)",
          WIDGET_TEXT_LEN);
  strncpy(globalSettings.widgetUpperPrimary, "--", WIDGET_TEXT_LEN);
  // Lower-primary defaults to the {local_date} super-token; widgets.c expands
  // it at render time using the active language's idiomatic format.
  strncpy(globalSettings.widgetLowerPrimary, "{local_date}", WIDGET_TEXT_LEN);
#if defined(PBL_HEALTH)
  strncpy(globalSettings.widgetLowerSecondary, "{steps} {t:STEPS}",
          WIDGET_TEXT_LEN);
#else
  strncpy(globalSettings.widgetLowerSecondary, "{t:BATTERY} {batt}%",
          WIDGET_TEXT_LEN);
#endif
  strncpy(globalSettings.altCityLabel, "TYO", ALT_CITY_LABEL_LEN);
  globalSettings.altCityLabel[ALT_CITY_LABEL_LEN - 1] = '\0';
  globalSettings.altCityUtcOffset = 540;
  strncpy(globalSettings.altCity2Label, "UTC", ALT_CITY_LABEL_LEN);
  globalSettings.altCity2Label[ALT_CITY_LABEL_LEN - 1] = '\0';
  globalSettings.altCity2UtcOffset = 0;
  globalSettings.localUtcOffset = 0;
  globalSettings.usePrimaryFontForAllWidgets = true;
  globalSettings.enableStatusBar = true;
  globalSettings.statusShowConnection = false;

  if (persist_exists(SETTINGS_PERSIST_KEY)) {
    const int stored_size = persist_get_size(SETTINGS_PERSIST_KEY);
    if (stored_size > 0) {
      // Settings storage is append-only: defaults above cover fields that did
      // not exist in older persisted blobs.
      const int read_size = stored_size < (int)sizeof(StoredSettings)
                                ? stored_size
                                : (int)sizeof(StoredSettings);
      persist_read_data(SETTINGS_PERSIST_KEY, &globalSettings, read_size);
    }
  }

  if (persist_exists(SETTINGS_EXTRA_PERSIST_KEY)) {
    const int stored_size = persist_get_size(SETTINGS_EXTRA_PERSIST_KEY);
    if (stored_size > 0) {
      StoredSettingsExtra storedSettingsExtra;
      memset(&storedSettingsExtra, 0, sizeof(StoredSettingsExtra));
      populateStoredSettingsExtra(&storedSettingsExtra);
      const int read_size = stored_size < (int)sizeof(StoredSettingsExtra)
                                ? stored_size
                                : (int)sizeof(StoredSettingsExtra);
      persist_read_data(SETTINGS_EXTRA_PERSIST_KEY, &storedSettingsExtra,
                        read_size);

      strncpy(globalSettings.altCityLabel, storedSettingsExtra.altCityLabel,
              ALT_CITY_LABEL_LEN);
      globalSettings.altCityLabel[ALT_CITY_LABEL_LEN - 1] = '\0';
      globalSettings.altCityUtcOffset = storedSettingsExtra.altCityUtcOffset;
      strncpy(globalSettings.altCity2Label, storedSettingsExtra.altCity2Label,
              ALT_CITY_LABEL_LEN);
      globalSettings.altCity2Label[ALT_CITY_LABEL_LEN - 1] = '\0';
      globalSettings.altCity2UtcOffset = storedSettingsExtra.altCity2UtcOffset;
      globalSettings.localUtcOffset = storedSettingsExtra.localUtcOffset;
      globalSettings.usePrimaryFontForAllWidgets =
          storedSettingsExtra.usePrimaryFontForAllWidgets;
      globalSettings.enableStatusBar = storedSettingsExtra.enableStatusBar;
      globalSettings.statusShowConnection =
          storedSettingsExtra.statusShowConnection;
    }
  }

  Settings_updateDynamicSettings();
}

void Settings_saveToStorage() {
  Settings_updateDynamicSettings();

  StoredSettings storedSettings;
  memcpy(&storedSettings, &globalSettings, sizeof(StoredSettings));
  bool write_main = true;
  if (persist_exists(SETTINGS_PERSIST_KEY) &&
      persist_get_size(SETTINGS_PERSIST_KEY) == (int)sizeof(StoredSettings)) {
    StoredSettings existing;
    persist_read_data(SETTINGS_PERSIST_KEY, &existing, sizeof(StoredSettings));
    write_main = (memcmp(&storedSettings, &existing, sizeof(StoredSettings)) != 0);
  }
  if (write_main) {
    persist_write_data(SETTINGS_PERSIST_KEY, &storedSettings,
                       sizeof(StoredSettings));
  }

  StoredSettingsExtra storedSettingsExtra;
  memset(&storedSettingsExtra, 0, sizeof(StoredSettingsExtra));
  populateStoredSettingsExtra(&storedSettingsExtra);
  bool write_extra = true;
  if (persist_exists(SETTINGS_EXTRA_PERSIST_KEY) &&
      persist_get_size(SETTINGS_EXTRA_PERSIST_KEY) ==
          (int)sizeof(StoredSettingsExtra)) {
    StoredSettingsExtra existingExtra;
    persist_read_data(SETTINGS_EXTRA_PERSIST_KEY, &existingExtra,
                      sizeof(StoredSettingsExtra));
    write_extra = (memcmp(&storedSettingsExtra, &existingExtra,
                          sizeof(StoredSettingsExtra)) != 0);
  }
  if (write_extra) {
    persist_write_data(SETTINGS_EXTRA_PERSIST_KEY, &storedSettingsExtra,
                       sizeof(StoredSettingsExtra));
  }

  if (!persist_exists(SETTINGS_VERSION_PERSIST_KEY) ||
      persist_read_int(SETTINGS_VERSION_PERSIST_KEY) !=
          CURRENT_SETTINGS_VERSION) {
    persist_write_int(SETTINGS_VERSION_PERSIST_KEY, CURRENT_SETTINGS_VERSION);
  }
}

static int16_t get_local_utc_offset(void) {
  time_t now = time(NULL);
  struct tm local_time = *localtime(&now);
  struct tm utc_time = *gmtime(&now);

  int day_delta = local_time.tm_yday - utc_time.tm_yday;
  if (local_time.tm_year > utc_time.tm_year) {
    day_delta = 1;
  } else if (local_time.tm_year < utc_time.tm_year) {
    day_delta = -1;
  } else if (day_delta > 1) {
    day_delta = -1;
  } else if (day_delta < -1) {
    day_delta = 1;
  }

  return (int16_t)((day_delta * 24 + local_time.tm_hour - utc_time.tm_hour) *
                       60 +
                   local_time.tm_min - utc_time.tm_min);
}

void Settings_updateDynamicSettings() {
  globalSettings.localUtcOffset = get_local_utc_offset();
}

void Settings_updateTheme(int currentMinutes) {
  bool useNight = globalSettings.useNightTheme && isNightTime(currentMinutes);

  if (useNight) {
    s_current_theme.timeColor = globalSettings.nightTimeColor;
    s_current_theme.subtextPrimaryColor =
        globalSettings.nightSubtextPrimaryColor;
    s_current_theme.subtextSecondaryColor =
        globalSettings.nightSubtextSecondaryColor;
    s_current_theme.bgColor = globalSettings.nightBgColor;
    s_current_theme.pipColorPrimary = globalSettings.nightPipColorPrimary;
    s_current_theme.pipColorSecondary = globalSettings.nightPipColorSecondary;
    s_current_theme.ringStrokeColor = globalSettings.nightRingStrokeColor;
    s_current_theme.ringNightColor = globalSettings.nightRingNightColor;
    s_current_theme.ringDayColor = globalSettings.nightRingDayColor;
    s_current_theme.ringSunriseColor = globalSettings.nightRingSunriseColor;
    s_current_theme.ringSunsetColor = globalSettings.nightRingSunsetColor;
    s_current_theme.sunStrokeColor = globalSettings.nightSunStrokeColor;
    s_current_theme.sunFillColor = globalSettings.nightSunFillColor;
  } else {
    s_current_theme.timeColor = globalSettings.timeColor;
    s_current_theme.subtextPrimaryColor = globalSettings.subtextPrimaryColor;
    s_current_theme.subtextSecondaryColor =
        globalSettings.subtextSecondaryColor;
    s_current_theme.bgColor = globalSettings.bgColor;
    s_current_theme.pipColorPrimary = globalSettings.pipColorPrimary;
    s_current_theme.pipColorSecondary = globalSettings.pipColorSecondary;
    s_current_theme.ringStrokeColor = globalSettings.ringStrokeColor;
    s_current_theme.ringNightColor = globalSettings.ringNightColor;
    s_current_theme.ringDayColor = globalSettings.ringDayColor;
    s_current_theme.ringSunriseColor = globalSettings.ringSunriseColor;
    s_current_theme.ringSunsetColor = globalSettings.ringSunsetColor;
    s_current_theme.sunStrokeColor = globalSettings.sunStrokeColor;
    s_current_theme.sunFillColor = globalSettings.sunFillColor;
  }

  s_theme_initialized = true;
}

ColorTheme getCurrentColorTheme() {
  if (!s_theme_initialized) {
    struct tm *timeInfo = getCurrentTime();
    Settings_updateTheme(timeInfo->tm_hour * 60 + timeInfo->tm_min);
  }
  return s_current_theme;
}
