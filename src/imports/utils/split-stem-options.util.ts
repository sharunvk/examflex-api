import { parseSourceOptions } from './source-option-alignment.util';

export interface StemAndOptions {
  stem: string;
  /** Options a–d in order, or empty when they cannot be read unambiguously. */
  options: string[];
}

// All four on one line; [ \t] keeps the match from spanning lines.
const INLINE_OPTIONS =
  /^[ \t]*\(a\)[ \t]*(.+?)[ \t]*\(b\)[ \t]*(.+?)[ \t]*\(c\)[ \t]*(.+?)[ \t]*\(d\)[ \t]*(.+?)[ \t]*$/im;
const FIRST_OPTION = /^\s*(?:\\item\[\(a\)\]|\(a\))/i;
const IMAGE = /!\[|\\includegraphics/;
const LIST_OPENER = /\\begin\{itemize\*?\}\s*$/;

/** Splits a parsed question block so a failed row opens prefilled in the admin. */
export function splitStemAndOptions(markdown?: string): StemAndOptions {
  const source = markdown ?? '';
  // Figures can sit in or below the options; splitting would misplace them.
  if (IMAGE.test(source)) {
    return { stem: source, options: [] };
  }

  // Listed options win: a one-line (a)-(d) may be statements in the stem.
  const parsed = parseSourceOptions(source);
  if (!parsed) {
    const inline = source.match(INLINE_OPTIONS);
    return inline?.index === undefined
      ? { stem: source, options: [] }
      : {
          stem: source.slice(0, inline.index).trim(),
          options: inline.slice(1, 5),
        };
  }

  const lines = source.split('\n');
  let start = lines.length - 1;
  while (start > 0 && !FIRST_OPTION.test(lines[start])) {
    start -= 1;
  }

  return {
    stem: lines
      .slice(0, start)
      .join('\n')
      .trim()
      .replace(LIST_OPENER, '')
      .trim(),
    options: [parsed.a, parsed.b, parsed.c, parsed.d].map(option =>
      option.replace(/\s*\\end\{itemize\*?\}[\s\S]*$/, '').trim(),
    ),
  };
}
