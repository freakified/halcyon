// ---- Next calendar event, from the Pebble app's calendar plugin ----
//
// Needs a Pebble app with plugins and the Calendar permission. Only events
// that start within the next 24 hours count, so that a time alone always says
// which day is meant. All-day events and ones that already began are skipped.

var STORAGE_KEY = 'halcyonEvents';
var LOOKAHEAD_MS = 24 * 60 * 60 * 1000;

// Upcoming events as { title, start (ms) }, soonest first; null when the
// calendar can't be read
var events = restore();
var subscription = null;
var timer = null;

function restore() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch (e) {
    return [];
  }
}

function save(newEvents) {
  events = newEvents;
  if (events && events.length) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

// Any property or shape can be missing, so check each step
function read(properties, name, shape, field) {
  var property = properties && properties[name];
  return property && property[shape] ? property[shape][field] : undefined;
}

function parseEvents(instances) {
  var parsed = [];
  (instances || []).forEach(function (instance) {
    var p = instance.properties;
    var start = read(p, 'starts_at', 'timestamp', 'value');
    if (typeof start !== 'number' || read(p, 'all_day', 'boolean', 'value')) return;

    var title = read(p, 'name', 'longText', 'text') || read(p, 'name', 'shortText', 'text') || '';
    parsed.push({
      // Braces would look like widget tokens to the watch
      title: title.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim().toUpperCase(),
      start: start * 1000
    });
  });
  return parsed.sort(function (a, b) { return a.start - b.start; });
}

function getNextEvent() {
  var now = Date.now();
  return (events || []).filter(function (event) {
    return event.start > now && event.start <= now + LOOKAHEAD_MS;
  })[0] || null;
}

// The plugin reports changes to the calendar, not an event starting or coming
// within reach, so wake up for those.
function scheduleNextChange(onChange) {
  clearTimeout(timer);
  timer = null;

  var now = Date.now();
  var waits = [];
  (events || []).forEach(function (event) {
    if (event.start > now) waits.push(event.start - now);
    if (event.start - LOOKAHEAD_MS > now) waits.push(event.start - LOOKAHEAD_MS - now);
  });
  if (!waits.length) return;

  timer = setTimeout(function () {
    onChange();
    scheduleNextChange(onChange);
  }, Math.min.apply(null, waits) + 1000);
}

function start(onChange) {
  if (subscription) return;

  if (!Pebble.subscribeToSource) {
    console.log('Calendar: this Pebble app has no plugins');
    save(null);
    return;
  }

  function update(newEvents) {
    var changed = JSON.stringify(newEvents) !== JSON.stringify(events);
    save(newEvents);
    scheduleNextChange(onChange);
    if (changed) onChange();
  }

  scheduleNextChange(onChange);
  subscription = Pebble.subscribeToSource({
    category: 'calendar',
    item: 'event',
    properties: ['name', 'starts_at', 'all_day'],
    limit: 50, // all-day events and ones already running count too
    onData: function (data) {
      update(parseEvents(data.instances));
    },
    onError: function (err) {
      // The subscription carries on, e.g. once the user allows the calendar
      console.log('Calendar error: ' + err.code + ' ' + err.message);
      if (err.code === 'PERMISSION_DENIED' || err.code === 'PLUGIN_UNAVAILABLE') {
        update(null);
      }
    }
  });
}

function stop() {
  if (subscription) subscription.unsubscribe();
  subscription = null;
  clearTimeout(timer);
  timer = null;
  save([]);
}

module.exports = {
  start: start,
  stop: stop,
  getNextEvent: getNextEvent,
  isAvailable: function () { return events !== null; }
};
