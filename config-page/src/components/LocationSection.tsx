import React from 'react';
import { useConfig } from '../context/PebbleConfigContext';
import { CityEntry, searchCities } from '../data/cities';
import { FormItemLabel } from './FormItem';
import { Icon, ICONS } from './Icon';
import { Section } from './Section';
import { Toggle } from './Toggle';

const MAX_RESULTS = 6;
const MIN_QUERY_LENGTH = 2;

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
  const { settings, updateSettings } = useConfig();
  const useGps = !!settings.SETTING_USE_GPS_LOCATION;
  const hasManualLocation = !!settings.SETTING_MANUAL_LOCATION_NAME;

  const [isChanging, setIsChanging] = React.useState(false);
  const [manualCoordsMode, setManualCoordsMode] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [latInput, setLatInput] = React.useState('');
  const [lngInput, setLngInput] = React.useState('');
  const [coordsError, setCoordsError] = React.useState<string | null>(null);
  const inputId = React.useId();
  const latInputId = React.useId();
  const lngInputId = React.useId();

  const showSearch = !hasManualLocation || isChanging;

  const results = React.useMemo<CityEntry[] | null>(() => {
    if (manualCoordsMode || query.trim().length < MIN_QUERY_LENGTH) return null;
    return searchCities(query, MAX_RESULTS);
  }, [manualCoordsMode, query]);

  const resetSearch = () => {
    setIsChanging(false);
    setManualCoordsMode(false);
    setQuery('');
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

  const selectResult = (result: CityEntry) => {
    updateSettings({
      SETTING_MANUAL_LOCATION_NAME: result.displayName,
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
      {!useGps && showSearch && manualCoordsMode && (
        <form className="halite-item halite-location-search" onSubmit={handleCoordsSubmit}>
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
          <button
            type="button"
            className="halite-location-mode-toggle"
            onClick={() => setManualCoordsMode(false)}
          >
            Search by city instead
          </button>
        </form>
      )}
      {!useGps && showSearch && !manualCoordsMode && (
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
          {results && results.length === 0 && (
            <span className="halite-description">No matching cities found.</span>
          )}
          {results && results.length > 0 && (
            <ul className="halite-location-results">
              {results.map((result) => (
                <li key={`${result.displayName}-${result.latitude}-${result.longitude}`}>
                  <button type="button" onClick={() => selectResult(result)}>
                    <span>{result.displayName}</span>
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
