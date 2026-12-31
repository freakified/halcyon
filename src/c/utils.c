#include "utils.h"
#include <pebble.h>

void to_uppercase(char *str) {
  while (*str) {
    *str = toupper((unsigned char)*str);
    str++;
  }
}

static struct tm s_cached_time;
static bool s_has_cached_time = false;

void setCurrentTime(const struct tm *timeInfo) {
  if (timeInfo) {
    s_cached_time = *timeInfo;
    s_has_cached_time = true;
  }
}

struct tm *refreshCurrentTime(void) {
  time_t rawTime;
  time(&rawTime);
  s_cached_time = *localtime(&rawTime);
  s_has_cached_time = true;
  return &s_cached_time;
}

struct tm *getCurrentTime(void) {
  if (!s_has_cached_time) {
    return refreshCurrentTime();
  }
  return &s_cached_time;
}
