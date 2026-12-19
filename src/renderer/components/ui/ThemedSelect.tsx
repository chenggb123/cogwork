import { ChevronDownIcon } from '@heroicons/react/24/outline';
import React, { useEffect, useRef, useState } from 'react';

import { CONTROL_FOCUS_CLASS, POPOVER_SURFACE_CLASS } from './overlayStyles';

interface ThemedSelectProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  className?: string;
  label?: string;
  /** 'sm' matches the compact text-xs inputs used in dense forms. */
  size?: 'md' | 'sm';
}

const SIZE_CLASSES = {
  md: { button: 'min-h-10 rounded-xl px-3.5 py-2 text-sm', list: 'text-sm' },
  sm: { button: 'min-h-9 rounded-xl px-3 py-2 text-xs', list: 'text-xs' },
} as const;

const ThemedSelect: React.FC<ThemedSelectProps> = ({
  id,
  value,
  onChange,
  options,
  className = '',
  label,
  size = 'md',
}) => {
  const sizeClasses = SIZE_CLASSES[size];
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const selectedOption = options.find(option => option.value === value);
  const selectedIndex = Math.max(
    options.findIndex(option => option.value === value),
    0,
  );
  const tabStopOptionId = isOpen && activeIndex >= 0
    ? `${id}-option-${activeIndex}`
    : undefined;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setActiveIndex(current => (
      options.length === 0 ? -1 : Math.min(Math.max(current, 0), options.length - 1)
    ));
  }, [isOpen, options.length]);

  const openMenu = (nextIndex = selectedIndex) => {
    setActiveIndex(options.length === 0 ? -1 : nextIndex);
    setIsOpen(true);
  };

  const closeMenu = (restoreFocus: boolean) => {
    setIsOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  const chooseOption = (index: number) => {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!isOpen) {
        openMenu(selectedIndex);
      } else {
        setActiveIndex(current => (
          options.length === 0 ? -1 : Math.min(current + 1, options.length - 1)
        ));
      }
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) {
        openMenu(selectedIndex);
      } else {
        setActiveIndex(current => (
          options.length === 0 ? -1 : Math.max(current - 1, 0)
        ));
      }
      return;
    }
    if (isOpen && event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(options.length === 0 ? -1 : 0);
      return;
    }
    if (isOpen && event.key === 'End') {
      event.preventDefault();
      setActiveIndex(options.length - 1);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (isOpen) {
        if (activeIndex >= 0) chooseOption(activeIndex);
      } else {
        openMenu(selectedIndex);
      }
      return;
    }
    if (isOpen && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (isOpen && event.key === 'Tab') {
      setIsOpen(false);
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <div className="flex items-center space-x-3">
        {label && (
          <label id={`${id}-label`} htmlFor={id} className="whitespace-nowrap text-sm font-medium text-foreground">
            {label}
          </label>
        )}
        <div className="flex-1">
          <button
            ref={triggerRef}
            id={id}
            type="button"
            onClick={() => {
              if (isOpen) {
                closeMenu(false);
              } else {
                openMenu(selectedIndex);
              }
            }}
            onKeyDown={handleTriggerKeyDown}
            className={`flex w-full items-center justify-between gap-2 border border-border bg-surface text-foreground transition-colors hover:border-foreground/20 hover:bg-surface-raised/40 ${sizeClasses.button} ${CONTROL_FOCUS_CLASS} focus-visible:border-primary ${className}`}
            aria-haspopup="listbox"
            aria-expanded={isOpen}
            aria-controls={`${id}-listbox`}
            aria-activedescendant={tabStopOptionId}
          >
            <span className="min-w-0 truncate text-left">{selectedOption?.label || value}</span>
            <ChevronDownIcon
              className={`h-4 w-4 shrink-0 text-secondary transition-transform ${
                isOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {isOpen && (
            <div className={`popover-enter absolute z-30 mt-1.5 max-h-60 w-full overflow-auto p-1 ${POPOVER_SURFACE_CLASS}`}>
              <ul
                id={`${id}-listbox`}
                className={`space-y-0.5 ${sizeClasses.list}`}
                role="listbox"
                aria-labelledby={label ? `${id}-label` : id}
              >
                {options.map((option, optionIndex) => (
                  <li
                    key={option.value}
                    id={`${id}-option-${optionIndex}`}
                    className={`relative cursor-pointer select-none rounded-lg px-2.5 py-2 transition-colors ${
                      optionIndex === activeIndex
                        ? 'bg-surface-raised text-foreground'
                        : 'text-foreground/85'
                    } ${
                      option.value === value ? 'font-medium' : 'font-normal'
                    }`}
                    role="option"
                    aria-selected={option.value === value}
                    onMouseEnter={() => setActiveIndex(optionIndex)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => chooseOption(optionIndex)}
                  >
                    <span className="block truncate">
                      {option.label}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ThemedSelect; 
