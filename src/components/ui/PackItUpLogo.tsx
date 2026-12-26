import React from 'react';

interface PackItUpLogoProps {
  size?: number;
  animated?: boolean;
  className?: string;
}

/**
 * Finalized PackItUp isometric voxel resource-pack crate emblem.
 * Sharp 32×32 pixel-aligned SVG matching `public/favicon.svg`, `build/icon.png`,
 * `build/icon.ico`, and `electron/splash.html`.
 */
export const PackItUpLogo: React.FC<PackItUpLogoProps> = ({
  size = 20,
  animated = false,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    shapeRendering="crispEdges"
    aria-hidden="true"
    className={`shrink-0 inline-block ${className}`}
  >
    {/* Crisp charcoal tile frame with top-left 1px bevel */}
    <rect x="0" y="0" width="32" height="32" fill="#2e2e33" />
    <rect x="0" y="0" width="31" height="1" fill="#3f3f46" />
    <rect x="0" y="0" width="1" height="31" fill="#3f3f46" />
    <rect x="1" y="1" width="30" height="30" fill="#18181b" />
    <rect x="2" y="2" width="28" height="28" fill="#141417" />

    {/* Lower packed crate body — Left face (#d99b38) */}
    <polygon points="6,14 16,19 16,27 6,22" fill="#d99b38" />
    <polygon points="6,14 16,19 16,21 6,16" fill="#e2ab4f" />
    {/* Subtle crate slat notch on left face */}
    <rect x="8" y="18" width="2" height="5" fill="#b87e22" />
    <rect x="12" y="20" width="2" height="5" fill="#b87e22" />

    {/* Lower packed crate body — Right face (#9a681b) */}
    <polygon points="26,14 16,19 16,27 26,22" fill="#9a681b" />
    <polygon points="26,14 16,19 16,21 26,16" fill="#b27920" />
    {/* Subtle crate slat notch on right face */}
    <rect x="18" y="20" width="2" height="5" fill="#7c5112" />
    <rect x="22" y="18" width="2" height="5" fill="#7c5112" />

    {/* Dark crisp inner crease inside crate */}
    <polygon points="6,14 16,9 26,14 16,19" fill="#0e0e10" />

    {/* Upward floating / stepped pack layer (top motif) */}
    <g className={animated ? 'packitup-logo-float' : undefined}>
      {/* Side thickness of lifted lid layer */}
      <polygon points="6,10 16,15 16,17 6,12" fill="#d99b38" />
      <polygon points="26,10 16,15 16,17 26,12" fill="#9a681b" />
      {/* Bright top face */}
      <polygon points="6,10 16,5 26,10 16,15" fill="#f0c36d" />
      <polygon points="8,10 16,6 24,10 16,14" fill="#e8b65c" />
      {/* Crisp pixel-up arrow notch carved on top face */}
      <rect x="15" y="8" width="2" height="2" fill="#18181b" />
      <rect x="13" y="9" width="2" height="1" fill="#18181b" />
      <rect x="17" y="9" width="2" height="1" fill="#18181b" />
      <rect x="15" y="10" width="2" height="2" fill="#18181b" />
      {/* Top 1px bevel highlight */}
      <rect x="15" y="5" width="2" height="1" fill="#fae0a5" />
    </g>

    {/* Crisp center seam highlight */}
    <rect x="15" y="19" width="1" height="8" fill="#e8b65c" opacity="0.55" />
  </svg>
);
