import React, { useEffect, useState } from 'react';

import { getAccountDisplayInitial } from './accountMenuState';

interface AccountAvatarProps {
  name: string;
  src?: string | null;
  className?: string;
}

const AccountAvatar: React.FC<AccountAvatarProps> = ({
  name,
  src,
  className = 'h-5 w-5 text-[10px]',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        onError={() => setFailed(true)}
        className={`${className} shrink-0 rounded-full border border-border bg-surface-raised object-cover`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${className} inline-flex shrink-0 items-center justify-center rounded-full border border-primary/20 bg-primary-muted font-semibold text-primary-hover`}
    >
      {getAccountDisplayInitial(name)}
    </span>
  );
};

export default AccountAvatar;
