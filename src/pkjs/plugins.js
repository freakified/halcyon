// Pebble Plugins (2.0+) data source manager for Halcyon widget slots.
// Parses {p:category/item.property} tokens from active widget format strings,
// subscribes only to referenced plugin sources, and substitutes live values
// during Pass 1 in PKJS.

var PLUGIN_TOKEN_RE = /\{p:([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)\.([a-zA-Z0-9_-]+)(?::([a-zA-Z0-9_-]+))?\}/g;
var CALENDAR_MAX_AHEAD_MS = 24 * 3600 * 1000;
var CALENDAR_FULL_DAY_MIN_SECONDS = 23 * 3600 + 55 * 60; // 23h 55m

// Active subscriptions keyed by "category/item"
var activeSubs = {};
// Latest raw instance arrays keyed by "category/item" -> instance[]
var cachedPluginInstances = {};
// One-shot timer to refresh when the current calendar event's start time passes
var calendarRefreshTimer = null;
// Live Pebble preferences/units subscription and cached values
var preferencesUnitsSub = null;
var cachedPreferencesUnits = null;

function formatPluginProperty(propValue, modifier) {
  if (propValue === null || propValue === undefined) return '--';
  if (modifier === 'val') {
    if (typeof propValue === 'number') {
      return String(Math.round(propValue * 10) / 10).toUpperCase();
    }
    if (propValue.numericValue && propValue.numericValue.value !== undefined && propValue.numericValue.value !== null) {
      return String(Math.round(propValue.numericValue.value * 10) / 10).toUpperCase();
    }
  }
  if (modifier === 'unit') {
    if (propValue.numericValue && typeof propValue.numericValue.unit === 'string') {
      return propValue.numericValue.unit.toUpperCase();
    }
    return '';
  }
  if (typeof propValue === 'string' || typeof propValue === 'number') {
    return String(propValue).toUpperCase();
  }
  if (typeof propValue === 'boolean') {
    return propValue ? 'ON' : 'OFF';
  }
  if (propValue.shortText && propValue.shortText.text !== undefined && propValue.shortText.text !== null) {
    return String(propValue.shortText.text).toUpperCase();
  }
  if (propValue.longText && propValue.longText.text !== undefined && propValue.longText.text !== null) {
    return String(propValue.longText.text).toUpperCase();
  }
  if (propValue.numericValue && propValue.numericValue.value !== undefined && propValue.numericValue.value !== null) {
    var num = propValue.numericValue.value;
    var rounded = Math.round(num * 10) / 10;
    var unit = propValue.numericValue.unit || '';
    var sep = /^[A-Za-z]{2,}/.test(unit) ? ' ' : '';
    return (String(rounded) + sep + unit).toUpperCase();
  }
  if (propValue.boolean && propValue.boolean.value !== undefined && propValue.boolean.value !== null) {
    return propValue.boolean.value ? 'ON' : 'OFF';
  }
  return '--';
}

/**
 * Extracts all {p:category/item.property} references from an array of widget format strings.
 * Returns a map: { "category/item": { category, item, properties: string[] } }.
 */
function parseRequestedSources(formatStrings) {
  var requested = {};
  if (!Array.isArray(formatStrings)) return requested;

  for (var i = 0; i < formatStrings.length; i++) {
    var fmt = formatStrings[i];
    if (typeof fmt !== 'string' || fmt.indexOf('{p:') === -1) continue;

    PLUGIN_TOKEN_RE.lastIndex = 0;
    var match;
    while ((match = PLUGIN_TOKEN_RE.exec(fmt)) !== null) {
      var category = match[1];
      var item = match[2];
      var prop = match[3];
      var key = category + '/' + item;

      if (!requested[key]) {
        requested[key] = { category: category, item: item, properties: [] };
      }
      if (requested[key].properties.indexOf(prop) === -1) {
        requested[key].properties.push(prop);
      }
    }
  }

  return requested;
}

function propsEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  var sortedA = a.slice().sort();
  var sortedB = b.slice().sort();
  for (var i = 0; i < sortedA.length; i++) {
    if (sortedA[i] !== sortedB[i]) return false;
  }
  return true;
}

/**
 * Enumerates installed plugins and their data sources for the config page.
 */
function enumeratePlugins() {
  if (typeof Pebble === 'undefined' || typeof Pebble.enumeratePlugins !== 'function') {
    return [];
  }
  try {
    var list = Pebble.enumeratePlugins();
    return Array.isArray(list) ? list : [];
  } catch (e) {
    console.log('Failed to enumerate plugins:', e);
    return [];
  }
}

function extractShortText(prop) {
  if (!prop) return null;
  if (typeof prop === 'string') return prop;
  if (prop.shortText && typeof prop.shortText.text === 'string') {
    return prop.shortText.text;
  }
  return null;
}

function getPreferredTempUnit() {
  var temp = cachedPreferencesUnits && cachedPreferencesUnits.temperature;
  if (typeof temp !== 'string') return null;
  var upper = temp.toUpperCase();
  if (upper.indexOf('F') !== -1) return 'imperial';
  if (upper.indexOf('C') !== -1) return 'metric';
  return null;
}

function subscribePreferencesUnits(onUpdate) {
  if (preferencesUnitsSub) return;
  if (typeof Pebble === 'undefined' || typeof Pebble.subscribeToSource !== 'function') {
    return;
  }
  try {
    preferencesUnitsSub = Pebble.subscribeToSource({
      category: 'preferences',
      item: 'units',
      properties: ['locale', 'temperature', 'distance', 'wind_speed', 'pressure', 'precipitation', 'clock'],
      onData: function (envelope) {
        var instances = envelope && Array.isArray(envelope.instances) ? envelope.instances : [];
        var props = instances[0] && instances[0].properties ? instances[0].properties : null;
        if (!props) return;

        var prevImperial = getPreferredTempUnit() === 'imperial';
        cachedPreferencesUnits = {
          locale: extractShortText(props.locale),
          temperature: extractShortText(props.temperature),
          distance: extractShortText(props.distance),
          wind_speed: extractShortText(props.wind_speed),
          pressure: extractShortText(props.pressure),
          precipitation: extractShortText(props.precipitation),
          clock: extractShortText(props.clock)
        };
        var nextImperial = getPreferredTempUnit() === 'imperial';
        if (nextImperial !== prevImperial && typeof onUpdate === 'function') {
          onUpdate(cachedPreferencesUnits);
        }
      },
      onError: function (err) {
        console.log('Failed to subscribe to preferences/units:', err);
      }
    });
  } catch (e) {
    console.log('Failed to subscribe to preferences/units:', e);
  }
}

function querySinglePermission(permName) {
  if (
    typeof Pebble === 'undefined' ||
    !Pebble.permissions ||
    typeof Pebble.permissions.query !== 'function'
  ) {
    return Promise.resolve('unknown');
  }
  try {
    return Promise.resolve(Pebble.permissions.query(String(permName)))
      .then(function (state) {
        return typeof state === 'string' ? state : 'unknown';
      })
      .catch(function (err) {
        console.log('Failed to query permission ' + permName + ':', err);
        return 'unknown';
      });
  } catch (e) {
    console.log('Failed to query permission ' + permName + ':', e);
    return Promise.resolve('unknown');
  }
}

/**
 * Queries the current grant state of every callerPermission referenced by installed plugins.
 * Resolves to a map: { [permissionName]: "granted" | "denied" | "prompt" | "unknown" }.
 */
function queryPermissions(plugins) {
  var list = Array.isArray(plugins) ? plugins : enumeratePlugins();
  var permSet = {};

  for (var i = 0; i < list.length; i++) {
    var sources = list[i] && Array.isArray(list[i].sources) ? list[i].sources : [];
    for (var j = 0; j < sources.length; j++) {
      var perms = sources[j] && Array.isArray(sources[j].callerPermissions)
        ? sources[j].callerPermissions
        : [];
      for (var k = 0; k < perms.length; k++) {
        if (perms[k] && perms[k].name) {
          permSet[String(perms[k].name)] = true;
        }
      }
    }
  }

  var permNames = Object.keys(permSet);
  if (permNames.length === 0) {
    return Promise.resolve({});
  }

  return Promise.all(permNames.map(function (name) {
    return querySinglePermission(name).then(function (state) {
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

function getTimestampDate(prop) {
  var ts = prop && prop.timestamp && prop.timestamp.value;
  if (typeof ts !== 'number' || !isFinite(ts)) return null;
  return new Date(ts * 1000);
}

function isAllDayCalendarEvent(instance) {
  var props = instance && instance.properties;
  if (!props) return false;
  if (props.all_day && props.all_day.boolean && props.all_day.boolean.value === true) {
    return true;
  }
  if (props.all_day === true) {
    return true;
  }
  var startTs = props.starts_at && props.starts_at.timestamp && props.starts_at.timestamp.value;
  var endTs = props.ends_at && props.ends_at.timestamp && props.ends_at.timestamp.value;
  if (typeof startTs === 'number' && isFinite(startTs) && typeof endTs === 'number' && isFinite(endTs)) {
    if (endTs - startTs >= CALENDAR_FULL_DAY_MIN_SECONDS) {
      return true;
    }
  }
  return false;
}

function getCalendarEventDate(instance) {
  var props = instance && instance.properties;
  return props ? getTimestampDate(props.starts_at) : null;
}

function formatClockTime(date, use24h) {
  var h = date.getHours();
  var m = date.getMinutes();
  var mm = (m < 10 ? '0' : '') + m;
  if (use24h) {
    return h + ':' + mm;
  }
  var ampm = h >= 12 ? 'PM' : 'AM';
  var h12 = h % 12 || 12;
  return h12 + ':' + mm + ampm;
}

function selectInstance(key, instances, now) {
  if (!instances || instances.length === 0) return null;
  if (key === 'calendar/event') {
    var nowMs = now.getTime();
    var maxMs = nowMs + CALENDAR_MAX_AHEAD_MS;
    for (var i = 0; i < instances.length; i++) {
      if (isAllDayCalendarEvent(instances[i])) continue;
      var eventDate = getCalendarEventDate(instances[i]);
      if (eventDate) {
        var eventMs = eventDate.getTime();
        if (eventMs < nowMs || eventMs > maxMs) continue;
      }
      return instances[i];
    }
    return null;
  }
  return instances[0];
}

function formatSourceProperty(key, propName, instance, use24h, modifier) {
  var props = instance && instance.properties;
  if (!props || props[propName] === undefined || props[propName] === null) {
    return '--';
  }
  var base;
  if (key === 'calendar/event' && (propName === 'starts_at' || propName === 'ends_at')) {
    var propDate = getTimestampDate(props[propName]);
    if (propDate) {
      base = formatClockTime(propDate, use24h);
    } else {
      base = formatPluginProperty(props[propName], modifier).replace(/^0([1-9]:)/, '$1');
    }
  } else {
    base = formatPluginProperty(props[propName], modifier);
  }
  if (key === 'muninn/stats' && propName === 'daysRemaining' && modifier !== 'val' && modifier !== 'unit') {
    if (base !== '--' && /^[0-9.]+$/.test(base)) {
      return base + 'D';
    }
  }
  return base;
}

function clearCalendarRefreshTimer() {
  if (calendarRefreshTimer) {
    clearTimeout(calendarRefreshTimer);
    calendarRefreshTimer = null;
  }
}

function scheduleCalendarRefresh(instances, onUpdate) {
  clearCalendarRefreshTimer();
  if (!instances || instances.length === 0 || typeof onUpdate !== 'function') {
    return;
  }

  var now = new Date();
  var selected = selectInstance('calendar/event', instances, now);
  if (!selected) return;

  var eventDate = getCalendarEventDate(selected);
  if (!eventDate) return;

  var delayMs = eventDate.getTime() - now.getTime() + 1000;
  if (delayMs < 1000) delayMs = 1000;
  if (delayMs > CALENDAR_MAX_AHEAD_MS + 1000) return;

  calendarRefreshTimer = setTimeout(function () {
    calendarRefreshTimer = null;
    scheduleCalendarRefresh(cachedPluginInstances['calendar/event'], onUpdate);
    onUpdate();
  }, delayMs);
}

/**
 * Reconciles active Pebble.subscribeToSource subscriptions against the current widget formats.
 * Calls onUpdate() whenever fresh plugin data arrives.
 */
function syncSubscriptions(formatStrings, onUpdate) {
  var requested = parseRequestedSources(formatStrings);

  // Unsubscribe from sources that are no longer needed or whose property list changed
  Object.keys(activeSubs).forEach(function (key) {
    var existing = activeSubs[key];
    var next = requested[key];
    if (!next || !propsEqual(existing.properties, next.properties)) {
      try {
        if (existing.handle && typeof existing.handle.unsubscribe === 'function') {
          existing.handle.unsubscribe();
        }
      } catch (e) {
        console.log('Error unsubscribing from plugin source ' + key + ':', e);
      }
      delete activeSubs[key];
      if (key === 'calendar/event') {
        clearCalendarRefreshTimer();
      }
      if (!next) {
        delete cachedPluginInstances[key];
      }
    }
  });

  if (typeof Pebble === 'undefined' || typeof Pebble.subscribeToSource !== 'function') {
    return;
  }

  // Subscribe to any newly requested sources
  Object.keys(requested).forEach(function (key) {
    if (activeSubs[key]) return;
    var req = requested[key];
    var subProps = req.properties.filter(function (p) { return p !== '_count'; });
    if (subProps.length === 0) {
      subProps.push(key === 'notifications/notification' ? 'app' : 'name');
    }
    if (key === 'calendar/event') {
      if (subProps.indexOf('all_day') === -1) subProps.push('all_day');
      if (subProps.indexOf('starts_at') === -1) subProps.push('starts_at');
      if (subProps.indexOf('ends_at') === -1) subProps.push('ends_at');
    }
    console.log('Subscribing to plugin source ' + key + ' (' + subProps.join(', ') + ')');

    var subEntry = {
      handle: null,
      properties: req.properties.slice(),
      settled: false
    };
    activeSubs[key] = subEntry;

    try {
      subEntry.handle = Pebble.subscribeToSource({
        category: req.category,
        item: req.item,
        properties: subProps,
        onData: function (envelope) {
          if (activeSubs[key] !== subEntry) return;
          subEntry.settled = true;
          var instances = envelope && Array.isArray(envelope.instances) ? envelope.instances : [];
          cachedPluginInstances[key] = instances;
          if (key === 'calendar/event') {
            scheduleCalendarRefresh(instances, onUpdate);
          }
          if (typeof onUpdate === 'function') {
            onUpdate();
          }
        },
        onError: function (err) {
          if (activeSubs[key] !== subEntry) return;
          subEntry.settled = true;
          console.log('Plugin source error (' + key + '):', JSON.stringify(err));
          if (typeof onUpdate === 'function') {
            onUpdate();
          }
        }
      });
    } catch (e) {
      delete activeSubs[key];
      console.log('Failed to subscribe to plugin source ' + key + ':', e);
    }
  });
}

/**
 * Returns true if formatStr references any actively subscribed plugin source
 * that has not yet delivered its initial onData/onError callback.
 */
function hasPendingSources(formatStr) {
  if (typeof formatStr !== 'string' || formatStr.indexOf('{p:') === -1) {
    return false;
  }
  PLUGIN_TOKEN_RE.lastIndex = 0;
  var match;
  while ((match = PLUGIN_TOKEN_RE.exec(formatStr)) !== null) {
    var key = match[1] + '/' + match[2];
    if (activeSubs[key] && !activeSubs[key].settled) {
      return true;
    }
  }
  return false;
}

/**
 * Replaces {p:category/item.property} tokens in a widget format string using cached plugin data.
 */
function substituteTokens(formatStr, use24h) {
  if (!formatStr || formatStr.indexOf('{p:') === -1) return formatStr;

  var now = new Date();
  var selectedBySource = {};

  PLUGIN_TOKEN_RE.lastIndex = 0;
  return formatStr.replace(PLUGIN_TOKEN_RE, function (_match, category, item, prop, modifier) {
    var key = category + '/' + item;
    if (prop === '_count') {
      if (!Object.prototype.hasOwnProperty.call(cachedPluginInstances, key)) {
        return '--';
      }
      var list = cachedPluginInstances[key];
      return String(Array.isArray(list) ? list.length : 0);
    }
    if (!Object.prototype.hasOwnProperty.call(selectedBySource, key)) {
      selectedBySource[key] = selectInstance(key, cachedPluginInstances[key], now);
    }
    return formatSourceProperty(key, prop, selectedBySource[key], use24h, modifier);
  });
}

module.exports = {
  syncSubscriptions: syncSubscriptions,
  hasPendingSources: hasPendingSources,
  substituteTokens: substituteTokens,
  enumeratePlugins: enumeratePlugins,
  subscribePreferencesUnits: subscribePreferencesUnits,
  getPreferredTempUnit: getPreferredTempUnit,
  queryPermission: querySinglePermission,
  queryPermissions: queryPermissions
};
