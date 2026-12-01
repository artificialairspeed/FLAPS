/**
 * Emoji choices offered to users, in the order of the old public/index.html
 * selector. Must match `ALLOWED_EMOJIS` in server.js.
 */
export const EMOJIS: readonly string[] = [
  '🙂',
  '😀', '😎', '🤓', '🤩', '🥳', '🚀', '🔥', '⭐', '🌈', '🦄',
  '🐱', '🐶', '🦊', '🐼', '🐸', '🦁', '🐧', '🦉', '🐢', '🍕',
  '🎸', '🎉', '🏆',
];

/** Timeout for create/join requests that get no server response (app.js). */
export const RECONNECTION_TIMEOUT_MS = 5000;

/** How long a toast stays visible, in seconds. */
export const TOAST_SECONDS = 4;
