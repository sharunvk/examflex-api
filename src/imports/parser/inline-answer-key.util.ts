import { ParsedQuestion } from '../types/parsed-question';
import { ParsedSolution } from '../types/parsed-solution';

/**
 * "Inline answer key" papers put an answer label under every question, e.g.
 *
 *   \item[19.] Standardising the name of living organism is known as
 *   ... options ...
 *   Answer Key: (c)
 *   Explanation: Nomenclature is ...
 *
 * `Answer Key` there is a per-question label, not the heading of a separate
 * answers section. These helpers detect that layout so it is handled as its
 * own paper type, leaving every other layout untouched.
 */

const INLINE_ANSWER_KEY_LABEL_LINE =
  /^[ \t]*Answer Key[ \t]*:[ \t]*\(?[a-d]\)?(?=[\s.,;]|$)/i;

/** Minimum labelled lines before a document counts as an inline-answer-key paper. */
const MIN_INLINE_LABELS = 2;

export function isInlineAnswerKeyLabelLine(line: string): boolean {
  return INLINE_ANSWER_KEY_LABEL_LINE.test(line);
}

/** True when `Answer Key: (x)` appears as a per-question label on 2+ lines. */
export function hasInlineAnswerKeyLabels(markdown: string): boolean {
  let count = 0;

  for (const line of markdown.split('\n')) {
    if (isInlineAnswerKeyLabelLine(line)) {
      count += 1;
      if (count >= MIN_INLINE_LABELS) {
        return true;
      }
    }
  }

  return false;
}

export interface InlineAnswerKeySplitResult {
  questions: ParsedQuestion[];
  solutions: ParsedSolution[];
  split: boolean;
}

const STRUCTURAL_ONLY_LINE = /^\\(?:begin|end)\{itemize\*?\}$/;

/** Drop dangling list wrappers that belong to the next/previous block. */
function trimTrailingStructuralLines(lines: string[]): string[] {
  const next = [...lines];

  while (next.length > 0) {
    const last = next[next.length - 1].trim();
    if (last === '' || STRUCTURAL_ONLY_LINE.test(last)) {
      next.pop();
      continue;
    }
    break;
  }

  return next;
}

/**
 * Splits each parsed question block at its `Answer Key:` label. Everything
 * before the label stays the question; the label line and what follows
 * (`Answer Key: (c)` + `Explanation: …`) becomes that question's solution.
 * Only applies when at least two blocks carry the label.
 */
export function splitInlineAnswerKeyBlocks(
  parsedQuestions: ParsedQuestion[],
): InlineAnswerKeySplitResult {
  const unsplit = {
    questions: parsedQuestions,
    solutions: [] as ParsedSolution[],
    split: false,
  };

  const labelled = parsedQuestions.filter(question =>
    question.content.split('\n').some(isInlineAnswerKeyLabelLine),
  );

  if (labelled.length < MIN_INLINE_LABELS) {
    return unsplit;
  }

  const questions: ParsedQuestion[] = [];
  const solutions: ParsedSolution[] = [];

  for (const question of parsedQuestions) {
    const lines = question.content.split('\n');
    const labelIndex = lines.findIndex(isInlineAnswerKeyLabelLine);

    if (labelIndex === -1) {
      questions.push(question);
      continue;
    }

    questions.push({
      number: question.number,
      content: lines.slice(0, labelIndex).join('\n').trim(),
    });
    solutions.push({
      number: question.number,
      content: trimTrailingStructuralLines(lines.slice(labelIndex))
        .join('\n')
        .trim(),
    });
  }

  return { questions, solutions, split: true };
}
