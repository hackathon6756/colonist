// Deep Cut answer matching. Loaded before the main game script.
// Everything here is exposed on window (norm, match, buildPrompt, ...).
//
// IMPORTANT: norm() output for an answer's main name is the key stored in Supabase
// (dc_answers). Never change what norm() returns. All the extra forgiveness lives in
// mkey() and the per-prompt index, which are only used for matching.
(function (W) {
  'use strict';

  // ---------- the stable key (do not change) ----------
  const deacc = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const singular = w => w.length <= 3 ? w
    : /ies$/.test(w) && w.length > 4 ? w.slice(0, -3) + 'y'
    : /(ches|shes|sses|xes|zes|oes)$/.test(w) ? w.slice(0, -2)
    : /[^s]s$/.test(w) ? w.slice(0, -1) : w;
  const STOP = new Set(['the', 'a', 'an']);
  function norm(s, strip) {
    let t = deacc(String(s).toLowerCase()).replace(/&/g, ' and ').replace(/\+\+/g, ' plus plus').replace(/\+/g, ' plus ').replace(/#/g, ' sharp').replace(/['\u2019`\u00b4.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    if (strip) for (const w of strip) t = (' ' + t + ' ').replace(' ' + w + ' ', ' ').trim();
    const words = t.split(' ').filter(Boolean);
    while (words.length > 1 && STOP.has(words[0])) words.shift();
    return words.map(singular).join(' ');
  }
  const squash = k => k.replace(/ /g, '');
  const skel = k => { const s = squash(k).replace(/(.)\1+/g, '$1'); return s[0] + s.slice(1).replace(/[aeiouy]/g, '').replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/(.)\1+/g, '$1'); };
  function osa(a, b, max) { // plain optimal string alignment distance with early exit
    const n = a.length, m = b.length; if (Math.abs(n - m) > max) return max + 1;
    let p2 = null, p = Array.from({ length: m + 1 }, (_, j) => j);
    for (let i = 1; i <= n; i++) {
      const c = [i]; let lo = i;
      for (let j = 1; j <= m; j++) {
        let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
        c.push(v); if (v < lo) lo = v;
      }
      if (lo > max) return max + 1;
      p2 = p; p = c;
    }
    return p[m];
  }


  // ---------- matching-only normalisation ----------
  // Everything below only decides WHICH answer a typed string means. It never changes item.key.

  // norm() without the plural-stripping, so typos near an "s" still line up ("barbadose", "texass", "zues")
  function normRaw(s, strip) {
    let t = deacc(String(s).toLowerCase()).replace(/&/g, ' and ').replace(/\+\+/g, ' plus plus').replace(/\+/g, ' plus ').replace(/#/g, ' sharp').replace(/['\u2019`\u00b4.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    if (strip) for (const w of strip) t = (' ' + t + ' ').replace(' ' + w + ' ', ' ').trim();
    const words = t.split(' ').filter(Boolean);
    while (words.length > 1 && STOP.has(words[0])) words.shift();
    return words.join(' ');
  }
  // letters NFD can't split, so "Øresund" and "oresund" meet
  const TRANS = { 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'ı': 'i', '×': 'x' };
  const translit = s => String(s).toLowerCase().replace(/[ßæœøłđðþı×]/g, c => TRANS[c]);
  const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
  const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16 };
  const ONE_W = Object.keys(ONES), TEN_W = { 2: 'twenty', 3: 'thirty', 4: 'forty', 5: 'fifty', 6: 'sixty', 7: 'seventy', 8: 'eighty', 9: 'ninety' };
  // word swaps applied after norm(); singular keys work because norm() already singularised
  const ABBR = { mt: 'mount', mtn: 'mountain', st: 'saint', ste: 'saint', ft: 'fort', dr: 'doctor', mr: 'mister', mrs: 'missus', vs: 'versus', bro: 'brother', bros: 'brother', univ: 'university', uni: 'university', intl: 'international', natl: 'national', np: 'national park', utd: 'united', n: 'and', jr: '', sr: '', esq: '',
    wolve: 'wolf', wolves: 'wolf', knive: 'knife', knives: 'knife', halve: 'half', shelve: 'shelf', calve: 'calf', elve: 'elf', elves: 'elf', loave: 'loaf', thieve: 'thief', mice: 'mouse', geese: 'goose', teeth: 'tooth', feet: 'foot', children: 'child', men: 'man', women: 'woman', people: 'person', oxen: 'ox', cacti: 'cactu', fungi: 'fungu', octopi: 'octopu' };
  const ROMAN = /^(x{0,3})(ix|iv|v?i{0,3})$/;
  const roman = w => { if (!w || !ROMAN.test(w)) return null; let v = 0; const R = { i: 1, v: 5, x: 10 }; for (let i = 0; i < w.length; i++) { const a = R[w[i]], b = R[w[i + 1]] || 0; v += a < b ? -a : a; } return v > 0 && v < 40 ? v : null; };
  // number words and roman numerals -> digits ("seven up" -> "7 up", "twenty one pilots" -> "21 pilots", "henry viii" -> "henry 8")
  function numerals(words) {
    const out = [];
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (w in ONES || w in TENS) {
        let total = 0, cur = 0, j = i, any = false;
        for (; j < words.length; j++) {
          const x = words[j];
          if (x in ONES && (!any || cur % 10 === 0 && !(ONES[x] >= 10 && cur % 100 !== 0))) { if (any && ONES[x] === 0) break; cur += ONES[x]; any = true; }
          else if (x in TENS && (!any || cur % 100 === 0)) { cur += TENS[x]; any = true; }
          else if (x === 'hundred' && any) cur = cur * 100;
          else if (x === 'thousand' && any) { total += (cur || 1) * 1000; cur = 0; }
          else if (x === 'and' && any && j + 1 < words.length && (words[j + 1] in ONES || words[j + 1] in TENS)) continue;
          else break;
        }
        out.push(String(total + cur)); i = j - 1; continue;
      }
      if (w in ORD) { out.push(String(ORD[w])); continue; }
      const o = /^(\d+)(st|nd|rd|th)$/.exec(w); if (o) { out.push(o[1]); continue; }
      const r = roman(w); if (r !== null) { out.push(String(r)); continue; }
      out.push(w);
    }
    return out;
  }
  // matching key: norm() plus abbreviations, irregular plurals, number words and roman numerals
  function mkey(s, strip, raw) {
    let words = (raw ? normRaw : norm)(translit(s), strip).split(' ').filter(Boolean);
    words = words.flatMap(w => (w in ABBR ? ABBR[w] : w).split(' ')).filter(Boolean);
    words = numerals(words);
    while (words.length > 1 && STOP.has(words[0])) words.shift();
    return words.join(' ');
  }
  // digits back to words, for names that spell their number ("mew 2" -> "mew two")
  const spell = k => k.replace(/\b\d{1,2}\b/g, d => { const n = +d; return n < 20 ? ONE_W[n] : TEN_W[Math.floor(n / 10)] + (n % 10 ? ' ' + ONE_W[n % 10] : ''); });
  // drop filler words anywhere ("lord of the rings" ~ "lord rings", "mac and cheese" ~ "mac n cheese")
  const FILL = new Set(['the', 'a', 'an', 'of', 'and', 'in', 'on', 'at', 'to']);
  const loose = k => { const w = k.split(' ').filter(x => !FILL.has(x)); return w.length ? w.join(' ') : k; };
  // spelling skeleton: same letters modulo ph/f, ck/k and doubled letters ("alfa", "lamma", "pariss")
  const plKey = sq => sq.replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/([^ix0-9])\1+/g, '$1'); // ii/iii stay apart (Henry II, Henry III), and digits never merge (Apollo 1 is not Apollo 11)
  // a mistyped "the" in front ("teh office", "thee prodigy", "thecure")
  const THE_TYPO = new Set(['teh', 'hte', 'th', 'thw', 'tge', 'thee', 'tje', 'rhe', 'yhe', 'tthe', 'thhe', 'thr', 'tbe', 'tye', 'tne', 'ghe', 'fhe', 'tme', 'ehe', 'thd', 'ths']);

  // ---------- keyboard / sound-alike costs ----------
  const ROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  const ADJ = new Set();
  ROWS.forEach((row, r) => { for (let i = 0; i < row.length; i++) {
    const c = row[i], nb = [row[i - 1], row[i + 1]];
    if (r > 0) nb.push(ROWS[r - 1][i], ROWS[r - 1][i + 1]);
    if (r < ROWS.length - 1) nb.push(ROWS[r + 1][i - 1], ROWS[r + 1][i]);
    for (const d of nb) if (d) ADJ.add(c + d);
  } });
  const SOUND_C = new Set(['ck', 'kc', 'cs', 'sc', 'sz', 'zs', 'iy', 'yi', 'kq', 'qk', 'fv', 'vf', 'gj', 'jg', 'xz', 'zx']);
  const SOUND_V = new Set(['ei', 'ie', 'oa', 'ao', 'ou', 'uo', 'ey', 'ye']);
  const subCost = (a, b) => a === b ? 0 : ADJ.has(a + b) ? 0.5 : SOUND_C.has(a + b) ? 0.6 : SOUND_V.has(a + b) ? 0.8 : 1;
  const cheapSub = (a, b) => a === b || ADJ.has(a + b) || SOUND_C.has(a + b);
  const indel = (s, i) => s[i] === 'h' || s[i] === s[i - 1] || s[i] === s[i + 1] ? 0.5 : 1; // doubled letters and h are cheap
  // weighted optimal string alignment: adjacent keys, sound-alikes, doubled letters and a stray h are cheap;
  // a swap costs a bit less than two edits
  function wosa(a, b, max) {
    const n = a.length, m = b.length;
    if (Math.abs(n - m) * 0.5 > max) return max + 1;
    let p2 = null, p = new Array(m + 1); p[0] = 0;
    for (let j = 1; j <= m; j++) p[j] = p[j - 1] + indel(b, j - 1);
    for (let i = 1; i <= n; i++) {
      const ai = a[i - 1], dCost = indel(a, i - 1);
      const c = new Array(m + 1); c[0] = p[0] + dCost; let lo = c[0];
      for (let j = 1; j <= m; j++) {
        const bj = b[j - 1];
        let v = Math.min(p[j] + dCost, c[j - 1] + indel(b, j - 1), p[j - 1] + subCost(ai, bj));
        if (p2 && i > 1 && j > 1 && ai === b[j - 2] && a[i - 2] === bj && ai !== bj) v = Math.min(v, p2[j - 2] + 0.8);
        c[j] = v; if (v < lo) lo = v;
      }
      if (lo > max) return max + 1;
      p2 = p; p = c;
    }
    return p[m];
  }
  // how much slack a word of this length gets (L = the shorter of the two spellings, no spaces)
  const budget = L => L <= 3 ? 0 : L <= 5 ? 1 : L <= 8 ? 1.5 : L <= 11 ? 2 : L <= 15 ? 3 : 3.5;
  // the old allowance (kept for anything that still calls it)
  const allow = L => L <= 3 ? 0 : L <= 7 ? 1 : L <= 11 ? 2 : 3;
  const collapse = s => s.replace(/([^ix0-9])\1+/g, '$1'); // digits never collapse: 11 is not 1
  const digits = s => (s.match(/\d+/g) || []).join(',');

  // short words (4-5 letters) only forgive one small slip, never a plain wrong first letter:
  // "zues"->zeus, "itsly"->italy, "chna"->china, but not "iraq"->iran, "sedan"->sudan, "malta"->mali
  function shortSlip(a, b) {
    if (a === b) return true;
    const n = a.length, m = b.length;
    if (n === m) {
      const d = []; for (let i = 0; i < n; i++) if (a[i] !== b[i]) d.push(i);
      if (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]) return true; // swap
      if (d.length !== 1) return false;
      const p = d[0];
      if (cheapSub(a[p], b[p])) return true;
      return p >= 2 && m >= 5; // a plain wrong letter only deep inside a 5+ letter word
    }
    if (Math.abs(n - m) !== 1) return false;
    const [s, l] = n < m ? [a, b] : [b, a];
    let p = 0; while (p < s.length && s[p] === l[p]) p++;
    if (s.slice(p) !== l.slice(p + 1)) return false;
    if (l[p] === l[p - 1] || l[p] === l[p + 1] || (l[p] === 'h' && p > 0)) return true; // doubled letter or a stray h
    if (p === 0) return false;
    return n < m || m >= 5; // typed one letter short, or one extra letter in a 5+ letter word
  }
  // first letters: a slip on the first key is OK if it is an adjacent key or sounds alike, or a swap of the first two
  function startOk(a, b) {
    if (a[0] === b[0]) return true;
    if (cheapSub(a[0], b[0]) && a[1] === b[1]) return true;
    if (SOUND_V.has(a[0] + b[0]) && a[1] === b[1] && Math.min(a.length, b.length) >= 6) return true; // "ingland"
    if (a[0] === b[1] && a[1] === b[0]) return true;
    if (a[0] === 'h' && a[1] === b[0] || b[0] === 'h' && b[1] === a[0]) return true; // "rode" for rhode, "hermes" for ermes
    const L = Math.min(a.length, b.length);
    return L >= 7 && (a[0] === b[1] && a[1] === b[2] || a[1] === b[0] && a[2] === b[1]);
  }
  // cost of reading typed a as answer b (99 = not a slip)
  function slipCost(a, b, max) {
    if (a === b) return 0;
    if (digits(a) !== digits(b)) return 99; // "1985" is not "1984", "xbox 720" is not "xbox 360"
    if (collapse(a) === collapse(b)) return 0.5;
    const L = Math.min(a.length, b.length);
    if (L <= 3) return 99;
    if (!startOk(a, b)) return 99;
    if (L <= 5 || b.length <= 4) return shortSlip(a, b) ? Math.min(1, wosa(a, b, 1)) : 99;
    const B = Math.min(max, budget(L)), d = wosa(a, b, B);
    return d <= B ? d : 99;
  }
  // when both sides have the same number of words, each word must be a plausible slip of its partner
  // ("ingrid bergman" is not "ingmar bergman", "south carolina" is not "north carolina")
  function wordOk(w, x, extra, later) {
    if (w === x) return true;
    if (/\d/.test(w) || /\d/.test(x) || roman(w) !== null || roman(x) !== null) return false; // "part 2" is not "part 3", "ii" is not "iii"
    const L = Math.min(w.length, x.length);
    if (Math.max(w.length, x.length) <= 1) return false;
    if (later && (w === x.slice(1) || x === w.slice(1))) return true; // "palace f versailles", "hammer ro"
    if (extra && L >= 3 && phon(w) === phon(x)) return true; // "grate"/"great", "katie"/"katy", "ail"/"ale"
    if (L >= 4 && (x.startsWith(w) && /^(e?d|e?s|ing|e?r|n)$/.test(x.slice(w.length)) || w.startsWith(x) && /^(e?d|e?s|ing|e?r|n)$/.test(w.slice(x.length)))) return true; // "old fashion"
    // first letters: same, an adjacent key, swapped, or (3+ letters, or not the first word) one dropped/added
    const first = w[0] === x[0] || cheapSub(w[0], x[0]) && w.length > 1 && x.length > 1 || w[0] === x[1] && w[1] === x[0] || (L >= 3 || later) && (w[0] === x[1] || w[1] === x[0] || w === x.slice(1) || x === w.slice(1));
    if (!first) return false;
    if (L <= 5 && osa(w, x, 1) > 1) return false; // one slip per short word ("doom" is not "cook")
    const B = Math.max(1, budget(L)) + (extra ? 0.5 : 0);
    return wosa(w, x, B) <= B;
  }
  // a number word is never a typo of a different number: "eight" is not "eighty", "fifth" is not "fifteenth"
  const numV = w => ONES[w] ?? TENS[w] ?? ORD[w] ?? null;
  const numsOk = (A, B) => A.length !== B.length || A.every((w, i) => { const a = numV(w), b = numV(B[i]); return a === null || b === null || a === b; });
  const wordsOk = (A, B, extra) => numsOk(A, B) && (A.length < 2 || A.length !== B.length || A.every((w, i) => wordOk(w, B[i], extra, i > 0)));

  // ---------- sound-alike key ----------
  function phon(s) {
    let t = s.replace(/[^a-z]/g, '');
    if (!t) return '';
    t = t.replace(/^kn/, 'n').replace(/^gn/, 'n').replace(/^wr/, 'r').replace(/^ps/, 's').replace(/^x/, 's').replace(/mb$/, 'm')
      .replace(/ph/g, 'f').replace(/gh(?![aeiouy])/g, '').replace(/sch/g, 'sk').replace(/tch/g, 'ch').replace(/ck/g, 'k').replace(/q/g, 'k')
      .replace(/x/g, 'ks').replace(/z/g, 's').replace(/dg(?=[eiy])/g, 'j').replace(/c(?=[eiy])/g, 's').replace(/sh|ch/g, 'X').replace(/c/g, 'k')
      .replace(/th/g, '0').replace(/(.)h/g, '$1').replace(/w(?![aeiouy])/g, '').replace(/y/g, 'i');
    const first = /[aeiouh]/.test(t[0]) ? 'A' : t[0];
    return (first + t.slice(1).replace(/[aeiou]/g, '')).replace(/(.)\1+/g, '$1');
  }
  const firstVowels = s => (/[aeiouy]+/.exec(s) || [''])[0];

  // ---------- generic words ----------
  // words an answer may lose at either end ("Mount Everest" ~ "everest", "Sahara Desert" ~ "sahara", "FC Barcelona" ~ "barcelona")
  const OMIT = new Set(['mount', 'mountain', 'mountains', 'river', 'lake', 'desert', 'island', 'islands', 'isle', 'volcano', 'national', 'park', 'fc', 'afc', 'cf', 'sc', 'university', 'college', 'band', 'dinosaur', 'pokemon', 'nebula', 'constellation', 'airline', 'airlines', 'airway', 'airways', 'restaurant', 'store', 'game', 'brand', 'company', 'inc', 'corporation', 'corp', 'ltd', 'co', 'cloud', 'disease', 'stone', 'pose', 'campaign']);
  // extra words a player may add that the list does not have ("Nile River", "pumice stone", "Liverpool FC")
  const ADD = new Set([...OMIT, 'team', 'club', 'group', 'the', 'movie', 'film', 'show', 'series', 'franchise', 'character', 'breed', 'flavor', 'flavour', 'stone', 'rock']);
  // prompt words that also become optional extras ("Name a US state": "new york state"); not dropped from answers
  const PROMPT_ADD = new Set(['city', 'town', 'state', 'country', 'sea', 'ocean', 'language', 'sport', 'app', 'website', 'console', 'song', 'album', 'team']);
  // prompt nouns that may also be dropped from an answer ("Name a dog breed": "german shepherd dog")
  const PROMPT_NOUN = new Set(['dog', 'cat', 'tree', 'flower', 'cheese', 'shark', 'bird', 'fish', 'dinosaur', 'pasta', 'bread', 'soup', 'dance', 'sandwich', 'cocktail', 'fruit', 'vegetable', 'nut', 'herb', 'spice', 'gemstone', 'insect', 'cereal', 'candy', 'soda', 'chip', 'coffee', 'drink', 'sneaker', 'pizza', 'topping', 'sushi', 'condiment', 'toy', 'hairstyle', 'genre', 'instrument', 'bone', 'organ', 'muscle', 'disease', 'phobia', 'cloud', 'mineral', 'currency', 'fabric', 'job', 'vehicle', 'emotion', 'festival', 'battle', 'mob', 'item']);
  // single words that never identify an answer on their own
  const GENERIC = new Set(['man', 'woman', 'men', 'girl', 'boy', 'king', 'queen', 'lady', 'lord', 'sir', 'mister', 'doctor', 'saint', 'city', 'state', 'county', 'river', 'lake', 'mount', 'mountain', 'island', 'park', 'national', 'university', 'college', 'bridge', 'tower', 'palace', 'house', 'building', 'street', 'square', 'cathedral', 'church', 'temple', 'castle', 'museum', 'center', 'centre', 'stadium', 'hall', 'club', 'team', 'united', 'real', 'new', 'north', 'south', 'east', 'west', 'great', 'big', 'little', 'lil', 'the', 'and', 'of', 'de', 'la', 'le', 'el', 'van', 'von', 'da', 'di', 'du', 'del', 'san', 'santa', 'los', 'las', 'africa', 'america', 'asia', 'europe', 'sea', 'ocean', 'bay', 'gulf', 'world', 'day', 'night', 'black', 'white', 'red', 'blue', 'green', 'gold', 'silver', 'star', 'war', 'love', 'life', 'time', 'game', 'show', 'cake', 'pie', 'sauce', 'juice', 'tea', 'cream', 'chicken', 'beef', 'pork', 'fish', 'cheese', 'bread', 'salad', 'soup', 'roll', 'dog', 'cat', 'bird', 'tree', 'flower', 'shark', 'fruit', 'pepper', 'bean', 'nut', 'seed', 'oil', 'rice', 'potato', 'pasta', 'noodle', 'sandwich', 'burger', 'pizza', 'taco', 'stone', 'rock', 'jr', 'sr', 'part', 'battle', 'siege', 'pose', 'cloud', 'disease', 'airline', 'airway', 'super', 'mega', 'mini', 'pro', 'max', 'plus', 'one', 'air', 'mac', 'mc', 'fort', 'port', 'cape', 'mr', 'mrs', 'miss', 'missus', 'professor', 'captain', 'general', 'princess', 'prince', 'emperor', 'darth', 'baby', 'young', 'old', 'grand', 'royal', 'golden', 'iron', 'hot', 'cold', 'ice', 'fire', 'water', 'sun', 'moon', 'sweet', 'sour', 'diet', 'zero', 'classic', 'original', 'deluxe', 'special', 'french', 'american', 'english', 'italian', 'chinese', 'japanese', 'mexican', 'german', 'spanish', 'indian', 'greek', 'irish', 'british', 'russian', 'korean', 'thai', 'swiss']);
  // a long name may drop a last word this short ("tyrannosaurus rex", "mountain dew") or one of these
  const DROP_TAIL = new Set(['tower', 'building', 'republic', 'cathedral', 'palace', 'castle', 'temple', 'stadium', 'bridge', 'museum', 'center', 'abbey', 'basilica', 'monument', 'memorial', 'airlines', 'airways', 'university', 'college']);
  // ...but never these, they change what the thing is ("kansas" is not Kansas City, "mexico" is not Mexico City)
  const KEEP_TAIL = new Set(['city', 'state', 'county', 'island', 'islands', 'sea', 'ocean', 'bay', 'gulf', 'lake', 'river', 'mountain', 'mountains', 'falls', 'canyon', 'canal', 'park', 'valley', 'beach', 'springs', 'coast', 'heights', 'hills', 'creek', 'harbor', 'bowl', 'cup', 'jr', 'sr']);
  const HEAD_BAD = new Set(['new', 'the', 'of', 'and', 'de', 'la', 'el', 'le', 'san', 'santa', 'saint', 'st', 'north', 'south', 'east', 'west', 'upper', 'lower', 'great', 'little', 'big', 'los', 'las']);
  const PEOPLE = /president|rapper|singer|actor|actress|director|driver|player|\bqb|quarterback|all.?star|champ|scientist|painter|philosopher|author|writer|emperor|guitarist|\bdj|producer|youtuber|character|villain|hero|person|people|artist|athlete|comedian|chef|composer|musician|poet|inventor|explorer|leader|celebrit|wrestler|coach|pope|astronaut|first lad|founder|ceo|influencer|streamer|tennis|golfer|boxer|skater|swimmer|gymnast|\bgods?\b|goddess|monarch|ruler|dictator|pharaoh|apostle|prophet|disciple|entrepreneur|billionaire|tv host|chancellor|prime minister|olympian|footballer|pitcher|goalie|jockey/;
  const SUFFIX = new Set(['jr', 'sr', '2', '3', '4', '5']);

  // the better-known answers of every list, to recognise a typed string that is a real thing of its own
  // ("golf" is not gold, "indiana" is not the Indian Ocean, "mali" is not Malta). Obscure entries don't count.
  let KNOWN = null;
  function known() {
    if (KNOWN) return KNOWN;
    KNOWN = new Set();
    const D = W.DC_DATA || {};
    // main names of the top 30% of each list (at least 40), plus the aliases of the top 15
    const add = (s, i, n) => { if (!s || i >= Math.max(40, n * 0.3)) return; String(s).split('|').forEach((x, j) => { if (j && i >= 15) return; const a = squash(normRaw(x)); if (a) KNOWN.add(a); const b = squash(norm(x)); if (b) KNOWN.add(b); }); };
    for (const v of Object.values(D)) {
      if (!Array.isArray(v)) continue;
      v.forEach((x, i) => {
        if (typeof x === 'string') add(x, i, v.length);
        else if (x && Array.isArray(x.answers)) x.answers.forEach((a, j) => add(a, j, x.answers.length));
        else if (x && typeof x === 'object') { add(x.n, i, v.length); add(x.cap, i, v.length); }
      });
    }
    return KNOWN;
  }
  // build the list of everything typed-text-shaped in the background, so the first answer is instant
  if (typeof setTimeout === 'function' && W.document) setTimeout(() => { try { known(); } catch (e) { /* data not loaded */ } }, 800);

  // ---------- per-prompt matcher ----------
  function buildPrompt(def) {
    const items = def.answers.map((a, i) => {
      const names = a.split('|').map(x => x.trim()).filter(Boolean);
      return { i, name: names[0], names, key: norm(names[0], def.strip) };
    });
    const keys = []; // {k, sq, sk, it}
    const seen = new Map();
    for (const it of items) for (const n of it.names) {
      const k = norm(n, def.strip); if (!k || seen.has(k)) continue;
      seen.set(k, it); keys.push({ k, sq: squash(k), sk: skel(k), it });
    }
    // estimated popularity: Zipf over the ranked list
    const a = 1.6, w = items.map((_, i) => 1 / Math.pow(i + 1, a)), sum = w.reduce((x, y) => x + y, 0);
    items.forEach((it, i) => it.est = w[i] / sum);
    const P = { ...def, items, keys, seen };
    // the typo index is built while the player reads the prompt, not when they hit enter
    if (W.document && typeof setTimeout === 'function') setTimeout(() => { try { index(P); } catch (e) { /* matched later */ } }, 30);
    return P;
  }

  // the spellings of one name we match against
  const nameKeys = (n, strip) => { const ks = [norm(n, strip), mkey(n, strip), mkey(n, strip, true), ...(strip ? [mkey(n), mkey(n, null, true)] : [])].filter(Boolean); return [...new Set([...ks, ...ks.map(loose)])]; };

  // built lazily the first time a prompt is matched against
  function index(P) {
    if (P._mx) return P._mx;
    const strip = P.strip;
    const about = ((P.id || '') + ' ' + (P.prompt || '')).toLowerCase().replace(/_/g, ' ');
    const people = PEOPLE.test(about), fictional = /character|villain|hero/.test(about), K = known();
    const pw = norm(String(P.prompt || '').replace(/united states|\bU\.?S\.?A?\b/gi, ' ')).split(' ');
    const add = new Set([...ADD, ...pw.filter(x => PROMPT_ADD.has(x) || PROMPT_NOUN.has(x))]);
    const omit = new Set([...OMIT, ...pw.filter(x => PROMPT_NOUN.has(x))]);
    const real = new Map();    // squashed spelling -> item (first, i.e. most popular, wins)
    const pl = new Map();      // spelling skeleton -> item
    const bag = new Map();     // sorted words -> Set(items), for any word order
    const der = new Map();     // squashed derived key -> { k, items:Set, ask }
    const pool = [];           // fuzzy pool: { sq, w, items, d, ph }
    const putReal = (k, it, r) => { // r: 0 = the name as listed, 1 = a rewritten spelling of it
      const sq = squash(k); if (!sq) return;
      const e = real.get(sq);
      if (!e) { const x = { sq, w: k.split(' '), items: [it], r: [r], d: 0, ph: phon(sq) }; real.set(sq, x); pool.push(x); }
      else { const j = e.items.indexOf(it); if (j < 0) { e.items.push(it); e.r.push(r); } else if (r < e.r[j]) e.r[j] = r; } // two answers spelled alike ("Saint John", "St. John's")
      if (sq.length >= 4) { const pk = plKey(sq), o = pl.get(pk); if (!o || r < o.r) pl.set(pk, { it, r }); }
      const ws = k.split(' '); if (ws.length > 1) { const b = ws.slice().sort().join(' '); if (!bag.has(b)) bag.set(b, new Set()); bag.get(b).add(it); }
    };
    const putDer = (k, it, ask, exactOnly) => {
      const sq = squash(k); if (!sq || sq.length < 3) return;
      let e = der.get(sq); if (!e) der.set(sq, e = { k, strong: new Set(), weak: new Set(), fz: false });
      (ask ? e.weak : e.strong).add(it); if (!exactOnly) e.fz = true;
    };
    for (const it of P.items) {
      for (const n of it.names) { const k0 = norm(n, strip); for (const k of nameKeys(n, strip)) putReal(k, it, k === k0 ? 0 : 1); }
      for (const n of it.names) {
        const w = loose(mkey(n, strip)).split(' ');
        // generic words at either end ("mount everest" -> "everest", "university of michigan" -> "michigan")
        const c = w.slice(); let ch = false;
        for (let g = 0; g < 2; g++) {
          if (c.length > 1 && omit.has(c[0])) { c.shift(); ch = true; }
          if (c.length > 1 && omit.has(c[c.length - 1])) { c.pop(); ch = true; }
        }
        const cj = c.join(' ');
        if (ch && squash(cj).length >= 5 && !(c.length === 1 && GENERIC.has(cj))) putDer(cj, it, false);
        // a long name without its last word ("tyrannosaurus rex", "grand theft auto", "eiffel tower", "salt lake city")
        if (w.length >= 2) {
          const head = w.slice(0, -1), tail = w[w.length - 1], hs = squash(head.join(' '));
          const tailOk = (/\d/.test(tail) ? /^\d{3,}$/.test(tail) : true) && (tail === 'city' ? head.length >= 2 : !KEEP_TAIL.has(tail) && (tail.length <= 4 || DROP_TAIL.has(tail)));
          if (tailOk && !HEAD_BAD.has(head[head.length - 1]))
            if (head.length >= 2 ? hs.length >= 6 : (!people && hs.length >= 6 && !GENERIC.has(head[0]))) putDer(head.join(' '), it, head.length < 2 && tail.length <= 4 && !/\d/.test(tail) && K.has(hs)); // "almond" is a nut, not Almond Joy
        }
      }
      // one word of a longer name: surname (people), first name (people), or a shared word that is worth a question
      const main = mkey(it.name, strip).split(' ').filter(x => !SUFFIX.has(x));
      if (main.length >= 2) {
        const last = main[main.length - 1], first = main[0];
        if (!GENERIC.has(last) && last.length >= 3 && !/\d/.test(last)) putDer(last, it, !people);
        if (!GENERIC.has(first) && first.length >= 4 && !/\d/.test(first)) putDer(first, it, !fictional, true); // a lone first name only names a fictional character ("kylo"); exact only
        if (people && main.length >= 3) { putDer(first + ' ' + last, it, false); if (!HEAD_BAD.has(main[main.length - 2])) putDer(main.slice(-2).join(' '), it, false); }
      }
    }
    for (const sq of [...der.keys()]) if (real.has(sq)) der.delete(sq); // a real name always wins
    for (const [sq, e] of der) { // a key some answer fully owns beats words merely shared by others
      e.items = e.strong.size ? e.strong : e.weak; e.ask = !e.strong.size;
      if (e.ask && e.items.size < 2) { der.delete(sq); continue; }
      if (!e.fz) continue;
      pool.push({ sq, w: e.k.split(' '), items: [...e.items].sort((a, b) => a.i - b.i), r: [...e.items].map(() => 0), d: 0.3, ph: e.items.size === 1 ? phon(sq) : '', der: true });
    }
    const byPh = new Map();
    for (const x of pool) if (x.ph && x.sq.length >= 5) { if (!byPh.has(x.ph)) byPh.set(x.ph, []); byPh.get(x.ph).push(x); }
    return (P._mx = { real, pl, bag, der, pool, byPh, add, people });
  }

  const MARGIN = 0.5; // a second answer this close makes it a question, not a guess
  function decide(cands) {
    if (!cands.size) return null;
    const arr = [...cands].sort((a, b) => a[1] - b[1] || a[0].i - b[0].i);
    const b = arr[0][1], close = arr.filter(x => x[1] - b < MARGIN);
    if (close.length === 1) return { item: arr[0][0], fixed: true };
    return { ambiguous: close.slice(0, 3).map(x => x[0]) };
  }

  // the spellings of what the player typed, most faithful first
  function queries(raw, strip, X) {
    const base = [norm(raw, strip), mkey(raw, strip), mkey(raw, strip, true)].filter(Boolean);
    base.push(spell(base[2] || base[0] || ''));
    if (strip) base.push(mkey(raw, null, true)); // "got cheese" -> goat cheese even though "cheese" is stripped
    const qs = [];
    const put = q => { if (q && !qs.includes(q)) qs.push(q); };
    for (const q of base) put(q);
    for (const q of base) { const l = loose(q); if (l.includes(' ') || !q.includes(' ') || q.split(' ').every(w => w === l || STOP.has(w) || w === 'and')) put(l); } // "to knot" must not shrink to "knot"
    for (const q of qs.slice()) {
      const w = q.split(' ');
      if (w.length > 1 && THE_TYPO.has(w[0])) put(w.slice(1).join(' '));
      if (/^the[a-z]{3,}/.test(w[0])) put([w[0].slice(3), ...w.slice(1)].join(' '));
    }
    // and without generic words the player added ("nile river", "chicago city", "liverpool fc")
    const cut = [];
    for (const q of qs) {
      const w = q.split(' '); let ch = false;
      for (let g = 0; g < 2; g++) {
        if (w.length > 1 && X.add.has(w[0])) { w.shift(); ch = true; }
        if (w.length > 1 && X.add.has(w[w.length - 1])) { w.pop(); ch = true; }
      }
      const c = w.join(' ');
      if (ch && !qs.includes(c) && !cut.includes(c)) cut.push(c);
    }
    return [qs, cut];
  }

  function fuzzy(X, qs, isKnown, cands) {
    const note = (it, c) => { if (!cands.has(it) || cands.get(it) > c) cands.set(it, c); };
    for (const q of qs) {
      const qsq = squash(q), qw = q.split(' '), nw = qw.length;
      if (qsq.length <= 3) continue;
      for (const x of X.pool) {
        if (nw > x.w.length) continue; // an extra word ("Washington DC") is a different thing, not a typo
        const L = Math.min(qsq.length, x.sq.length), bud = L <= 5 ? 1 : budget(L);
        if (Math.abs(x.sq.length - qsq.length) > bud * 2) continue;
        const c = slipCost(qsq, x.sq, bud);
        if (c > bud) continue;
        if (isKnown && (c > 1 || L <= 6)) continue; // typed a different real thing ("golf" is not gold)
        if (!wordsOk(qw, x.w, false)) continue;
        x.items.forEach((it, j) => note(it, c + x.d + 0.5 * x.r[j]));
      }
    }
  }
  function soundAlike(X, qs, isKnown, cands) {
    const note = (it, c) => { if (!cands.has(it) || cands.get(it) > c) cands.set(it, c); };
    for (const q of qs) {
      const qsq = squash(q); if (qsq.length < 5) continue;
      const hits = X.byPh.get(phon(qsq)); if (!hits) continue;
      const qw = q.split(' ');
      for (const x of hits) {
        if (qw.length > x.w.length) continue;
        if (digits(qsq) !== digits(x.sq)) continue;
        const L = Math.min(qsq.length, x.sq.length);
        if (L <= 7 && firstVowels(qsq) !== firstVowels(x.sq)) continue; // "sedan" is not "sudan"
        const bud = budget(L) + (L >= 8 ? 1 : 0.5), c = wosa(qsq, x.sq, bud);
        if (c > bud || isKnown && L <= 8 || !wordsOk(qw, x.w, true)) continue; // "sardinia" is not a sardine
        x.items.forEach((it, j) => note(it, c + x.d + 0.5 * x.r[j]));
      }
    }
  }

  function match(P, raw) {
    const k = norm(raw, P.strip);
    if (!k) return { none: true };
    // 1. exactly a listed name (the original rule)
    const exact = P.seen.get(k) || P.keys.find(x => x.sq === squash(k))?.it;
    if (exact) return { item: exact, fixed: false };
    const X = index(P);
    const [qs, cut] = queries(raw, P.strip, X);
    const all = [...qs, ...cut];
    // 2. the same name written differently ("seven up", "mt everest", "lord of rings", "nile river", "alfa")
    for (const q of all) {
      const e = X.real.get(squash(q)); if (!e) continue;
      const best = Math.min(...e.r), its = e.items.filter((_, j) => e.r[j] === best);
      return its.length === 1 ? { item: its[0], fixed: true, via: 'alias' } : { ambiguous: its.slice(0, 3), via: 'alias' };
    }
    for (const q of all) { const s = squash(q); if (s.length >= 4) { const e = X.pl.get(plKey(s)); if (e) return { item: e.it, fixed: true, via: 'spelling' }; } }
    for (const q of all) { // any word order ("jordan michael")
      const ws = q.split(' '); if (ws.length < 2) continue;
      const b = X.bag.get(ws.slice().sort().join(' '));
      if (b && b.size === 1) return { item: [...b][0], fixed: true, via: 'order' };
    }
    // 3. part of a name: surname, a name without generic words, a long name without its tail
    for (const q of all) {
      const e = X.der.get(squash(q)); if (!e) continue;
      if (e.items.size === 1 && !e.ask) return { item: [...e.items][0], fixed: true, via: 'part' };
      if (e.items.size > 1) return { ambiguous: [...e.items].sort((a, b) => a.i - b.i).slice(0, 3), via: 'part' };
    }
    // 4. typos: weighted edit distance against every spelling (generic-word-trimmed input only if nothing else is close)
    const isKnown = known().has(squash(normRaw(raw))); // typed exactly some other real thing
    const cands = new Map();
    fuzzy(X, qs, isKnown, cands);
    if (!cands.size && cut.length) fuzzy(X, cut, isKnown, cands);
    let r = decide(cands);
    if (r) return (r.via = 'typo', r);
    // 5. sound-alikes ("fillipines", "katie perry"): same sound key, still roughly the same spelling
    soundAlike(X, all, isKnown, cands);
    r = decide(cands);
    return r ? (r.via = 'sound', r) : { none: true };
  }

  Object.assign(W, { deacc, singular, norm, squash, skel, osa, allow, buildPrompt, match });
  W.DCMatch = { deacc, singular, norm, normRaw, squash, skel, osa, allow, buildPrompt, match, mkey, loose, phon, wosa, index, known };
})(typeof window !== 'undefined' ? window : globalThis);
