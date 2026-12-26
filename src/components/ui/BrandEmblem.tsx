import React from 'react';
import { PackItUpLogo } from './PackItUpLogo';

interface BrandEmblemProps {
  size?: 16 | 20 | 24 | 32 | 40 | 48 | 56 | 64;
  animated?: boolean;
  className?: string;
}

export const BrandEmblem: React.FC<BrandEmblemProps> = ({
  size = 20,
  animated = false,
  className = '',
}) => <PackItUpLogo size={size} animated={animated} className={className} />;
