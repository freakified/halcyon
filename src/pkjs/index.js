var SunCalc = require('./suncalc');
var Weather = require('./weather');
var Languages = require('./languages');
var Timezone = require('./timezone');
var LegacyCities = require('./legacy_cities');
var Plugins = require('./plugins');

// Cached data (in-memory; also persisted to localStorage)
var cachedWeather = null;
var cachedSolar = null;
var cachedSettings = null;

var TIME_FORMAT_STORAGE_KEY = 'halcyonIs24h';
var DONATION_DISMISSED_STORAGE_KEY = 'halcyonDonationDismissed';
var ALT_LABEL_MAX_LENGTH = 6;

// Settings only used by the phone; never sent to the watch.
var PHONE_ONLY_SETTING_KEYS = [
  'SETTING_ALT_ZONE', 'SETTING_ALT_LABEL',
  'SETTING_ALT_ZONE2', 'SETTING_ALT_LABEL2',
  'SETTING_USE_GPS_LOCATION', 'SETTING_MANUAL_LOCATION_NAME',
  'SETTING_MANUAL_LAT', 'SETTING_MANUAL_LNG'
];

function restoreIs24h() {
  try {
    return localStorage.getItem(TIME_FORMAT_STORAGE_KEY) === 'true';
  } catch (e) {
    return false;
  }
}

function saveIs24h(is24h) {
  try {
    localStorage.setItem(TIME_FORMAT_STORAGE_KEY, is24h ? 'true' : 'false');
  } catch (e) { }
}

function getDonationDismissed() {
  try {
    return localStorage.getItem(DONATION_DISMISSED_STORAGE_KEY) === 'true';
  } catch (e) {
    return false;
  }
}

function saveDonationDismissed() {
  try {
    localStorage.setItem(DONATION_DISMISSED_STORAGE_KEY, 'true');
  } catch (e) { }
}

// 24-hour preference from the watch. Restored before the first startup render,
// then refreshed from WATCH_IS_24H on each watch-initiated heartbeat.
var cachedIs24h = restoreIs24h();

// Default widget format strings — used when no settings have been configured yet
// so that JS can perform token substitution even on first run. The lower-primary
// uses the {local_date} super-token, which the watch expands per-language at
// render time.
var DEFAULT_WIDGETS = {
  'SETTING_WIDGET_UPPER_SECONDARY': '{temp}° ({thi}°/{tlo})°',
  'SETTING_WIDGET_UPPER_PRIMARY': '{cond}',
  'SETTING_WIDGET_LOWER_PRIMARY': '{local_date}',
  'SETTING_WIDGET_LOWER_SECONDARY': '{steps} {t:STEPS}'
};

var WIDGET_SLOT_KEYS = [
  'SETTING_WIDGET_UPPER_SECONDARY',
  'SETTING_WIDGET_UPPER_PRIMARY',
  'SETTING_WIDGET_LOWER_PRIMARY',
  'SETTING_WIDGET_LOWER_SECONDARY'
];

var WEATHER_WIDGET_TOKENS = [
  '{temp}', '{thi}', '{tlo}', '{cond}', '{cond_day}', '{hum}',
  '{wind}', '{uv}', '{rain}', '{pop}', '{dew}', '{temp_unit}',
  '{wind_unit}', '{wind_dir}'
];

function getDefaultWidgets() {
  var defaults = {};
  Object.keys(DEFAULT_WIDGETS).forEach(function (key) {
    defaults[key] = DEFAULT_WIDGETS[key];
  });

  var watchInfo = Pebble.getActiveWatchInfo && Pebble.getActiveWatchInfo();
  if (watchInfo && watchInfo.platform === 'aplite') {
    defaults.SETTING_WIDGET_LOWER_SECONDARY = '{t:BATTERY} {batt}%';
  }

  return defaults;
}

function getActiveWidgetFormats(settings) {
  var defaultWidgets = getDefaultWidgets();
  settings = settings || {};
  return WIDGET_SLOT_KEYS.map(function (key) {
    var fmt = settings[key];
    return (fmt === undefined || fmt === null) ? defaultWidgets[key] : fmt;
  });
}

var PLUGIN_SEND_DEBOUNCE_MS = 150;
var pluginSendTimer = null;

function schedulePluginSend() {
  if (pluginSendTimer) clearTimeout(pluginSendTimer);
  pluginSendTimer = setTimeout(function () {
    pluginSendTimer = null;
    sendDataToWatch();
  }, PLUGIN_SEND_DEBOUNCE_MS);
}

function syncPluginSubscriptions(settings) {
  Plugins.syncSubscriptions(getActiveWidgetFormats(settings), schedulePluginSend);
}

function settingsUseWeather(settings) {
  var defaultWidgets = getDefaultWidgets();
  settings = settings || {};

  return WIDGET_SLOT_KEYS.some(function (key) {
    var fmt = settings[key];
    if (fmt === undefined || fmt === null) {
      fmt = defaultWidgets[key];
    }
    if (!fmt) return false;

    return WEATHER_WIDGET_TOKENS.some(function (token) {
      return fmt.indexOf(token) !== -1;
    });
  });
}

// ---- Time helpers ----

function formatMinutes(minutes, use24h) {
  if (minutes < 0) return '--:--';
  var h = Math.floor(minutes / 60) % 24;
  var m = minutes % 60;
  if (use24h) {
    return h + ':' + (m < 10 ? '0' : '') + m;
  }
  var ampm = h >= 12 ? 'PM' : 'AM';
  var h12 = h % 12 || 12;
  return h12 + ':' + (m < 10 ? '0' : '') + m + ' ' + ampm;
}

function getNextSolarEvent(solar, use24h, labels) {
  if (!solar) {
    return {
      label: '--',
      time: '--:--',
      text: '-- --:--'
    };
  }

  var now = new Date();
  var currentMinute = now.getHours() * 60 + now.getMinutes();
  var sunriseDelta = (solar.sunriseMinute - currentMinute + 24 * 60) % (24 * 60);
  var sunsetDelta = (solar.sunsetMinute - currentMinute + 24 * 60) % (24 * 60);
  var isSunriseNext = sunriseDelta < sunsetDelta;
  var label = isSunriseNext ? (labels.RISE || 'RISE') : (labels.SET || 'SET');
  var time = formatMinutes(isSunriseNext ? solar.sunriseMinute : solar.sunsetMinute, use24h);

  return {
    label: label,
    time: time,
    text: label + ' ' + time
  };
}

// ---- Alternate time zones ----
//
// The phone owns the zone choice: any IANA zone id, e.g. "America/New_York".
// The watch only ever sees a label and the zone's *current* UTC offset, so
// recomputing the offset every time we talk to the watch is what keeps it
// correct across DST changes.

// the label a zone gets until the user types their own: the first three
// letters of its city ("America/New_York" -> "NEW"). Must match
// defaultAltLabel() in config-page/src/data/timeZones.ts.
function defaultAltLabel(zone) {
  return zone.split('/').pop().replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
}

// Converts settings saved before zones replaced cities. Returns true if
// anything changed.
function migrateAltZones(settings) {
  var changed = LegacyCities.migrate(settings, 'SETTING_ALT_CITY', 'SETTING_ALT_ZONE', 'SETTING_ALT_LABEL');
  return LegacyCities.migrate(settings, 'SETTING_ALT_CITY2', 'SETTING_ALT_ZONE2', 'SETTING_ALT_LABEL2') || changed;
}

function applyAltZoneMessage(msg, settings, zoneKey, labelKey, messageLabelKey, messageOffsetKey) {
  // No zone saved (never configured, or settings lost with the phone): send
  // nothing, and the watch keeps the label and offset it already has.
  var zone = settings[zoneKey];
  if (!zone) return;

  var label = settings[labelKey] || defaultAltLabel(zone);
  msg[messageLabelKey] = String(label).toUpperCase().slice(0, ALT_LABEL_MAX_LENGTH);

  // Without Intl (the emulator) the offset is left out, and the watch keeps
  // whichever one it last had.
  var offset = Timezone.offsetMinutes(zone, new Date());
  if (offset !== null) {
    msg[messageOffsetKey] = offset;
  }
}

// ---- Pass 1: token substitution ----

/**
 * Given a format string like "{temp}° {cond} · {sunrise}", replaces all
 * JS-side tokens with their current values and returns the result.
 * Unknown tokens (e.g. {date}, {steps}) are left untouched for the C side.
 */
function applyJsTokens(formatStr, weather, solar, isImperial, use24h, lang) {
  if (!formatStr) return formatStr;

  var L = Languages.getLang(lang);

  var result = formatStr;

  // Solar tokens
  if (solar) {
    var nextSolar = getNextSolarEvent(solar, use24h, L.labels);
    result = result.replace('{sunrise}', formatMinutes(solar.sunriseMinute, use24h));
    result = result.replace('{sunset}', formatMinutes(solar.sunsetMinute, use24h));
    result = result.replace('{next_solar}', nextSolar.text);
    result = result.replace('{next_solar_label}', nextSolar.label);
    result = result.replace('{next_solar_time}', nextSolar.time);
  } else {
    var nextSolarPlaceholder = getNextSolarEvent(null, use24h, L.labels);
    result = result.replace('{sunrise}', '--:--');
    result = result.replace('{sunset}', '--:--');
    result = result.replace('{next_solar}', nextSolarPlaceholder.text);
    result = result.replace('{next_solar_label}', nextSolarPlaceholder.label);
    result = result.replace('{next_solar_time}', nextSolarPlaceholder.time);
  }

  // Weather tokens
  if (weather) {
    var temp = isImperial ? Weather.toF(weather.temp) : Math.round(weather.temp);
    var tempHi = isImperial ? Weather.toF(weather.tempHi) : Math.round(weather.tempHi);
    var tempLo = isImperial ? Weather.toF(weather.tempLo) : Math.round(weather.tempLo);
    var dew = isImperial ? Weather.toF(weather.dew) : Math.round(weather.dew);
    var wind = isImperial ? Weather.toMPH(weather.wind) : Math.round(weather.wind);
    var rain = isImperial ? Weather.toInch(weather.rain) : weather.rain.toFixed(1);

    result = result.replace('{temp}', String(temp));
    result = result.replace('{thi}', String(tempHi));
    result = result.replace('{tlo}', String(tempLo));
    result = result.replace('{cond}', Weather.getCondition(weather.code, lang) || '--');
    result = result.replace('{cond_day}', Weather.getCondition(weather.codeDay, lang) || '--');
    result = result.replace('{hum}', String(Math.round(weather.hum)));
    result = result.replace('{wind}', String(wind));
    result = result.replace('{uv}', String(Math.round(weather.uv)));
    result = result.replace('{rain}', String(rain));
    result = result.replace('{pop}', String(Math.round(weather.pop)));
    result = result.replace('{dew}', String(dew));
    result = result.replace('{temp_unit}', isImperial ? '°F' : '°C');
    result = result.replace('{wind_unit}', isImperial ? 'MPH' : 'KM/H');
    result = result.replace('{wind_dir}', Weather.getCardinal(weather.wind_dir, lang));
  } else {
    // No weather data yet — replace with placeholders so the watch shows something
    var dash = '--';
    ['temp', 'thi', 'tlo', 'cond', 'cond_day', 'hum', 'wind', 'uv', 'rain', 'pop', 'dew', 'temp_unit', 'wind_unit', 'wind_dir'].forEach(function (t) {
      result = result.replace('{' + t + '}', dash);
    });
  }

  // Universal translation token substitution {t:KEY}
  result = result.replace(/\{t:([A-Z_]+)\}/g, function (match, key) {
    return L.labels[key] || match;
  });

  // Pebble Plugin token substitution {p:category/item.property}
  result = Plugins.substituteTokens(result, use24h);

  return result;
}

// Matches WIDGET_TEXT_LEN - 1 in src/c/widgets.h (48-byte buffer incl. NUL)
var WIDGET_TEXT_MAX_BYTES = 47;

function truncateUtf8Bytes(str, maxBytes) {
  if (typeof str !== 'string') return '';
  var bytes = 0;
  var i = 0;
  while (i < str.length) {
    var code = str.charCodeAt(i);
    var charLen = 1;
    var byteLen;
    if (code <= 0x7f) {
      byteLen = 1;
    } else if (code <= 0x7ff) {
      byteLen = 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      // Surrogate pair (4-byte UTF-8)
      charLen = 2;
      byteLen = 4;
    } else {
      byteLen = 3;
    }
    if (bytes + byteLen > maxBytes) break;
    bytes += byteLen;
    i += charLen;
  }
  return str.slice(0, i);
}

// ---- Build and send all data to watch ----

function isAutoTempUnit(settings) {
  var unit = settings && settings.SETTING_TEMP_UNIT;
  return unit === undefined || unit === null || unit === 2 || unit === '2';
}

function resolveIsImperial(settings) {
  var unit = settings && settings.SETTING_TEMP_UNIT;
  if (unit === 1 || unit === '1') return true;
  if (unit === 0 || unit === '0') return false;
  return Plugins.getPreferredTempUnit() === 'imperial';
}

var lastSentPayloadJson = null;

function sendDataToWatch(onSuccess, onError, forcePluginSlots, forceSend) {
  var settings = cachedSettings;
  if (!settings) {
    console.log('No settings cached yet, using defaults');
    settings = {};
  }

  var isImperial = resolveIsImperial(settings);
  var lang = settings.SETTING_LANGUAGE || 0;
  var use24h = cachedIs24h;
  var weather = Weather.isDisplayable(cachedWeather) ? cachedWeather : null;
  var defaultWidgets = getDefaultWidgets();

  if (cachedWeather && !weather) {
    cachedWeather = null;
    Weather.clear();
  }

  var msg = {};

  WIDGET_SLOT_KEYS.forEach(function (key) {
    // Use configured setting, falling back to default format string
    var fmt = settings[key];
    if (fmt === undefined || fmt === null) {
      fmt = defaultWidgets[key];
    }
    if (fmt !== undefined && fmt !== null) {
      // Avoid overwriting persisted watch text with "--" while a plugin
      // subscription is still waiting for its initial onData on startup.
      if (!forcePluginSlots && Plugins.hasPendingSources(fmt)) {
        return;
      }
      // Apply JS tokens; C tokens pass through untouched
      var processed = applyJsTokens(fmt, weather, cachedSolar, isImperial, use24h, lang);
      msg[key] = truncateUtf8Bytes(processed, WIDGET_TEXT_MAX_BYTES);
    }
  });

  applyAltZoneMessage(msg, settings, 'SETTING_ALT_ZONE', 'SETTING_ALT_LABEL',
    'SETTING_ALT_CITY_LABEL', 'ALT_CITY_UTC_OFFSET');
  applyAltZoneMessage(msg, settings, 'SETTING_ALT_ZONE2', 'SETTING_ALT_LABEL2',
    'SETTING_ALT_CITY2_LABEL', 'ALT_CITY2_UTC_OFFSET');
  // The watch shifts its own clock by (zone offset - local offset)
  msg.LOCAL_UTC_OFFSET = -new Date().getTimezoneOffset();

  // Send solar minutes for the ring
  if (cachedSolar) {
    msg['WEATHER_SUNRISE_MINUTE'] = cachedSolar.sunriseMinute;
    msg['WEATHER_SUNSET_MINUTE'] = cachedSolar.sunsetMinute;
  }

  // Send temp unit setting
  msg['SETTING_TEMP_UNIT'] = isImperial ? 1 : 0;

  var payloadJson = JSON.stringify(msg);
  if (!forceSend && payloadJson === lastSentPayloadJson) {
    console.log('Watch data unchanged; skipping AppMessage');
    if (typeof onSuccess === 'function') onSuccess();
    return;
  }

  console.log('Sending to watch: ' + payloadJson);

  try {
    Pebble.sendAppMessage(msg,
      function () {
        lastSentPayloadJson = payloadJson;
        console.log('Data sent to watch successfully');
        if (typeof onSuccess === 'function') onSuccess();
      },
      function (e) {
        console.log('Error sending data to watch: ' + JSON.stringify(e));
        if (typeof onError === 'function') onError(e);
      }
    );
  } catch (e) {
    console.log('Exception sending data to watch: ' + e);
    if (typeof onError === 'function') onError(e);
  }
}

// ---- Location + weather fetch ----
//
// Backoff: on any failure (geolocation or weather fetch), schedule a JS-side
// retry at 1m → 5m → 15m, then give up and let the next watch-driven
// REQUEST_UPDATE (every 30m) take over. Reset on success.
//
// JS timers can be killed by the phone suspending PKJS, so we still rely on
// the watch's heartbeat as the ultimate floor — backoff is best-effort.
var RETRY_DELAYS_MS = [60 * 1000, 5 * 60 * 1000, 15 * 60 * 1000];
var PERM_CHECK_DELAYS_MS = [5 * 1000, 10 * 1000, 20 * 1000, 45 * 1000];
var SOLAR_CACHE_MAX_AGE_MS = 4 * 60 * 60 * 1000;
var retryAttempt = 0;
var retryTimer = null;
var permCheckTimer = null;
var permCheckStep = 0;
var locationFetchInFlight = false;

function isSolarFresh(solar) {
  if (!solar || !solar.computedAt) return false;
  var now = new Date();
  if ((now.getTime() - solar.computedAt) > SOLAR_CACHE_MAX_AGE_MS) return false;
  return solar.date === now.toDateString();
}

function scheduleRetry(reason) {
  if (retryAttempt >= RETRY_DELAYS_MS.length) {
    console.log('Backoff exhausted (' + reason + '); waiting for next REQUEST_UPDATE');
    return;
  }
  var delay = RETRY_DELAYS_MS[retryAttempt];
  retryAttempt++;
  console.log('Scheduling retry #' + retryAttempt + ' in ' + (delay / 1000) + 's (' + reason + ')');
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = setTimeout(function () {
    retryTimer = null;
    getLocation(true);
  }, delay);
}

function clearPermissionWatch() {
  if (permCheckTimer) {
    clearTimeout(permCheckTimer);
    permCheckTimer = null;
  }
  permCheckStep = 0;
}

// When a fetch fails because a permission hasn't been granted yet, run a few
// stepped local permission queries instead of re-calling GPS/XHR (which could
// re-trigger prompts) or waiting minutes on backoff.
function handleFailureOrWatchPermission(permName, reason) {
  Plugins.queryPermission(permName).then(function (state) {
    if (state === 'granted') {
      scheduleRetry(reason);
      return;
    }
    if (state === 'unknown') {
      scheduleRetry(reason);
      return;
    }

    clearPermissionWatch();
    console.log('Permission ' + permName + ' is ' + state + '; watching for grant');

    function pollNext() {
      if (permCheckStep >= PERM_CHECK_DELAYS_MS.length) {
        clearPermissionWatch();
        console.log('Stopped watching permission ' + permName + '; waiting for next REQUEST_UPDATE');
        return;
      }
      var delay = PERM_CHECK_DELAYS_MS[permCheckStep++];
      permCheckTimer = setTimeout(function () {
        permCheckTimer = null;
        Plugins.queryPermission(permName).then(function (nextState) {
          if (nextState === 'granted') {
            console.log('Permission ' + permName + ' granted; refreshing immediately');
            clearPermissionWatch();
            resetBackoff();
            getLocation(true);
          } else {
            pollNext();
          }
        });
      }, delay);
    }

    pollNext();
  });
}

function resetBackoff() {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  retryAttempt = 0;
  clearPermissionWatch();
}

function locationError(err) {
  locationFetchInFlight = false;
  console.log('Location error: ' + err.message);
  // Still send what we have: alternate time zone offsets don't depend on
  // location, and must keep up with DST changes
  sendDataToWatch();
  handleFailureOrWatchPermission('Location', 'geolocation: ' + err.message);
}

function locationSuccess(pos) {
  var lat = pos.coords.latitude;
  var lng = pos.coords.longitude;

  // Calculate sunrise/sunset on the JS side
  var now = new Date();
  var times = SunCalc.getTimes(now, lat, lng);
  var solar = {
    sunriseMinute: times.sunrise.getHours() * 60 + times.sunrise.getMinutes(),
    sunsetMinute: times.sunset.getHours() * 60 + times.sunset.getMinutes(),
    computedAt: now.getTime(),
    date: now.toDateString()
  };
  cachedSolar = solar;
  localStorage.setItem('halcyonSolar', JSON.stringify(solar));
  console.log('Solar: sunrise=' + solar.sunriseMinute + ', sunset=' + solar.sunsetMinute);

  if (!settingsUseWeather(cachedSettings)) {
    locationFetchInFlight = false;
    console.log('No weather widgets configured; skipping weather fetch');
    resetBackoff();
    sendDataToWatch();
    return;
  }

  Weather.fetch(lat, lng,
    function (data) {
      locationFetchInFlight = false;
      cachedWeather = data;
      resetBackoff();
      sendDataToWatch();
    },
    function (reason) {
      locationFetchInFlight = false;
      // Weather failed, still send updated solar / alt-tz data
      sendDataToWatch();
      handleFailureOrWatchPermission('Internet/api.open-meteo.com', 'weather: ' + reason);
    }
  );

  // NOTE: No setInterval here! The watch sends REQUEST_UPDATE on a timer,
  // which triggers getLocation() → this function again. That approach is
  // reliable because the watch timer always runs, unlike JS setInterval
  // which can be killed when the phone suspends the PKJS runtime.
}

// Returns { lat, lng } when the user has chosen a manual location, else null.
function getManualLocation(settings) {
  if (!settings || settings.SETTING_USE_GPS_LOCATION !== 0 ||
    !settings.SETTING_MANUAL_LOCATION_NAME) return null;
  var lat = settings.SETTING_MANUAL_LAT;
  var lng = settings.SETTING_MANUAL_LNG;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  return { lat: lat, lng: lng };
}

function getLocationKey(settings) {
  var manual = getManualLocation(settings);
  return manual ? manual.lat + ',' + manual.lng : 'gps';
}

function getLocation(force) {
  if (locationFetchInFlight && !force) {
    console.log('Location/weather fetch already in flight; skipping duplicate');
    return;
  }

  if (!force) {
    var needsWeather = settingsUseWeather(cachedSettings);
    if (needsWeather && Weather.isFresh(cachedWeather) && isSolarFresh(cachedSolar)) {
      console.log('Cached weather and solar are fresh; skipping fetch');
      sendDataToWatch();
      return;
    }
    if (!needsWeather && isSolarFresh(cachedSolar)) {
      console.log('Cached solar is fresh and weather unused; skipping location');
      sendDataToWatch();
      return;
    }
  }

  locationFetchInFlight = true;

  var manual = getManualLocation(cachedSettings);
  if (manual) {
    console.log('Using manual location: ' + manual.lat + ',' + manual.lng);
    locationSuccess({ coords: { latitude: manual.lat, longitude: manual.lng } });
    return;
  }

  navigator.geolocation.getCurrentPosition(
    locationSuccess,
    locationError,
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 30 * 60 * 1000 }
  );
}

// ---- App lifecycle ----

Pebble.addEventListener('ready', function (e) {
  console.log('PebbleKit JS ready');
  lastSentPayloadJson = null;

  // Restore cached weather/solar from previous session
  cachedWeather = Weather.restore();
  var savedSolar = localStorage.getItem('halcyonSolar');
  if (savedSolar) {
    try { cachedSolar = JSON.parse(savedSolar); } catch (e) { }
  }

  // Restore settings
  var savedSettings = localStorage.getItem('halcyonSettings');
  if (savedSettings) {
    try { cachedSettings = JSON.parse(savedSettings); } catch (e) { }
  }
  if (migrateAltZones(cachedSettings)) {
    console.log('Migrated alternate time zone settings');
    localStorage.setItem('halcyonSettings', JSON.stringify(cachedSettings));
  }

  // Follow Pebble system unit preference when weather units are set to Auto
  Plugins.subscribePreferencesUnits(function () {
    if (isAutoTempUnit(cachedSettings)) {
      console.log('Pebble unit preference changed; updating watch');
      sendDataToWatch();
    }
  });

  // Subscribe to any plugin sources referenced in the active widget slots
  syncPluginSubscriptions(cachedSettings);

  // Kick off location + weather fetch (or send fresh cached data immediately)
  getLocation(false);
});

// ---- Watch-initiated heartbeat ----
// The watch sends REQUEST_UPDATE every ~30 minutes to request fresh data.
// It also includes its 24h time format preference.
Pebble.addEventListener('appmessage', function (e) {
  console.log('Received message from watch: ' + JSON.stringify(e.payload));

  if (e.payload['REQUEST_UPDATE']) {
    // Extract 24h preference from the watch
    if (e.payload['WATCH_IS_24H'] !== undefined) {
      cachedIs24h = !!e.payload['WATCH_IS_24H'];
      saveIs24h(cachedIs24h);
      console.log('Watch 24h mode: ' + cachedIs24h);
    }

    // Fresh heartbeat from the watch — start a new backoff cycle.
    resetBackoff();
    getLocation();
  }
});

// ---- Configuration ----

function getSafeWatchInfo() {
  if (!Pebble.getActiveWatchInfo) return null;
  try {
    var watchInfo = Pebble.getActiveWatchInfo();
    if (!watchInfo) return null;
    return {
      platform: watchInfo.platform,
      model: watchInfo.model,
      language: watchInfo.language,
      firmware: watchInfo.firmware ? {
        major: watchInfo.firmware.major,
        minor: watchInfo.firmware.minor
      } : { major: 0, minor: 0 }
    };
  } catch (e) {
    console.log('Error reading active watch info:', e);
    return null;
  }
}

function getPersistedSettings() {
  var persisted = localStorage.getItem('halcyonSettings');
  if (!persisted) return {};
  try {
    return JSON.parse(persisted) || {};
  } catch (e) {
    console.log('Error loading persisted settings:', e);
    return {};
  }
}

function getPersistedSolar() {
  var solar = cachedSolar;
  if (!solar) {
    var saved = localStorage.getItem('halcyonSolar');
    if (saved) {
      try {
        solar = JSON.parse(saved);
      } catch (e) {
        solar = null;
      }
    }
  }
  if (
    solar &&
    typeof solar.sunriseMinute === 'number' &&
    typeof solar.sunsetMinute === 'number'
  ) {
    return {
      sunriseMinute: solar.sunriseMinute,
      sunsetMinute: solar.sunsetMinute
    };
  }
  return null;
}

function applyConfigSettings(configData, onDone) {
  if (!configData || typeof configData !== 'object') {
    if (typeof onDone === 'function') onDone(null);
    return;
  }

  if (configData.return_to) {
    delete configData.return_to;
  }

  // Config pages send old city names too (for apps that predate zones, or
  // in place of zones from a page that does): convert or drop them
  migrateAltZones(configData);

  var locationChanged = getLocationKey(cachedSettings) !== getLocationKey(configData);

  // Save to localStorage for persistence
  localStorage.setItem('halcyonSettings', JSON.stringify(configData));
  cachedSettings = configData;

  // Convert to proper format and send to watch
  var dict = {};

  var colorKeys = [
    'SETTING_TIME_COLOR', 'SETTING_BG_COLOR',
    'SETTING_SUBTEXT_PRIMARY_COLOR', 'SETTING_SUBTEXT_SECONDARY_COLOR',
    'SETTING_PIP_COLOR_PRIMARY', 'SETTING_PIP_COLOR_SECONDARY',
    'SETTING_RING_STROKE_COLOR', 'SETTING_RING_NIGHT_COLOR', 'SETTING_RING_DAY_COLOR',
    'SETTING_RING_SUNRISE_COLOR', 'SETTING_RING_SUNSET_COLOR',
    'SETTING_SUN_STROKE_COLOR', 'SETTING_SUN_FILL_COLOR',
    'SETTING_NIGHT_TIME_COLOR', 'SETTING_NIGHT_BG_COLOR',
    'SETTING_NIGHT_SUBTEXT_PRIMARY_COLOR', 'SETTING_NIGHT_SUBTEXT_SECONDARY_COLOR',
    'SETTING_NIGHT_PIP_COLOR_PRIMARY', 'SETTING_NIGHT_PIP_COLOR_SECONDARY',
    'SETTING_NIGHT_RING_STROKE_COLOR', 'SETTING_NIGHT_RING_NIGHT_COLOR', 'SETTING_NIGHT_RING_DAY_COLOR',
    'SETTING_NIGHT_RING_SUNRISE_COLOR', 'SETTING_NIGHT_RING_SUNSET_COLOR',
    'SETTING_NIGHT_SUN_STROKE_COLOR', 'SETTING_NIGHT_SUN_FILL_COLOR'
  ];

  // Widget string keys — these get Pass 1 applied instead of raw send
  var widgetKeys = [
    'SETTING_WIDGET_UPPER_SECONDARY',
    'SETTING_WIDGET_UPPER_PRIMARY',
    'SETTING_WIDGET_LOWER_PRIMARY',
    'SETTING_WIDGET_LOWER_SECONDARY'
  ];

  // Process color settings
  for (var i = 0; i < colorKeys.length; i++) {
    var key = colorKeys[i];
    if (configData[key]) {
      dict[key] = parseInt(configData[key].replace('#', ''), 16);
    }
  }

  // Process non-color, non-widget settings
  Object.keys(configData).forEach(function (key) {
    if (colorKeys.indexOf(key) === -1 && widgetKeys.indexOf(key) === -1 &&
      PHONE_ONLY_SETTING_KEYS.indexOf(key) === -1) {
      var value = configData[key];
      if (typeof value === 'boolean') {
        dict[key] = value ? 1 : 0;
      } else if (typeof value === 'string' && !isNaN(value)) {
        dict[key] = parseInt(value, 10);
      } else {
        dict[key] = value;
      }
    }
  });

  if (Object.prototype.hasOwnProperty.call(dict, 'SETTING_TEMP_UNIT')) {
    dict['SETTING_TEMP_UNIT'] = resolveIsImperial(configData) ? 1 : 0;
  }

  // Reconcile plugin subscriptions before sending widget strings
  syncPluginSubscriptions(configData);

  var finish = function (err) {
    // Weather from the old location is no longer valid; refetch for the new one.
    if (locationChanged) {
      console.log('Location setting changed; refetching');
      cachedWeather = null;
      cachedSolar = null;
      Weather.clear();
      resetBackoff();
      getLocation(true);
    }
    if (typeof onDone === 'function') {
      var cb = onDone;
      onDone = null;
      cb(err);
    }
  };

  var sendWidgets = function () {
    // Now apply Pass 1 to widget strings and send them with current weather/solar data
    sendDataToWatch(
      function () { finish(null); },
      function (e) { finish(e || 'Failed to send widget data to watch'); },
      true,
      true
    );
  };

  if (Object.keys(dict).length === 0) {
    sendWidgets();
    return;
  }

  console.log('Sending non-widget config to Pebble: ' + JSON.stringify(dict));

  try {
    Pebble.sendAppMessage(dict,
      function () {
        console.log('Config sent successfully!');
        sendWidgets();
      },
      function (e) {
        console.log('Error sending config: ' + JSON.stringify(e));
        finish(e || 'Failed to send config to watch');
      }
    );
  } catch (e) {
    console.log('Exception sending config: ' + e);
    finish(e || 'Failed to send config to watch');
  }
}

var APP_PERMISSION_NAMES = ['Location', 'Internet/api.open-meteo.com'];

var lastAppPermissions = null;

function queryAppPermissions() {
  return Promise.all(APP_PERMISSION_NAMES.map(function (name) {
    return Plugins.queryPermission(name).then(function (state) {
      return { name: name, state: state };
    });
  })).then(function (results) {
    var out = {};
    for (var i = 0; i < results.length; i++) {
      out[results[i].name] = results[i].state;
    }
    return out;
  });
}

function handlePermissionChanges(nextPerms) {
  if (lastAppPermissions) {
    var locationGranted =
      lastAppPermissions.Location !== 'granted' && nextPerms.Location === 'granted';
    var weatherGranted =
      lastAppPermissions['Internet/api.open-meteo.com'] !== 'granted' &&
      nextPerms['Internet/api.open-meteo.com'] === 'granted';
    if (locationGranted || weatherGranted) {
      console.log('Permission granted; refreshing location/weather');
      resetBackoff();
      getLocation(true);
    }
  }
  lastAppPermissions = nextPerms;
}

Pebble.addEventListener('configmessage', function (e) {
  var msg = e && e.data ? e.data : {};
  if (msg.type !== 'getPermissions') {
    console.log('Received configmessage: ' + JSON.stringify(msg.type));
  }

  if (msg.type === 'getState') {
    var plugins = Plugins.enumeratePlugins();
    Promise.all([
      Plugins.queryPermissions(plugins),
      queryAppPermissions()
    ]).then(function (results) {
      lastAppPermissions = results[1];
      e.respond({
        watchInfo: getSafeWatchInfo(),
        settings: getPersistedSettings(),
        plugins: plugins,
        pluginPermissions: results[0],
        appPermissions: results[1],
        preferredTempUnit: Plugins.getPreferredTempUnit(),
        solar: getPersistedSolar(),
        is24h: cachedIs24h,
        donationDismissed: getDonationDismissed()
      });
    });
    return;
  }

  if (msg.type === 'getPermissions') {
    var currentPlugins = Plugins.enumeratePlugins();
    Promise.all([
      Plugins.queryPermissions(currentPlugins),
      queryAppPermissions()
    ]).then(function (results) {
      handlePermissionChanges(results[1]);
      e.respond({
        pluginPermissions: results[0],
        appPermissions: results[1]
      });
    });
    return;
  }

  if (msg.type === 'updateSettings') {
    applyConfigSettings(msg.settings || {}, function (err) {
      if (err) {
        e.respond({ error: typeof err === 'string' ? err : JSON.stringify(err) });
      } else {
        e.respond({ ok: true });
      }
    });
    return;
  }

  if (msg.type === 'dismissDonation') {
    saveDonationDismissed();
    e.respond({ ok: true });
    return;
  }

  e.respond({ error: 'Unknown configmessage type: ' + msg.type });
});

Pebble.addEventListener('webviewclosed', function (e) {
  console.log('Configuration window closed');

  if (!e.response || e.response === 'CANCELLED' || e.response === 'null' || e.response === '{}') {
    console.log('No configuration data returned');
    return;
  }

  var configData;
  try {
    configData = JSON.parse(decodeURIComponent(e.response));
  } catch (err) {
    console.log('Error parsing configuration response: ' + err);
    try {
      configData = JSON.parse(e.response);
    } catch (err2) {
      console.log('Failed to parse config data even without decoding');
      return;
    }
  }

  applyConfigSettings(configData);
});
