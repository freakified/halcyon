import React from 'react';

export const Section: React.FC<{
  id?: string;
  title?: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}> = ({ id, title, badge, children }) => (
  <section id={id} className="halite-section">
    {title && (
      <div className="halite-section-header">
        <h2 className="halite-section-title">{title}</h2>
        {badge && <span className="halite-section-badge">{badge}</span>}
      </div>
    )}
    <div className="halite-section-content">{children}</div>
  </section>
);
