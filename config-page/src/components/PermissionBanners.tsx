import React from 'react';
import { Icon, ICONS } from './Icon';

export interface PermissionBannerItem {
  key: string;
  title: string;
  description: React.ReactNode;
  targetSectionId?: string;
  actionLabel?: string;
}

const HIGHLIGHT_CLASS = 'halite-section--highlighted';

const jumpToSection = (sectionId: string) => {
  const el = document.getElementById(sectionId);
  if (!el) return;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  el.scrollIntoView({
    behavior: prefersReducedMotion ? 'auto' : 'smooth',
    block: 'start',
  });

  el.classList.remove(HIGHLIGHT_CLASS);
  void el.offsetWidth;
  el.classList.add(HIGHLIGHT_CLASS);
  el.addEventListener(
    'animationend',
    () => {
      el.classList.remove(HIGHLIGHT_CLASS);
    },
    { once: true },
  );
};

export const PermissionBanners: React.FC<{ items: PermissionBannerItem[] }> = ({ items }) => {
  if (items.length === 0) return null;

  return (
    <div className="halite-permission-banners" role="region" aria-label="Missing permissions">
      {items.map((item) => (
        <div className="halite-permission-banner" key={item.key} role="status">
          <div className="halite-permission-banner-message">
            <span className="halite-permission-banner-icon" aria-hidden="true">
              <Icon path={ICONS.SHIELD} />
            </span>
            <div className="halite-permission-banner-text">
              <strong>{item.title}</strong>
              <span>{item.description}</span>
            </div>
          </div>
          {item.targetSectionId && (
            <button
              type="button"
              className="halite-permission-banner-action"
              onClick={() => jumpToSection(item.targetSectionId!)}
            >
              {item.actionLabel ?? 'Go to setting'}
            </button>
          )}
        </div>
      ))}
    </div>
  );
};
