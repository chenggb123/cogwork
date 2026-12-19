import { classicDark } from './classic-dark';
import { classicLight } from './classic-light';
import { forestlineDark } from './forestline-dark';
import { forestlineLight } from './forestline-light';
import { stillDark } from './still-dark';
import { stillLight } from './still-light';
import type { ThemeDefinition } from './types';

/** All built-in themes. First entry is the default. */
export const allThemes: ThemeDefinition[] = [
  classicLight,
  classicDark,
  stillLight,
  stillDark,
  forestlineLight,
  forestlineDark,
];

/** Quick lookup by theme ID */
export const themeMap = new Map(allThemes.map((t) => [t.meta.id, t]));
