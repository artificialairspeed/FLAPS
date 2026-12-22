import emojiGroups from 'unicode-emoji-json/data-by-group.json';

/** Default emoji, offered first and preselected for new users. */
export const DEFAULT_EMOJI = '🙂';

/**
 * Emoji groups from the full Unicode emoji set (`unicode-emoji-json`), used to
 * build the grouped, searchable emoji dropdown.
 */
export const EMOJI_GROUPS: readonly { name: string; emojis: readonly { emoji: string; name: string }[] }[] =
  emojiGroups.map((g) => ({ name: g.name, emojis: g.emojis.map((e) => ({ emoji: e.emoji, name: e.name })) }));

/**
 * Every emoji a user may pick, default first. The server builds its whitelist
 * (`ALLOWED_EMOJIS` in server.js) from the same package, so the lists match.
 */
export const EMOJIS: readonly string[] = [
  DEFAULT_EMOJI,
  ...EMOJI_GROUPS.flatMap((g) => g.emojis.map((e) => e.emoji)).filter((e) => e !== DEFAULT_EMOJI),
];

/** Timeout for create/join requests that get no server response (app.js). */
export const RECONNECTION_TIMEOUT_MS = 5000;

/** How long a toast stays visible, in seconds. */
export const TOAST_SECONDS = 4;
