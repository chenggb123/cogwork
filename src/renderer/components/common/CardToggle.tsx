import React from 'react';

interface CardToggleProps {
  isOn: boolean;
  label: string;
  onToggle: () => void;
  /** Keeps the state visible but inert, e.g. enterprise-managed read-only surfaces. */
  disabled?: boolean;
}

/**
 * Enable switch — the one action that stays on a management card's resting
 * surface. Shared by the MCP and skills pages so the two read as one product.
 *
 * The knob is laid out as a flex item rather than absolutely positioned: inside
 * a button, an absolute box with no `left` resolves against the centered static
 * position, which pushes the knob off the track.
 */
const CardToggle: React.FC<CardToggleProps> = ({ isOn, label, onToggle, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={isOn}
    aria-label={label}
    title={label}
    disabled={disabled}
    onClick={(event) => { event.stopPropagation(); onToggle(); }}
    className={`group relative -my-3 -mr-3 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full focus-visible:outline-none ${
      disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
    }`}
  >
    <span
      className={`flex h-[22px] w-[38px] items-center rounded-full transition-colors group-focus-visible:ring-2 group-focus-visible:ring-primary/60 group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-surface ${
        isOn ? 'bg-primary' : 'bg-gray-400 dark:bg-gray-600'
      }`}
    >
      <span
        className={`h-[18px] w-[18px] rounded-full bg-white shadow-md transition-transform ${
          isOn ? 'translate-x-[18px]' : 'translate-x-[2px]'
        }`}
      />
    </span>
  </button>
);

export default CardToggle;
