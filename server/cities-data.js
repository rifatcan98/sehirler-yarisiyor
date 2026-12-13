/**
 * Complete catalog of all 81 Turkish provinces (01 Adana through 81 Düzce)
 * with official Turkish names, plate codes, regions, aliases, and tr-TR
 * locale-aware text normalization utilities.
 */

export const TURKEY_CITIES = Object.freeze([
  { code: '01', plate: 1, name: 'Adana', region: 'Akdeniz', aliases: ['adn'] },
  { code: '02', plate: 2, name: 'Adıyaman', region: 'Güneydoğu Anadolu', aliases: [] },
  { code: '03', plate: 3, name: 'Afyonkarahisar', region: 'Ege', aliases: ['afyon'] },
  { code: '04', plate: 4, name: 'Ağrı', region: 'Doğu Anadolu', aliases: [] },
  { code: '05', plate: 5, name: 'Amasya', region: 'Karadeniz', aliases: [] },
  { code: '06', plate: 6, name: 'Ankara', region: 'İç Anadolu', aliases: ['ank', 'angara'] },
  { code: '07', plate: 7, name: 'Antalya', region: 'Akdeniz', aliases: ['ant'] },
  { code: '08', plate: 8, name: 'Artvin', region: 'Karadeniz', aliases: [] },
  { code: '09', plate: 9, name: 'Aydın', region: 'Ege', aliases: [] },
  { code: '10', plate: 10, name: 'Balıkesir', region: 'Marmara', aliases: [] },
  { code: '11', plate: 11, name: 'Bilecik', region: 'Marmara', aliases: [] },
  { code: '12', plate: 12, name: 'Bingöl', region: 'Doğu Anadolu', aliases: [] },
  { code: '13', plate: 13, name: 'Bitlis', region: 'Doğu Anadolu', aliases: [] },
  { code: '14', plate: 14, name: 'Bolu', region: 'Karadeniz', aliases: [] },
  { code: '15', plate: 15, name: 'Burdur', region: 'Akdeniz', aliases: [] },
  { code: '16', plate: 16, name: 'Bursa', region: 'Marmara', aliases: [] },
  { code: '17', plate: 17, name: 'Çanakkale', region: 'Marmara', aliases: [] },
  { code: '18', plate: 18, name: 'Çankırı', region: 'İç Anadolu', aliases: [] },
  { code: '19', plate: 19, name: 'Çorum', region: 'Karadeniz', aliases: [] },
  { code: '20', plate: 20, name: 'Denizli', region: 'Ege', aliases: [] },
  { code: '21', plate: 21, name: 'Diyarbakır', region: 'Güneydoğu Anadolu', aliases: ['amed', 'diyarbekir'] },
  { code: '22', plate: 22, name: 'Edirne', region: 'Marmara', aliases: [] },
  { code: '23', plate: 23, name: 'Elazığ', region: 'Doğu Anadolu', aliases: ['elaziz'] },
  { code: '24', plate: 24, name: 'Erzincan', region: 'Doğu Anadolu', aliases: [] },
  { code: '25', plate: 25, name: 'Erzurum', region: 'Doğu Anadolu', aliases: ['dadas'] },
  { code: '26', plate: 26, name: 'Eskişehir', region: 'İç Anadolu', aliases: ['eski sehir', 'eses'] },
  { code: '27', plate: 27, name: 'Gaziantep', region: 'Güneydoğu Anadolu', aliases: ['antep'] },
  { code: '28', plate: 28, name: 'Giresun', region: 'Karadeniz', aliases: [] },
  { code: '29', plate: 29, name: 'Gümüşhane', region: 'Karadeniz', aliases: [] },
  { code: '30', plate: 30, name: 'Hakkari', region: 'Doğu Anadolu', aliases: ['hakkâri'] },
  { code: '31', plate: 31, name: 'Hatay', region: 'Akdeniz', aliases: ['antakya', 'iskenderun'] },
  { code: '32', plate: 32, name: 'Isparta', region: 'Akdeniz', aliases: [] },
  { code: '33', plate: 33, name: 'Mersin', region: 'Akdeniz', aliases: ['icel', 'içel'] },
  { code: '34', plate: 34, name: 'İstanbul', region: 'Marmara', aliases: ['ist'] },
  { code: '35', plate: 35, name: 'İzmir', region: 'Ege', aliases: ['izm'] },
  { code: '36', plate: 36, name: 'Kars', region: 'Doğu Anadolu', aliases: [] },
  { code: '37', plate: 37, name: 'Kastamonu', region: 'Karadeniz', aliases: [] },
  { code: '38', plate: 38, name: 'Kayseri', region: 'İç Anadolu', aliases: [] },
  { code: '39', plate: 39, name: 'Kırklareli', region: 'Marmara', aliases: [] },
  { code: '40', plate: 40, name: 'Kırşehir', region: 'İç Anadolu', aliases: [] },
  { code: '41', plate: 41, name: 'Kocaeli', region: 'Marmara', aliases: ['izmit', 'gebze'] },
  { code: '42', plate: 42, name: 'Konya', region: 'İç Anadolu', aliases: [] },
  { code: '43', plate: 43, name: 'Kütahya', region: 'Ege', aliases: [] },
  { code: '44', plate: 44, name: 'Malatya', region: 'Doğu Anadolu', aliases: [] },
  { code: '45', plate: 45, name: 'Manisa', region: 'Ege', aliases: [] },
  { code: '46', plate: 46, name: 'Kahramanmaraş', region: 'Akdeniz', aliases: ['maras', 'maraş', 'kmaras'] },
  { code: '47', plate: 47, name: 'Mardin', region: 'Güneydoğu Anadolu', aliases: [] },
  { code: '48', plate: 48, name: 'Muğla', region: 'Ege', aliases: ['bodrum', 'fethiye', 'marmaris'] },
  { code: '49', plate: 49, name: 'Muş', region: 'Doğu Anadolu', aliases: [] },
  { code: '50', plate: 50, name: 'Nevşehir', region: 'İç Anadolu', aliases: ['kapadokya'] },
  { code: '51', plate: 51, name: 'Niğde', region: 'İç Anadolu', aliases: [] },
  { code: '52', plate: 52, name: 'Ordu', region: 'Karadeniz', aliases: [] },
  { code: '53', plate: 53, name: 'Rize', region: 'Karadeniz', aliases: [] },
  { code: '54', plate: 54, name: 'Sakarya', region: 'Marmara', aliases: ['adapazari', 'adapazarı'] },
  { code: '55', plate: 55, name: 'Samsun', region: 'Karadeniz', aliases: [] },
  { code: '56', plate: 56, name: 'Siirt', region: 'Güneydoğu Anadolu', aliases: [] },
  { code: '57', plate: 57, name: 'Sinop', region: 'Karadeniz', aliases: [] },
  { code: '58', plate: 58, name: 'Sivas', region: 'İç Anadolu', aliases: [] },
  { code: '59', plate: 59, name: 'Tekirdağ', region: 'Marmara', aliases: ['corlu', 'çorlu'] },
  { code: '60', plate: 60, name: 'Tokat', region: 'Karadeniz', aliases: [] },
  { code: '61', plate: 61, name: 'Trabzon', region: 'Karadeniz', aliases: ['ts'] },
  { code: '62', plate: 62, name: 'Tunceli', region: 'Doğu Anadolu', aliases: ['dersim'] },
  { code: '63', plate: 63, name: 'Şanlıurfa', region: 'Güneydoğu Anadolu', aliases: ['urfa'] },
  { code: '64', plate: 64, name: 'Uşak', region: 'Ege', aliases: [] },
  { code: '65', plate: 65, name: 'Van', region: 'Doğu Anadolu', aliases: [] },
  { code: '66', plate: 66, name: 'Yozgat', region: 'İç Anadolu', aliases: [] },
  { code: '67', plate: 67, name: 'Zonguldak', region: 'Karadeniz', aliases: [] },
  { code: '68', plate: 68, name: 'Aksaray', region: 'İç Anadolu', aliases: [] },
  { code: '69', plate: 69, name: 'Bayburt', region: 'Karadeniz', aliases: [] },
  { code: '70', plate: 70, name: 'Karaman', region: 'İç Anadolu', aliases: [] },
  { code: '71', plate: 71, name: 'Kırıkkale', region: 'İç Anadolu', aliases: [] },
  { code: '72', plate: 72, name: 'Batman', region: 'Güneydoğu Anadolu', aliases: [] },
  { code: '73', plate: 73, name: 'Şırnak', region: 'Güneydoğu Anadolu', aliases: [] },
  { code: '74', plate: 74, name: 'Bartın', region: 'Karadeniz', aliases: [] },
  { code: '75', plate: 75, name: 'Ardahan', region: 'Doğu Anadolu', aliases: [] },
  { code: '76', plate: 76, name: 'Iğdır', region: 'Doğu Anadolu', aliases: [] },
  { code: '77', plate: 77, name: 'Yalova', region: 'Marmara', aliases: [] },
  { code: '78', plate: 78, name: 'Karabük', region: 'Karadeniz', aliases: ['safranbolu'] },
  { code: '79', plate: 79, name: 'Kilis', region: 'Güneydoğu Anadolu', aliases: [] },
  { code: '80', plate: 80, name: 'Osmaniye', region: 'Akdeniz', aliases: [] },
  { code: '81', plate: 81, name: 'Düzce', region: 'Karadeniz', aliases: [] }
]);

export const CITIES_BY_CODE = new Map(
  TURKEY_CITIES.map((city) => [city.code, city])
);

const TURKISH_ASCII_MAP = {
  ç: 'c',
  ğ: 'g',
  ı: 'i',
  ö: 'o',
  ş: 's',
  ü: 'u',
  â: 'a',
  î: 'i',
  û: 'u'
};

/**
 * Normalizes Turkish text safely using tr-TR locale rules before folding
 * diacritics to canonical ASCII lowercase for resilient city matching.
 *
 * Handles JavaScript's notorious İ (U+0130) and I (U+0049) edge cases.
 */
export function normalizeTurkishText(input) {
  if (typeof input !== 'string') return '';
  return input
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(/i\u0307/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[çğıöşüâîû]/g, (ch) => TURKISH_ASCII_MAP[ch] ?? ch)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Formats a numeric or string plate code into 2-digit string ("01".."81"),
 * or returns null if invalid.
 */
export function normalizePlateCode(value) {
  if (value === null || value === undefined) return null;
  const str = String(value).trim();
  if (!/^\d{1,2}$/.test(str)) return null;
  const num = Number.parseInt(str, 10);
  if (num < 1 || num > 81) return null;
  return String(num).padStart(2, '0');
}

// Build fast lookup tables for normalized city names & aliases
const NORMALIZED_TERM_TO_CITY = new Map();
const MULTI_WORD_TERMS = [];

for (const city of TURKEY_CITIES) {
  const terms = [city.name, ...city.aliases];
  for (const term of terms) {
    const normalized = normalizeTurkishText(term);
    if (!normalized) continue;
    NORMALIZED_TERM_TO_CITY.set(normalized, city);
    if (normalized.includes(' ')) {
      MULTI_WORD_TERMS.push({ term: normalized, city });
    }
  }
}

// Sort multi-word terms longest first
MULTI_WORD_TERMS.sort((a, b) => b.term.length - a.term.length);

// Join command keywords, matched against normalizeTurkishText() output so that
// "!KATİL", "!Katıl", "/şehir" and "!katil:34" all resolve identically. The keyword
// must be followed by a separator, so chat words like "sehirde", "ilk" or
// "katilmak" are never treated as commands.
const JOIN_COMMAND_REGEX = /^(?:katil|sehir|il|join|city) (.+)$/;

/**
 * Resolves an explicit command argument or REST `cityCode` value
 * ("34", "6", "İstanbul", "urfa") to a province, or null.
 */
export function resolveCity(value) {
  if (value === null || value === undefined) return null;
  const plateCode = normalizePlateCode(value);
  if (plateCode) return CITIES_BY_CODE.get(plateCode) || null;
  const normalized = normalizeTurkishText(String(value));
  return NORMALIZED_TERM_TO_CITY.get(normalized) || null;
}

/**
 * Same as resolveCity(), returning the 2-digit plate code ("01".."81") or null.
 */
export function resolveCityCode(value) {
  return resolveCity(value)?.code ?? null;
}

/**
 * Extracts a Turkish province from a viewer comment.
 * Supports:
 *  - Explicit commands: "!katil İstanbul", "!katıl 34", "!sehir Ankara", "!şehir izmir"
 *  - Exact plate codes: "34", "06", "81"
 *  - Plain city names or aliases in natural chat: "İstanbul!", "Şanlıurfa buraya", "urfa", "antep"
 */
export function matchCityFromComment(rawText) {
  if (typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // 1. Explicit command (!katil / !katıl / !sehir / !şehir / !il / !join / !city)
  const hasCommandPrefix = /^[!/]/.test(trimmed);
  const cmdMatch = normalizeTurkishText(trimmed.replace(/^[!/]+/, '')).match(JOIN_COMMAND_REGEX);
  if (cmdMatch) {
    const normalizedArg = cmdMatch[1];
    const direct = resolveCity(normalizedArg);
    if (direct) return direct;

    const cmdTokens = normalizedArg.split(' ').filter(Boolean);
    // A plate code is only accepted as the first argument of a prefixed
    // command ("!katil 34 hadi"): never later in the sentence, and never
    // after a bare word, since "il" / "şehir" are everyday Turkish
    // ("il 1. sırada", "şehir 10 numara").
    const firstTokenPlate = hasCommandPrefix ? normalizePlateCode(cmdTokens[0]) : null;
    if (firstTokenPlate) {
      return CITIES_BY_CODE.get(firstTokenPlate);
    }
    for (const token of cmdTokens) {
      if (NORMALIZED_TERM_TO_CITY.has(token)) {
        return NORMALIZED_TERM_TO_CITY.get(token);
      }
    }
  }

  // 2. Standalone plate number (e.g., "34", "06", "61")
  const standalonePlate = normalizePlateCode(trimmed.replace(/^[#!]+/, ''));
  if (standalonePlate && CITIES_BY_CODE.has(standalonePlate)) {
    return CITIES_BY_CODE.get(standalonePlate);
  }

  // 3. Normalized full text or multi-word aliases
  const normalized = normalizeTurkishText(trimmed);
  if (!normalized) return null;

  if (NORMALIZED_TERM_TO_CITY.has(normalized)) {
    return NORMALIZED_TERM_TO_CITY.get(normalized);
  }

  for (const entry of MULTI_WORD_TERMS) {
    const padded = ` ${normalized} `;
    if (padded.includes(` ${entry.term} `)) {
      return entry.city;
    }
  }

  // 4. Whole-token scan (safe against partial-word false positives like "ist" in "isterim")
  const tokens = normalized.split(' ').filter(Boolean);
  for (const token of tokens) {
    if (NORMALIZED_TERM_TO_CITY.has(token)) {
      return NORMALIZED_TERM_TO_CITY.get(token);
    }
  }

  return null;
}
