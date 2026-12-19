import React from 'react';

const SkillIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M11.98 2.8 14.28 8.33 19.85 10.61 14.28 12.9 11.98 18.43 9.69 12.9 4.12 10.61 9.69 8.33 11.98 2.8Z"
      fill="currentColor"
    />
    <circle cx="18.8" cy="5.15" r="2.05" fill="currentColor" opacity=".58" />
  </svg>
);

export default SkillIcon;
