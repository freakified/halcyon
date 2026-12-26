#include <pebble.h>

// #define FORCE_BACKLIGHT

#include "drawUtils.h"
#include "messaging.h"
#include "settings.h"
#include "solarUtils.h"
#include "status_bar.h"
#include "text_metrics.h"
#include "utils.h"
#include "widgets.h"

#define FORCE_12H false
#define TIME_STR_LEN 6

// Heartbeat timer: the watch requests data from the phone on this interval
#define UPDATE_REQUEST_INTERVAL_MS (30 * 60 * 1000) // 30 minutes
#define UPDATE_REQUEST_INITIAL_DELAY_MS (3 * 1000)   // 3 seconds after startup
#define UPDATE_REQUEST_RETRY_MS (30 * 1000)          // first retry after outbox fail

// windows and layers
static Window *mainWindow;
static Layer *windowLayer;
static Layer *shiftingLayer;
static Layer *centerLayer;
static Layer *ringLayer;
static Layer *infoLayer;
static bool s_quick_view_visible = false;

// Time string (populated each tick)
static char timeText[TIME_STR_LEN];

// Heartbeat timer for requesting data updates from the phone
static AppTimer *s_update_request_timer = NULL;

// Retries back off (doubling up to the normal interval) so an unresponsive
// phone doesn't wake the watch every 30 seconds all day
static uint32_t s_retry_delay_ms = UPDATE_REQUEST_RETRY_MS;

// When the phone last sent us data, so a reconnect knows if it's stale
static time_t s_last_update_time = 0;

// ============================================================
// Slot descriptor — one per visible row in the layout
// ============================================================
typedef struct {
  const char *text;
  const char *font_key;
  GFont font;
  int height; // true pixel height from metrics
  int offset; // top dead-space offset from metrics
  GColor color;
  bool is_widget;
} SlotDescriptor;

#define TEXT_PIP_MARGIN 6

#if defined(PBL_ROUND)
static int int_sqrt(int n) {
  if (n <= 0) return 0;
  int x = n;
  int y = (x + 1) / 2;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2;
  }
  return x;
}
#endif

// Available horizontal width inside the center frame (and pips) at vertical
// band [slot_y, slot_y + slot_h] within infoLayer.
static int get_slot_max_width(GRect bounds, int slot_y, int slot_h) {
#if defined(PBL_ROUND)
  int cy = bounds.size.h / 2;
  int r = bounds.size.h / 2 - TEXT_PIP_MARGIN;
  int dy_top = slot_y - cy;
  if (dy_top < 0) dy_top = -dy_top;
  int dy_bot = (slot_y + slot_h) - cy;
  if (dy_bot < 0) dy_bot = -dy_bot;
  int dy = dy_top > dy_bot ? dy_top : dy_bot;
  if (dy >= r) return 40;
  int max_w = 2 * int_sqrt(r * r - dy * dy);
  return max_w > 40 ? max_w : 40;
#else
  (void)slot_y;
  (void)slot_h;
  int max_w = bounds.size.w - 2 * (EDGE_THICKNESS + TEXT_PIP_MARGIN);
  return max_w > 40 ? max_w : 40;
#endif
}

// Step a widget slot down one Gothic Bold size if its text exceeds max_w.
static void maybe_shrink_slot_font(SlotDescriptor *s, int max_w) {
  if (!s->is_widget || !s->text || s->text[0] == '\0') return;

  GSize sz = graphics_text_layout_get_content_size(
      s->text, s->font, GRect(0, 0, 1000, 100), GTextOverflowModeFill,
      GTextAlignmentLeft);
  if (sz.w <= max_w) return;

  if (strcmp(s->font_key, FONT_KEY_GOTHIC_28_BOLD) == 0) {
    s->font_key = FONT_KEY_GOTHIC_24_BOLD;
    s->font = fonts_get_system_font(s->font_key);
    s->height = METRIC_GOTHIC_24_HEIGHT;
    s->offset = METRIC_GOTHIC_24_OFFSET;
  } else if (strcmp(s->font_key, FONT_KEY_GOTHIC_24_BOLD) == 0) {
    s->font_key = FONT_KEY_GOTHIC_18_BOLD;
    s->font = fonts_get_system_font(s->font_key);
    s->height = METRIC_GOTHIC_18_HEIGHT;
    s->offset = METRIC_GOTHIC_18_OFFSET;
  } else if (strcmp(s->font_key, FONT_KEY_GOTHIC_18_BOLD) == 0) {
    s->font_key = FONT_KEY_GOTHIC_14_BOLD;
    s->font = fonts_get_system_font(s->font_key);
    s->height = METRIC_GOTHIC_14_HEIGHT;
    s->offset = METRIC_GOTHIC_14_OFFSET;
  }
}

// Buffer storage for each of the 4 widget slots. Populated by
// update_widget_text() on the minute tick / settings change, then read by
// draw_center_text() on every redraw — so redraws stay allocation-free.
static char widgetTextUS[WIDGET_TEXT_LEN]; // upper secondary
static char widgetTextUP[WIDGET_TEXT_LEN]; // upper primary
static char widgetTextLP[WIDGET_TEXT_LEN]; // lower primary
static char widgetTextLS[WIDGET_TEXT_LEN]; // lower secondary

// Whether any slot shows heart rate; if not, heart rate events are ignored
static bool s_widgets_use_hr = false;

// Renders one slot into its buffer; returns true if the text changed
static bool update_widget_slot(const char *format, char *buf) {
  char text[WIDGET_TEXT_LEN];

  if (format[0] != '\0') {
    widget_get_text(format, text, WIDGET_TEXT_LEN);
  } else {
    text[0] = '\0';
  }

  if (strcmp(text, buf) == 0) {
    return false;
  }

  strcpy(buf, text);
  return true;
}

// Returns true if any slot's text changed
static bool update_widget_text(void) {
  s_widgets_use_hr = strstr(globalSettings.widgetUpperSecondary, "{hr}") ||
                     strstr(globalSettings.widgetUpperPrimary, "{hr}") ||
                     strstr(globalSettings.widgetLowerPrimary, "{hr}") ||
                     strstr(globalSettings.widgetLowerSecondary, "{hr}");

  bool changed = false;
  changed |= update_widget_slot(globalSettings.widgetUpperSecondary,
                                widgetTextUS);
  changed |=
      update_widget_slot(globalSettings.widgetUpperPrimary, widgetTextUP);
  changed |=
      update_widget_slot(globalSettings.widgetLowerPrimary, widgetTextLP);
  changed |= update_widget_slot(globalSettings.widgetLowerSecondary,
                                widgetTextLS);
  return changed;
}

static void draw_center_text(Layer *layer, GContext *ctx) {
  GRect bounds = layer_get_bounds(layer);
  uint8_t fontSize = globalSettings.widgetFontSize;

  bool useNightColors = false;
  if (globalSettings.useNightTheme) {
    struct tm *timeInfo = getCurrentTime();
    int currentMinutes = timeInfo->tm_hour * 60 + timeInfo->tm_min;
    useNightColors = isNightTime(currentMinutes);
  }

  // ---- Font selection ----
  const char *time_font_key = FONT_TIME;
  GFont time_font = fonts_get_system_font(time_font_key);
  int time_height = FONT_TIME_HEIGHT;
  int time_offset = FONT_TIME_OFFSET;

  const char *primary_font_key;
  int primary_height;
  int primary_offset;
  const char *secondary_font_key;
  int secondary_height;
  int secondary_offset;

  switch (fontSize) {
  case FONT_SIZE_LARGE:
    primary_font_key = FONT_WIDGET_PRIMARY_LARGE;
    primary_height = FONT_WIDGET_PRIMARY_LARGE_HEIGHT;
    primary_offset = FONT_WIDGET_PRIMARY_LARGE_OFFSET;
    secondary_font_key = FONT_WIDGET_SECONDARY_LARGE;
    secondary_height = FONT_WIDGET_SECONDARY_LARGE_HEIGHT;
    secondary_offset = FONT_WIDGET_SECONDARY_LARGE_OFFSET;
    break;
  case FONT_SIZE_COMPACT:
    primary_font_key = FONT_WIDGET_PRIMARY_COMPACT;
    primary_height = FONT_WIDGET_PRIMARY_COMPACT_HEIGHT;
    primary_offset = FONT_WIDGET_PRIMARY_COMPACT_OFFSET;
    secondary_font_key = FONT_WIDGET_SECONDARY_COMPACT;
    secondary_height = FONT_WIDGET_SECONDARY_COMPACT_HEIGHT;
    secondary_offset = FONT_WIDGET_SECONDARY_COMPACT_OFFSET;
    break;
  default:
    primary_font_key = FONT_WIDGET_PRIMARY;
    primary_height = FONT_WIDGET_PRIMARY_HEIGHT;
    primary_offset = FONT_WIDGET_PRIMARY_OFFSET;
    secondary_font_key = FONT_WIDGET_SECONDARY;
    secondary_height = FONT_WIDGET_SECONDARY_HEIGHT;
    secondary_offset = FONT_WIDGET_SECONDARY_OFFSET;
    break;
  }

  GFont primary_font = fonts_get_system_font(primary_font_key);
  GFont secondary_font = fonts_get_system_font(secondary_font_key);

  // ---- Color selection ----
  GColor timeColor =
      useNightColors ? globalSettings.nightTimeColor : globalSettings.timeColor;
  GColor primaryColor = useNightColors ? globalSettings.nightSubtextPrimaryColor
                                       : globalSettings.subtextPrimaryColor;
  GColor secondaryColor = useNightColors
                              ? globalSettings.nightSubtextSecondaryColor
                              : globalSettings.subtextSecondaryColor;

  // ---- Build ordered slot list (top to bottom) ----
  // We use a fixed-size array and fill only active (non-empty) slots.
#define MAX_SLOTS 5
  SlotDescriptor slots[MAX_SLOTS];
  int num_slots = 0;

// Helper macro to push a slot
#define PUSH_SLOT(txt, fkey, fnt, h, off, col, is_w)                           \
  do {                                                                         \
    slots[num_slots].text = (txt);                                             \
    slots[num_slots].font_key = (fkey);                                        \
    slots[num_slots].font = (fnt);                                             \
    slots[num_slots].height = (h);                                             \
    slots[num_slots].offset = (off);                                           \
    slots[num_slots].color = (col);                                            \
    slots[num_slots].is_widget = (is_w);                                       \
    num_slots++;                                                               \
  } while (0)

  // Upper secondary (topmost)
  if (!s_quick_view_visible && widgetTextUS[0] != '\0') {
    PUSH_SLOT(widgetTextUS,
              globalSettings.usePrimaryFontForAllWidgets ? primary_font_key
                                                         : secondary_font_key,
              globalSettings.usePrimaryFontForAllWidgets ? primary_font
                                                          : secondary_font,
              globalSettings.usePrimaryFontForAllWidgets ? primary_height
                                                          : secondary_height,
              globalSettings.usePrimaryFontForAllWidgets ? primary_offset
                                                          : secondary_offset,
              secondaryColor, true);
  }

  // Upper primary
  if (widgetTextUP[0] != '\0') {
    PUSH_SLOT(widgetTextUP, primary_font_key, primary_font, primary_height,
              primary_offset, primaryColor, true);
  }

  // Time (always present)
  PUSH_SLOT(timeText, time_font_key, time_font, time_height, time_offset,
            timeColor, false);

  // Lower primary
  if (widgetTextLP[0] != '\0') {
    PUSH_SLOT(widgetTextLP, primary_font_key, primary_font, primary_height,
              primary_offset, primaryColor, true);
  }

  // Lower secondary (bottommost)
  if (!s_quick_view_visible && widgetTextLS[0] != '\0') {
    PUSH_SLOT(widgetTextLS,
              globalSettings.usePrimaryFontForAllWidgets ? primary_font_key
                                                         : secondary_font_key,
              globalSettings.usePrimaryFontForAllWidgets ? primary_font
                                                          : secondary_font,
              globalSettings.usePrimaryFontForAllWidgets ? primary_height
                                                          : secondary_height,
              globalSettings.usePrimaryFontForAllWidgets ? primary_offset
                                                          : secondary_offset,
              secondaryColor, true);
  }

#undef PUSH_SLOT
#undef MAX_SLOTS

  // ---- Auto-shrink overflowing widget slots by one font step ----
  int total_height = 0;
  for (int i = 0; i < num_slots; i++) {
    total_height += slots[i].height;
    if (i < num_slots - 1) total_height += LINE_PADDING;
  }
  int y = (bounds.size.h - total_height) / 2;
  for (int i = 0; i < num_slots; i++) {
    int max_w = get_slot_max_width(bounds, y, slots[i].height);
    maybe_shrink_slot_font(&slots[i], max_w);
    y += slots[i].height + LINE_PADDING;
  }

  // ---- Recompute total height after any font step-down ----
  total_height = 0;
  for (int i = 0; i < num_slots; i++) {
    total_height += slots[i].height;
    if (i < num_slots - 1) {
      total_height += LINE_PADDING;
    }
  }

  // ---- Vertically center the block ----
  y = (bounds.size.h - total_height) / 2;

  // ---- Draw each slot ----
  for (int i = 0; i < num_slots; i++) {
    SlotDescriptor *s = &slots[i];
    int max_w = s->is_widget ? get_slot_max_width(bounds, y, s->height)
                             : bounds.size.w;
    int box_x = (bounds.size.w - max_w) / 2;
    int box_h = s->is_widget ? (s->height + s->offset + 4) : s->height;
    graphics_context_set_text_color(ctx, s->color);
    graphics_draw_text(ctx, s->text, s->font,
                       GRect(box_x, y - s->offset, max_w, box_h),
                       GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter,
                       NULL);
    y += s->height + LINE_PADDING;
  }
}

// Resize literally everything on quick view
static void quickViewLayerReposition() {
  GRect full_bounds = layer_get_bounds(windowLayer);
  GRect bounds = layer_get_unobstructed_bounds(windowLayer);
  s_quick_view_visible = bounds.size.h < full_bounds.size.h;

#if defined(PBL_ROUND)
  // On round watches, leave everything where it is and let quick view cover
  // the bottom of the face
  s_quick_view_visible = false;
  return;
#endif

  // Resize the shifting and center layer based on the current unobstructed
  // bounds
  layer_set_frame(shiftingLayer,
                  GRect(0, 0, full_bounds.size.w, bounds.size.h));
  layer_set_frame(ringLayer, GRect(0, 0, full_bounds.size.w, bounds.size.h));

  GRect centerFrame = GRect(EDGE_THICKNESS, EDGE_THICKNESS,
                            full_bounds.size.w - 2 * EDGE_THICKNESS,
                            bounds.size.h - 2 * EDGE_THICKNESS);
  layer_set_frame(centerLayer, centerFrame);

  layer_set_frame(infoLayer, GRect(0, centerFrame.origin.y, full_bounds.size.w,
                                   centerFrame.size.h));

  // Mark everything as dirty to redraw
  layer_mark_dirty(ringLayer);
  layer_mark_dirty(centerLayer);
  layer_mark_dirty(infoLayer);
}

static void update_clock() {
  Settings_updateDynamicSettings();

  struct tm *timeInfo = getCurrentTime();

  // set time string
  if (clock_is_24h_style() && !FORCE_12H) {
    strftime(timeText, TIME_STR_LEN, "%H:%M", timeInfo);
  } else {
    strftime(timeText, TIME_STR_LEN, "%I:%M", timeInfo);
  }

  if (!globalSettings.showLeadingZero) {
    if (timeText[0] == '0') {
      for (int i = 0; i < TIME_STR_LEN - 1; i++) {
        timeText[i] = timeText[i + 1];
      }
    }
  }

  // Re-parse widget format strings into static buffers; the layer update
  // callback only reads them, so redraws (e.g. obstruction animations) don't
  // re-parse on every frame.
  update_widget_text();

  // ensure colors are updated based on settings
  window_set_background_color(mainWindow,
                              getCurrentColorTheme().ringStrokeColor);

  // if sunrise/sunset has not yet been calculated, do that
  if (currentSolarInfo.sunriseMinute == DEFAULT_SUNRISE_TIME &&
      currentSolarInfo.sunsetMinute == DEFAULT_SUNSET_TIME) {
    solarUtils_recalculateSolarData();
  }

  // redraw solar ring layer
  layer_mark_dirty(ringLayer);
  layer_mark_dirty(centerLayer);

  // quiet time can toggle between ticks
  StatusBar_redraw();
}

// settings might have changed, so recalculate solar data and refresh screen
void onSettingsChanged() {
  // the phone answered, so stop backing off
  s_retry_delay_ms = UPDATE_REQUEST_RETRY_MS;
  s_last_update_time = time(NULL);

  solarUtils_recalculateSolarData();

  APP_LOG(APP_LOG_LEVEL_INFO, "I guess settings changed");

  update_clock();
}

// Event fires frequently, while obstruction is appearing or disappearing
static void onUnobstructedAreaChange(AnimationProgress progress,
                                     void *context) {
  quickViewLayerReposition();
}

// Event fires once, after obstruction appears or disappears
static void onUnobstructedAreaDidChange(void *context) {
  quickViewLayerReposition();
}

static void main_window_load(Window *window) {
  // get information about the Window
  windowLayer = window_get_root_layer(window);
  window_set_background_color(window, getCurrentColorTheme().ringStrokeColor);
  GRect bounds = layer_get_bounds(windowLayer);

  shiftingLayer = layer_create(bounds);
  layer_add_child(windowLayer, shiftingLayer);

  // create central rectangle
  GRect centerFrame = GRect(
      bounds.origin.x + EDGE_THICKNESS, bounds.origin.y + EDGE_THICKNESS,
      bounds.size.w - EDGE_THICKNESS * 2, bounds.size.h - EDGE_THICKNESS * 2);
  centerLayer = layer_create(centerFrame);
  layer_set_update_proc(centerLayer, draw_center_layer);

  layer_add_child(shiftingLayer, centerLayer);

  infoLayer = layer_create(
      GRect(0, centerFrame.origin.y, bounds.size.w, centerFrame.size.h));
  layer_set_update_proc(infoLayer, draw_center_text);
  layer_add_child(shiftingLayer, infoLayer);

  // create ring layer
  ringLayer = layer_create(bounds);
  layer_set_update_proc(ringLayer, draw_ring_layer);
  layer_add_child(shiftingLayer, ringLayer);

  // status icon sits in the top of the sun ring, above the ring layer
  StatusBar_init(windowLayer);

  // subscribe to the unobstructed area events
  UnobstructedAreaHandlers handlers = {.change = onUnobstructedAreaChange,
                                       .did_change =
                                           onUnobstructedAreaDidChange};
  unobstructed_area_service_subscribe(handlers, NULL);

  // just in case quick view is open on load
  quickViewLayerReposition();

  // make sure the time is displayed from the start
  update_clock();
}

static void main_window_unload(Window *window) {
  // destroy everything
  StatusBar_deinit();
  layer_destroy(ringLayer);
  layer_destroy(infoLayer);
  layer_destroy(centerLayer);
}

static void tick_handler(struct tm *tick_time, TimeUnits units_changed) {
  update_clock();
}

#if defined(PBL_HEALTH)
static void health_handler(HealthEventType event, void *context) {
  // heart rate updates come often during activity; only redraw if a widget
  // shows it and the displayed value actually changed
  if (event == HealthEventHeartRateUpdate && s_widgets_use_hr &&
      update_widget_text()) {
    layer_mark_dirty(infoLayer);
  }
}
#endif

static void update_request_timer_callback(void *data);

static void schedule_next_update_request(uint32_t delay_ms) {
  if (s_update_request_timer) {
    app_timer_cancel(s_update_request_timer);
  }
  s_update_request_timer =
      app_timer_register(delay_ms, update_request_timer_callback, NULL);
}

static void bluetooth_handler(bool connected) {
  StatusBar_redraw();

  // requests are skipped while disconnected, so catch up on reconnect if the
  // data is stale (but not on every blip of a flaky connection)
  if (connected && time(NULL) - s_last_update_time >=
                       UPDATE_REQUEST_INTERVAL_MS / 1000) {
    s_retry_delay_ms = UPDATE_REQUEST_RETRY_MS;
    schedule_next_update_request(UPDATE_REQUEST_INITIAL_DELAY_MS);
  }
}

static void update_request_timer_callback(void *data) {
  // Schedule the next normal-interval tick *first*, so that a sync outbox
  // failure inside messaging_request_update() can call on_request_failed()
  // and pull the next attempt forward without us clobbering it afterward.
  schedule_next_update_request(UPDATE_REQUEST_INTERVAL_MS);
  messaging_request_update();
}

static void on_request_failed(void) {
  schedule_next_update_request(s_retry_delay_ms);

  s_retry_delay_ms *= 2;
  if (s_retry_delay_ms > UPDATE_REQUEST_INTERVAL_MS) {
    s_retry_delay_ms = UPDATE_REQUEST_INTERVAL_MS;
  }
}

static void init() {
#ifdef FORCE_BACKLIGHT
  light_enable(true);
#endif

  // load those settings
  Settings_init();

  // init solar stuff
  solarUtils_init();

  // init the messaging thing
  messaging_init(onSettingsChanged, on_request_failed);

  // Create main Window element and assign to pointer
  mainWindow = window_create();

  // Set handlers to manage the elements inside the Window
  window_set_window_handlers(
      mainWindow,
      (WindowHandlers){.load = main_window_load, .unload = main_window_unload});

  window_stack_push(mainWindow, true);

  // Register with TickTimerService
  tick_timer_service_subscribe(MINUTE_UNIT, tick_handler);

#if defined(PBL_HEALTH)
  health_service_events_subscribe(health_handler, NULL);
#endif

  bluetooth_connection_service_subscribe(bluetooth_handler);

  // Schedule initial update request with short delay to give PKJS time to start
  schedule_next_update_request(UPDATE_REQUEST_INITIAL_DELAY_MS);
}

static void deinit() {
  if (s_update_request_timer) {
    app_timer_cancel(s_update_request_timer);
  }
#if defined(PBL_HEALTH)
  health_service_events_unsubscribe();
#endif
  bluetooth_connection_service_unsubscribe();
  window_destroy(mainWindow);
}

int main(void) {
  init();
  app_event_loop();
  deinit();
}
