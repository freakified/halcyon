#pragma once
#include <pebble.h>

// various metrics
#if defined(PBL_PLATFORM_GABBRO) || defined(PBL_PLATFORM_EMERY)
#define RING_THICKNESS 20
#else
#define RING_THICKNESS 16
#endif

#define RING_STROKE_WIDTH 3
#define EDGE_THICKNESS (RING_THICKNESS + RING_STROKE_WIDTH)

// Keep a small gap between the screen edge/bezel and the sun's outer stroke,
// while staying flush with the inner edge of the ring track.
#define SUN_OUTER_GAP 2
#define SUN_INSET ((RING_THICKNESS + SUN_OUTER_GAP) / 2)
#define SUN_DIAMETER ((RING_THICKNESS - SUN_OUTER_GAP) / 2 - RING_STROKE_WIDTH / 2)

GPoint drawUtils_get_sun_position(GRect bounds, int hour, int minute);
void draw_center_layer(Layer *layer, GContext *ctx);
void draw_ring_layer(Layer *layer, GContext *ctx);
