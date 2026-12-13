import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TURKEY_CITIES } from '../server/cities-data.js';
// Browser module: importing it only defines functions (no DOM access at load).
import { withDative } from '../public/js/hud-controller.js';

describe('withDative(): Turkish dative suffix for city names (public/js/hud-controller.js)', () => {
  it('follows vowel harmony and adds the buffer "y" after a vowel', () => {
    const cases = {
      İstanbul: "İstanbul'a",
      İzmir: "İzmir'e",
      Ankara: "Ankara'ya",
      Rize: "Rize'ye",
      Iğdır: "Iğdır'a",
      Gümüşhane: "Gümüşhane'ye",
      Muğla: "Muğla'ya",
      Şanlıurfa: "Şanlıurfa'ya",
      Diyarbakır: "Diyarbakır'a",
      Çorum: "Çorum'a",
      Ordu: "Ordu'ya",
      Düzce: "Düzce'ye",
      Kırklareli: "Kırklareli'ye",
      Van: "Van'a",
      Muş: "Muş'a",
      Bitlis: "Bitlis'e",
      Ünye: "Ünye'ye",
      Hakkari: "Hakkari'ye",
      Hakkâri: "Hakkâri'ye",
      Elazığ: "Elazığ'a",
      Kütahya: "Kütahya'ya",
      // No province ends on ü; districts cover the front-rounded vowel.
      Göynük: "Göynük'e",
      Ürgüp: "Ürgüp'e"
    };
    for (const [name, expected] of Object.entries(cases)) {
      assert.equal(withDative(name), expected, name);
    }
  });

  it("gives every one of the 81 provinces a valid suffix ('a, 'e, 'ya, 'ye)", () => {
    for (const city of TURKEY_CITIES) {
      const result = withDative(city.name);
      assert.ok(result.startsWith(`${city.name}'`), city.name);
      assert.match(result.slice(city.name.length), /^'(y?[ae])$/, city.name);
      const endsWithVowel = /[aıoueiöüâîû]$/i.test(city.name.toLocaleLowerCase('tr-TR'));
      assert.equal(result.includes("'y"), endsWithVowel, `${city.name}: buffer y only after a vowel`);
    }
  });

  it('handles empty and padded input', () => {
    assert.equal(withDative(''), '');
    assert.equal(withDative(null), '');
    assert.equal(withDative('  İzmir '), "İzmir'e");
  });
});
