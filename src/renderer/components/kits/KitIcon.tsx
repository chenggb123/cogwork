import React, { useState } from 'react';

import ResourceLogoGlyph from '../common/ResourceLogoGlyph';
import { resourceLogoClassName } from '../common/resourceLogoTone';

interface KitIconProps {
  icon?: string;
  seed?: string;
  className?: string;
  fallbackClassName?: string;
  fallbackIconClassName?: string;
}

const KitIcon: React.FC<KitIconProps> = ({
  icon,
  seed,
  className = 'h-16 w-16',
  fallbackClassName = 'rounded-xl',
  fallbackIconClassName = 'h-1/2 w-1/2',
}) => {
  const [imageFailed, setImageFailed] = useState(false);
  const normalizedIcon = icon?.trim();

  if (normalizedIcon && !imageFailed) {
    return (
      <img
        alt=""
        className={`${className} shrink-0 object-contain`}
        draggable={false}
        src={normalizedIcon}
        onError={() => setImageFailed(true)}
      />
    );
  }

  return (
    <span
      className={`${className} ${fallbackClassName} ${resourceLogoClassName(seed ?? 'plugin')} inline-flex shrink-0 items-center justify-center border`}
    >
      <ResourceLogoGlyph className={fallbackIconClassName} />
    </span>
  );
};

export default KitIcon;
