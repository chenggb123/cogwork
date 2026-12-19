/**
 * Internal application identity. It stays `LobsterAI` on purpose: it derives the
 * userData directory, the SQLite filename and the migration bookkeeping, so
 * renaming it would orphan every existing installation's data.
 */
export const APP_NAME = 'LobsterAI';
/** Product name shown to users (window title, menus, dialogs). */
export const APP_DISPLAY_NAME = 'Cogwork';
export const APP_ID = 'lobsterai';
export const APP_USER_MODEL_ID = 'com.lobsterai.app';
export const APP_ATTENTION_BADGE_COLOR = '#FF3B30';
export const DB_FILENAME = 'lobsterai.sqlite';
export const APP_UPDATE_DOWNLOAD_DIR_NAME = 'updates';
