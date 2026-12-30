import React from 'react';
import { Icon, ICONS } from './Icon';

export interface PermissionBannerItem {
  key: string;
  title: string;
  description: React.ReactNode;
}

export const PermissionBanners: React.FC<{ items: PermissionBannerItem[] }> = ({ items }) => {
  if (items.length === 0) return null;

  return (
    <div className="halite-permission-banners" role="region" aria-label="Missing permissions">
      {items.map((item) => (
        <div className="halite-permission-banner" key={item.key} role="status">
          <div className="halite-permission-banner-message">
            <span className="halite-permission-banner-icon" aria-hidden="true">
              <Icon path={ICONS.WARNING} />
            </span>
            <div className="halite-permission-banner-text">
              <strong>{item.title}</strong>
              <span>{item.description}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
