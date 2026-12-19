export const MediaToolName = {
  Image: 'image-gen',
  Video: 'media-gen',
} as const;
export type MediaToolName = typeof MediaToolName[keyof typeof MediaToolName];

export const LegacyMediaToolName = {
  Image: 'lobsterai_image_generate',
  Video: 'lobsterai_video_generate',
} as const;
export type LegacyMediaToolName = typeof LegacyMediaToolName[keyof typeof LegacyMediaToolName];

const aliasByNormalized = new Map<string, MediaToolName>([
  ['imagegen', MediaToolName.Image],
  ['lobsteraiimagegenerate', MediaToolName.Image],
  ['mediagen', MediaToolName.Video],
  ['lobsteraivideogenerate', MediaToolName.Video],
]);

const normalize = (value: string): string => (
  value.replace(/[^a-z0-9]/giu, '').toLowerCase()
);

export const normalizeMediaToolName = (value: unknown): MediaToolName | null => {
  if (typeof value !== 'string') return null;
  return aliasByNormalized.get(normalize(value)) ?? null;
};

export const isLegacyMediaToolName = (value: unknown): value is LegacyMediaToolName => (
  value === LegacyMediaToolName.Image || value === LegacyMediaToolName.Video
);
