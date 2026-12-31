#pragma once

#include <ctype.h>
#include <pebble.h>

void to_uppercase(char *str);
struct tm *getCurrentTime(void);
void setCurrentTime(const struct tm *timeInfo);
struct tm *refreshCurrentTime(void);
