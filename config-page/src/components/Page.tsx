import React from 'react';
import { useConfig } from '../context/PebbleConfigContext';
import { Icon, ICONS } from './Icon';

export const Page: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isHydrating, connectionError, isRetrying, retryConnection } = useConfig();

  if (isHydrating) {
    return <div className="halite-page" />;
  }

  if (connectionError === 'load') {
    return (
      <div className="halite-page halite-page--error">
        <div className="halite-error-screen" role="alert">
          <span className="halite-error-icon" aria-hidden="true">
            <Icon path={ICONS.ERROR} />
          </span>
          <p className="halite-error-title">Unable to connect to Pebble</p>
          <button
            type="button"
            className="halite-retry-button"
            onClick={retryConnection}
            disabled={isRetrying}
          >
            {isRetrying ? 'Trying…' : 'Try again'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="halite-page">
      {connectionError === 'sync' && (
        <div className="halite-error-banner" role="alert">
          <div className="halite-error-banner-message">
            <span className="halite-error-banner-icon" aria-hidden="true">
              <Icon path={ICONS.ERROR} />
            </span>
            <span>Unable to connect to Pebble</span>
          </div>
          <button
            type="button"
            className="halite-error-banner-retry"
            onClick={retryConnection}
            disabled={isRetrying}
          >
            {isRetrying ? 'Trying…' : 'Try again'}
          </button>
        </div>
      )}
      <main className="halite-content">
        {children}
      </main>
    </div>
  );
};
