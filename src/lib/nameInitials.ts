// Adapted from Atrium Desktop's start_layout.cpp (see public/assets/Atrium-LICENSE.txt).
// GB2312 level one is ordered by pronunciation. Level two is ordered by radical.
const pinyinRanges = [
  [0xb0a1, 'a'], [0xb0c5, 'b'], [0xb2c1, 'c'], [0xb4ee, 'd'], [0xb6ea, 'e'],
  [0xb7a2, 'f'], [0xb8c1, 'g'], [0xb9fe, 'h'], [0xbbf7, 'j'], [0xbfa6, 'k'],
  [0xc0ac, 'l'], [0xc2e8, 'm'], [0xc4c3, 'n'], [0xc5b6, 'o'], [0xc5be, 'p'],
  [0xc6da, 'q'], [0xc8bb, 'r'], [0xc8f6, 's'], [0xcbfa, 't'], [0xcdda, 'w'],
  [0xcef4, 'x'], [0xd1b9, 'y'], [0xd4d1, 'z'],
] as const;

function buildPinyinInitials() {
  const decoder = new TextDecoder('gbk');
  const initials = new Map<string, string>();
  for (const [index, [start, letter]] of pinyinRanges.entries()) {
    const end = pinyinRanges[index + 1]?.[0] ?? 0xd7fa;
    const bytes: number[] = [];
    for (let code = start; code < end; code++) {
      const trail = code & 0xff;
      if (trail >= 0xa1 && trail <= 0xfe) bytes.push(code >> 8, trail);
    }
    for (const ch of decoder.decode(Uint8Array.from(bytes))) initials.set(ch, letter);
  }
  return initials;
}

let pinyin: Map<string, string> | undefined;

// Compare the beginning of the initials, including word boundaries and camel case.
// Return early on a mismatch so most unrelated files only cost one character.
export function matchesNameInitials(name: string, needle: string): boolean {
  if (!/^[a-z0-9]+$/.test(needle)) return false;
  let matched = 0;
  let wordStart = true;
  let previousLower = false;
  for (const ch of name) {
    let initial: string | undefined;
    if (ch >= '一' && ch <= '\u9fff') {
      pinyin ??= buildPinyinInitials();
      initial = pinyin.get(ch);
      if (!initial) return false;
      wordStart = true;
    } else if (/[a-z0-9]/i.test(ch)) {
      if (wordStart || (previousLower && /[A-Z]/.test(ch))) initial = ch.toLowerCase();
      wordStart = false;
    } else {
      wordStart = true;
    }
    previousLower = /[a-z]/.test(ch);
    if (initial !== undefined) {
      if (initial !== needle[matched]) return false;
      if (++matched === needle.length) return true;
    }
  }
  return false;
}
