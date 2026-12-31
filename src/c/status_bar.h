#pragma once
#include <pebble.h>

void StatusBar_init(Layer *hostLayer);
void StatusBar_deinit(void);
void StatusBar_draw(GContext *ctx, GRect bounds);
void StatusBar_redraw(void);
int StatusBar_get_state(void);
