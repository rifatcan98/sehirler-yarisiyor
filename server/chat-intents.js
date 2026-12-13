/**
 * Chat intents beyond city matching. `isGameQuestion()` spots comments that
 * ask how the game works ("nasıl oynanır", "ne yapıyoruz", "şehir nasıl
 * seçilir?"), so the game screen can answer the viewer on the overlay
 * (onboarding.js). Matching goes through normalizeTurkishText() (AGENTS.md
 * §2.2) and is deliberately conservative: a missed question costs nothing,
 * a false answer is noise on the broadcast.
 */
import { normalizeTurkishText } from './cities-data.js';

const MAX_QUESTION_LENGTH = 140;

/** Phrases that ask how to play, on normalized text ("nasil oynaniyor"). */
const QUESTION_PHRASES = [
  /\bnasil (oyna|oynan|oynuyor|katil|sehir sec|ev kur|ev yap|kazan|puan|yapiliyor|isliyor|calisiyor)/,
  /\b(sehir|sehri|takim|takima|ev) nasil (sec|kur|katil|olur|yapilir|alinir|yapiyor|kazan)/,
  /\bne (yapiyoruz|yapacagiz|yapmam|yapmamiz|yapmak|yapilacak|yapmaliyim|yapmaliyiz|yapiyorsunuz|yapmak lazim)\b/,
  /\b(oyun|kurallar|kural|oyunun kurallari) (ne|nedir|nasil)\b/,
  /\bbu (oyun ne|ne oyunu|oyun nasil)\b/,
  /^(bu ne|ne bu)( ya| abi| ki)?$/,
  /\b(kurallari|kurali|oyunu) (anlamadim|anlatir misin|anlatsana|aciklar misin|nedir)\b/,
  /\bnasil (sehir|takim) (secilir|secerim|seciyoruz)\b/
];

/** "?" + a question word + a game word also counts ("hediye ne işe yarıyor?"). */
const QUESTION_WORDS = /\b(nasil|ne|neden|niye|nerede|nereye|hangi|kac)\b/;
const GAME_WORDS = /\b(oyun\w*|sehir\w*|takim\w*|ev|evi|evler\w*|hediye\w*|katil\w*|begen\w*|kural\w*|puan\w*)\b/;

/** True when a chat message asks how the game works. */
export function isGameQuestion(text) {
  if (typeof text !== 'string') return false;
  const raw = text.trim();
  if (!raw || raw.length > MAX_QUESTION_LENGTH) return false;
  const normalized = normalizeTurkishText(raw);
  if (!normalized) return false;
  if (QUESTION_PHRASES.some((re) => re.test(normalized))) return true;
  return /\?\s*$/.test(raw) && QUESTION_WORDS.test(normalized) && GAME_WORDS.test(normalized);
}
