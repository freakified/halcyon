import React from 'react';
import { useConfig } from '../context/PebbleConfigContext';
import { FormItemLabel } from './FormItem';
import { Icon, ICONS } from './Icon';
import { Section } from './Section';
import { Toggle } from './Toggle';

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const MAX_RESULTS = 6;
const MIN_QUERY_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 400;

interface GeocodingResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  admin1?: string;
  country?: string;
}

const formatResultName = (result: GeocodingResult) =>
  [result.name, result.admin1, result.country]
    .filter((part, i, parts) => part && parts.indexOf(part) === i)
    .join(', ');

const formatCoords = (lat: number, lng: number) =>
  `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(2)}°${lng >= 0 ? 'E' : 'W'}`;

const parseCoord = (raw: string, min: number, max: number): number | null => {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < min || value > max) return null;
  return value;
};

export const LocationSection: React.FC = () => {
  const { settings, updateSettings, appPermissions } = useConfig();
  const useGps = !!settings.SETTING_USE_GPS_LOCATION;
  const hasManualLocation = !!settings.SETTING_MANUAL_LOCATION_NAME;
  const locationPerm = appPermissions.Location;
  const showLocationPermissionWarning =
    useGps && (locationPerm === 'prompt' || locationPerm === 'denied');
  const geocodingPerm = appPermissions['Internet/geocoding-api.open-meteo.com'];
  const geocodingUnavailable = geocodingPerm === 'prompt' || geocodingPerm === 'denied';

  const [isChanging, setIsChanging] = React.useState(false);
  const [manualCoordsMode, setManualCoordsMode] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [results, setResults] = React.useState<GeocodingResult[] | null>(null);
  const [status, setStatus] = React.useState<'idle' | 'loading' | 'error'>('idle');
  const [latInput, setLatInput] = React.useState('');
  const [lngInput, setLngInput] = React.useState('');
  const [coordsError, setCoordsError] = React.useState<string | null>(null);
  const inputId = React.useId();
  const latInputId = React.useId();
  const lngInputId = React.useId();

  const showSearch = !hasManualLocation || isChanging;
  const useCoordsForm = geocodingUnavailable || manualCoordsMode;

  const resetSearch = () => {
    setIsChanging(false);
    setManualCoordsMode(false);
    setResults(null);
    setQuery('');
    setStatus('idle');
    setCoordsError(null);
  };

  const startChanging = () => {
    if (hasManualLocation) {
      setLatInput(String(settings.SETTING_MANUAL_LAT));
      setLngInput(String(settings.SETTING_MANUAL_LNG));
    }
    setCoordsError(null);
    setIsChanging(true);
  };

  React.useEffect(() => {
    if (useCoordsForm) {
      setResults(null);
      setStatus('idle');
      return;
    }
    const name = query.trim();
    if (name.length < MIN_QUERY_LENGTH) {
      setResults(null);
      setStatus('idle');
      return;
    }

    setStatus('loading');
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const url = `${GEOCODING_URL}?name=${encodeURIComponent(name)}&count=${MAX_RESULTS}&format=json`;
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`status ${response.status}`);
        const data = await response.json();
        setResults(data.results ?? []);
        setStatus('idle');
      } catch {
        if (controller.signal.aborted) return;
        setResults(null);
        setStatus('error');
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, useCoordsForm]);

  const selectResult = (result: GeocodingResult) => {
    updateSettings({
      SETTING_MANUAL_LOCATION_NAME: formatResultName(result),
      SETTING_MANUAL_LAT: result.latitude,
      SETTING_MANUAL_LNG: result.longitude,
    });
    resetSearch();
  };

  const handleCoordsSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const lat = parseCoord(latInput, -90, 90);
    const lng = parseCoord(lngInput, -180, 180);
    if (lat === null || lng === null) {
      setCoordsError('Enter a valid latitude (-90 to 90) and longitude (-180 to 180).');
      return;
    }
    updateSettings({
      SETTING_MANUAL_LOCATION_NAME: 'Custom location',
      SETTING_MANUAL_LAT: lat,
      SETTING_MANUAL_LNG: lng,
    });
    resetSearch();
  };

  return (
    <Section id="section-location" title="Location">
      {showLocationPermissionWarning && (
        <div className="halite-section-warnings" role="status" aria-live="polite">
          <div className="halite-permission-notice">
            <span className="halite-permission-notice-icon" aria-hidden="true">
              <Icon path={ICONS.SHIELD} />
            </span>
            <div className="halite-permission-notice-content">
              <strong>Location permission is off.</strong>
              <span>
                Switch to manual location, or tap the{' '}
                <span className="halite-inline-icon" aria-label="shield icon">
                  <Icon path={ICONS.SHIELD} />
                </span>{' '}
                at the top of the screen to enable it.
              </span>
            </div>
          </div>
        </div>
      )}
      <Toggle
        label="Manual location"
        description="Set a fixed location instead of using phone GPS"
        messageKey="SETTING_USE_GPS_LOCATION"
        invert
      />
      {!useGps && !showSearch && (
        <div className="halite-item">
          <FormItemLabel
            label={settings.SETTING_MANUAL_LOCATION_NAME}
            description={formatCoords(settings.SETTING_MANUAL_LAT, settings.SETTING_MANUAL_LNG)}
          />
          <button
            type="button"
            className="halite-custom-action-btn halite-icon-btn"
            onClick={startChanging}
            aria-label="Change location"
            title="Change location"
          >
            <Icon path={ICONS.EDIT} />
          </button>
        </div>
      )}
      {!useGps && showSearch && useCoordsForm && (
        <form className="halite-item halite-location-search" onSubmit={handleCoordsSubmit}>
          {geocodingUnavailable && (
            <div className="halite-permission-notice" role="status" aria-live="polite">
              <span className="halite-permission-notice-icon" aria-hidden="true">
                <Icon path={ICONS.SHIELD} />
              </span>
              <div className="halite-permission-notice-content">
                <strong>City search requires internet access.</strong>
                <span>
                  Tap the{' '}
                  <span className="halite-inline-icon" aria-label="shield icon">
                    <Icon path={ICONS.SHIELD} />
                  </span>{' '}
                  at the top of the screen to enable access to geocoding-api.open-meteo.com, or
                  enter coordinates below.
                </span>
              </div>
            </div>
          )}
          <div className="halite-label-group">
            <span>Coordinates</span>
            {!hasManualLocation && (
              <span className="halite-description">
                Enter your latitude and longitude to set a manual location
              </span>
            )}
          </div>
          <div className="halite-location-coords-fields">
            <div className="halite-location-coords-field">
              <label htmlFor={latInputId}>Latitude</label>
              <input
                id={latInputId}
                className="halite-input"
                type="text"
                inputMode="decimal"
                value={latInput}
                placeholder="e.g. 35.68"
                onChange={(event) => {
                  setLatInput(event.target.value);
                  setCoordsError(null);
                }}
              />
            </div>
            <div className="halite-location-coords-field">
              <label htmlFor={lngInputId}>Longitude</label>
              <input
                id={lngInputId}
                className="halite-input"
                type="text"
                inputMode="decimal"
                value={lngInput}
                placeholder="e.g. 139.77"
                onChange={(event) => {
                  setLngInput(event.target.value);
                  setCoordsError(null);
                }}
              />
            </div>
          </div>
          {coordsError && <span className="halite-location-error">{coordsError}</span>}
          <div className="halite-location-coords-actions">
            <button type="submit" className="halite-location-save-btn">
              Save location
            </button>
            {isChanging && (
              <button type="button" className="halite-custom-action-btn" onClick={resetSearch}>
                Cancel
              </button>
            )}
          </div>
          {!geocodingUnavailable && (
            <button
              type="button"
              className="halite-location-mode-toggle"
              onClick={() => setManualCoordsMode(false)}
            >
              Search by city instead
            </button>
          )}
        </form>
      )}
      {!useGps && showSearch && !useCoordsForm && (
        <div className="halite-item halite-location-search">
          <label htmlFor={inputId} className="halite-label-group">
            <span>Location</span>
          </label>
          <div className="halite-location-search-row">
            <input
              id={inputId}
              className="halite-input"
              type="search"
              value={query}
              placeholder="Search for a city"
              autoFocus={isChanging}
              onChange={(event) => setQuery(event.target.value)}
            />
            {isChanging && (
              <button type="button" className="halite-custom-action-btn" onClick={resetSearch}>
                Cancel
              </button>
            )}
          </div>
          {status === 'loading' && <span className="halite-description">Searching…</span>}
          {status === 'error' && (
            <span className="halite-description">Search failed. Check your connection and try again.</span>
          )}
          {results && results.length === 0 && (
            <span className="halite-description">No matching places found.</span>
          )}
          {results && results.length > 0 && (
            <ul className="halite-location-results">
              {results.map((result) => (
                <li key={result.id}>
                  <button type="button" onClick={() => selectResult(result)}>
                    <span>{formatResultName(result)}</span>
                    <span className="halite-description">
                      {formatCoords(result.latitude, result.longitude)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="halite-location-mode-toggle"
            onClick={() => {
              if (hasManualLocation) {
                setLatInput(String(settings.SETTING_MANUAL_LAT));
                setLngInput(String(settings.SETTING_MANUAL_LNG));
              }
              setCoordsError(null);
              setManualCoordsMode(true);
            }}
          >
            Enter coordinates manually
          </button>
        </div>
      )}
    </Section>
  );
};
