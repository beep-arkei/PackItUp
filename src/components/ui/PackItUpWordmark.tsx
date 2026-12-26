import React from 'react';

interface PackItUpWordmarkProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PackItUpWordmarkProps['size']>, string> = {
  sm: 'text-base tracking-[-0.03em]',
  md: 'text-2xl tracking-[-0.035em]',
  lg: 'text-4xl sm:text-5xl lg:text-[56px] tracking-[-0.04em]',
};

/**
 * Stylized geometric display wordmark with subtle stepped 3D pixel extrusion
 * and tonal separation for `Pack` `It` `Up`.
 */
export const PackItUpWordmark: React.FC<PackItUpWordmarkProps> = ({
  size = 'lg',
  className = '',
}) => (
  <span
    className={`inline-flex items-baseline font-bold leading-none select-none wordmark-extrude ${SIZE_CLASSES[size]} ${className}`}
    aria-label="PackItUp"
  >
    <span className="text-[#f4f4f5]">Pack</span>
    <span className="text-[#d4d4d8]">It</span>
    <span className="relative text-[#d99b38] inline-flex items-baseline">
      <span>Up</span>
      {/* Subtle micro pixel-block motif above Up */}
      <span
        aria-hidden="true"
        className="absolute -top-[0.14em] -right-[0.22em] w-[0.14em] h-[0.14em] bg-[#f0c36d] border border-[#9a681b] packitup-wordmark-pip"
      />
    </span>
  </span>
);
