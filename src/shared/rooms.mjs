// Join codes for friend duels. Shared by the server and the app (and tests).
export const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LENGTH = 4;

export function makeJoinCode(random = Math.random, length = CODE_LENGTH) {
  let s = '';
  for (let i = 0; i < length; i++) s += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  return s;
}

// Uppercase and drop spaces/dashes. Ambiguous characters (0/O/1/I) are not in the alphabet.
export function normalizeJoinCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
}

export function isValidJoinCode(code) {
  const c = normalizeJoinCode(code);
  return c.length === CODE_LENGTH && [...c].every((ch) => CODE_ALPHABET.includes(ch));
}
