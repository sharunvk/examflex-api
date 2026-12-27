import { stripLatexToPlain } from './latex-fidelity.util';

/**
 * The source PDF is the source of truth for option labels and order.
 *
 * These helpers compare the enrich model's options with the options parsed
 * deterministically from the matched question markdown. They only ever
 * *repair* the model output when the PDF is unambiguous (all four options
 * identified). In every other case (image options, rewritten options from a
 * prompt enhancer, unparseable markdown) they leave the output untouched so
 * the existing pipeline behaviour is unchanged.
 */

const LABELS = ['a', 'b', 'c', 'd'] as const;
type OptionLabel = (typeof LABELS)[number];

export type SourceOptions = Record<OptionLabel, string>;

/** Minimum Dice similarity for a model option to count as "the same" PDF option. */
export const OPTION_MATCH_THRESHOLD = 0.8;

// Plain `(a) text` or Mathpix itemize `\item[(a)] text`.
const OPTION_LINE = /^\s*(?:\\item\[\(([a-dA-D])\)\]|\(([a-dA-D])\))\s*(.*)$/;
const LIST_WRAPPER_LINE = /^\s*\\(?:begin|end)\{itemize\*?\}\s*$/;

/**
 * Parses the (a)-(d) option block of a question. Returns null unless exactly
 * one a→b→c→d run is found at the end of the block. When the stem itself
 * lists (a)-(d) statements, the *last* run is the answer options.
 */
export function parseSourceOptions(
  questionMarkdown: string | undefined | null,
): SourceOptions | null {
  if (!questionMarkdown) {
    return null;
  }

  const lines = questionMarkdown.split('\n');
  const labelled: { line: number; label: OptionLabel; text: string }[] = [];

  lines.forEach((line, index) => {
    const match = line.match(OPTION_LINE);
    if (match) {
      labelled.push({
        line: index,
        label: (match[1] ?? match[2]).toLowerCase() as OptionLabel,
        text: match[3],
      });
    }
  });

  if (labelled.length < 4) {
    return null;
  }

  const tail = labelled.slice(-4);
  if (!tail.every((entry, position) => entry.label === LABELS[position])) {
    return null;
  }

  const result = {} as SourceOptions;

  tail.forEach((entry, position) => {
    const nextLine = position < 3 ? tail[position + 1].line : lines.length;
    const parts = [entry.text];

    // Continuation lines belong to the option until the first blank line.
    for (let index = entry.line + 1; index < nextLine; index += 1) {
      if (!lines[index].trim() || LIST_WRAPPER_LINE.test(lines[index])) {
        break;
      }
      parts.push(lines[index]);
    }

    result[entry.label] = parts.join(' ').trim();
  });

  return result;
}

export function normalizeOptionText(text: string, keepCase = false): string {
  const withoutImages = (text ?? '')
    .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
    .replace(/\\includegraphics(?:\[[^\]]*\])?\{[^}]*\}/g, ' ');

  const plain = stripLatexToPlain(withoutImages, keepCase).replace(
    /[^\p{L}\p{N}]+/gu,
    '',
  );
  return keepCase ? plain : plain.toLowerCase();
}

function bigrams(value: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (let index = 0; index < value.length - 1; index += 1) {
    const gram = value.slice(index, index + 2);
    counts.set(gram, (counts.get(gram) ?? 0) + 1);
  }
  return counts;
}

export function optionSimilarity(left: string, right: string): number {
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.length < 2 || right.length < 2) return 0;

  const leftGrams = bigrams(left);
  const rightGrams = bigrams(right);
  let overlap = 0;

  for (const [gram, count] of leftGrams) {
    overlap += Math.min(count, rightGrams.get(gram) ?? 0);
  }

  return (2 * overlap) / (left.length - 1 + (right.length - 1));
}

export interface AlignableOutput {
  options: { label: string; text: string }[];
  correctAnswer: string;
}

export interface AlignmentResult<T extends AlignableOutput> {
  output: T;
  status: 'skipped' | 'aligned' | 'repaired' | 'unmatched';
  /** Human-readable note for logs (empty when nothing notable happened). */
  note: string;
}

/**
 * Verifies the model's option labels/order against the PDF.
 * - aligned: every model option matches the PDF option with the same label.
 * - repaired: every model option matches a *different* PDF label — labels are
 *   restored to the PDF's and correctAnswer is translated to follow its option.
 * - unmatched: some options could not be tied to the PDF (left untouched).
 * - skipped: PDF options could not be parsed or compared (left untouched).
 */
export function alignOptionsToSource<T extends AlignableOutput>(
  output: T,
  questionMarkdown: string | undefined | null,
): AlignmentResult<T> {
  const skipped: AlignmentResult<T> = { output, status: 'skipped', note: '' };

  const source = parseSourceOptions(questionMarkdown);
  if (!source || output.options.length !== LABELS.length) {
    return skipped;
  }

  // Options that differ only by case must be compared case-sensitively.
  const keepCase =
    new Set(LABELS.map(label => normalizeOptionText(source[label]))).size !==
    LABELS.length;
  const sourceNormalized = LABELS.map(label => ({
    label,
    text: normalizeOptionText(source[label], keepCase),
  }));

  // Image-only / empty options, or identical options, cannot be compared.
  if (
    sourceNormalized.some(entry => !entry.text) ||
    new Set(sourceNormalized.map(entry => entry.text)).size !== LABELS.length
  ) {
    return skipped;
  }

  const modelToSource = new Map<string, OptionLabel>();
  const usedSourceLabels = new Set<OptionLabel>();
  const unmatched: string[] = [];

  for (const option of output.options) {
    const normalized = normalizeOptionText(option.text, keepCase);
    let best: { label: OptionLabel; score: number } | null = null;

    for (const entry of sourceNormalized) {
      const score = optionSimilarity(normalized, entry.text);
      if (!best || score > best.score) {
        best = { label: entry.label, score };
      }
    }

    if (
      best &&
      best.score >= OPTION_MATCH_THRESHOLD &&
      !usedSourceLabels.has(best.label)
    ) {
      modelToSource.set(option.label, best.label);
      usedSourceLabels.add(best.label);
    } else {
      unmatched.push(option.label);
    }
  }

  if (unmatched.length > 0 || modelToSource.size !== LABELS.length) {
    return {
      output,
      status: 'unmatched',
      note: `model option(s) [${unmatched.join(', ')}] could not be matched to the PDF options`,
    };
  }

  const labelsAlreadyMatch = [...modelToSource].every(
    ([modelLabel, sourceLabel]) => modelLabel === sourceLabel,
  );

  if (labelsAlreadyMatch) {
    return { output, status: 'aligned', note: '' };
  }

  const repairedAnswer =
    modelToSource.get(output.correctAnswer) ?? output.correctAnswer;
  const repairedOptions = output.options
    .map(option => ({
      ...option,
      label: modelToSource.get(option.label) ?? option.label,
    }))
    .sort((left, right) => left.label.localeCompare(right.label));

  return {
    output: {
      ...output,
      options: repairedOptions,
      correctAnswer: repairedAnswer,
    },
    status: 'repaired',
    note: `model option labels differed from the PDF (${[...modelToSource]
      .map(([from, to]) => `${from}→${to}`)
      .join(
        ', ',
      )}); restored PDF labels, correctAnswer "${output.correctAnswer}"→"${repairedAnswer}"`,
  };
}
