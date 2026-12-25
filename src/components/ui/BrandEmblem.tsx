import React from 'react';

interface BrandEmblemProps {
  size?: 16 | 20 | 24 | 32;
  className?: string;
}

export const BrandEmblem: React.FC<BrandEmblemProps> = ({ size = 20, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    aria-hidden="true"
    className={`shrink-0 inline-block ${className}`}
  >
    <rect x="0" y="0" width="16" height="16" fill="#2e2e33" />
    <rect x="1" y="1" width="14" height="14" fill="#18181b" />
    <rect x="7" y="3" width="2" height="1" fill="#e8b65c" />
    <rect x="5" y="4" width="6" height="1" fill="#e8b65c" />
    <rect x="3" y="5" width="10" height="1" fill="#e8b65c" />
    <rect x="5" y="6" width="6" height="1" fill="#e8b65c" />
    <rect x="7" y="7" width="2" height="1" fill="#e8b65c" />
    <rect x="3" y="6" width="2" height="1" fill="#d99b38" />
    <rect x="3" y="7" width="4" height="1" fill="#d99b38" />
    <rect x="3" y="8" width="5" height="3" fill="#d99b38" />
    <rect x="5" y="11" width="3" height="1" fill="#d99b38" />
    <rect x="7" y="12" width="1" height="1" fill="#d99b38" />
    <rect x="11" y="6" width="2" height="1" fill="#9f6d1e" />
    <rect x="9" y="7" width="4" height="1" fill="#9f6d1e" />
    <rect x="8" y="8" width="5" height="3" fill="#9f6d1e" />
    <rect x="8" y="11" width="3" height="1" fill="#9f6d1e" />
    <rect x="8" y="12" width="1" height="1" fill="#9f6d1e" />
    <rect x="7" y="8" width="2" height="1" fill="#18181b" />
  </svg>
);
