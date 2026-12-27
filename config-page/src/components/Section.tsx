import React from 'react';

export const Section: React.FC<{ id?: string; title?: string; children: React.ReactNode }> = ({
  id,
  title,
  children,
}) => (
  <section id={id} className="halite-section">
    {title && <h2 className="halite-section-title">{title}</h2>}
    <div className="halite-section-content">
      {children}
    </div>
  </section>
);
