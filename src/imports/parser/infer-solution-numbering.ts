export interface InferredNumberingPattern {
  regex: string;
  type: 'numbered' | 'labeled';
  exampleLine: string;
}

const CANDIDATE_PATTERNS: Array<{
  regex: RegExp;
  source: string;
  type: 'numbered' | 'labeled';
}> = [
  { regex: /^Sol\.(\d+)\./i, source: '^Sol\\.(\\d+)\\.', type: 'labeled' },
  {
    regex: /^Sol\.?\s*(\d+)[.:)]\s/i,
    source: '^Sol\\.?\\s*(\\d+)[.:)]\\s',
    type: 'labeled',
  },
  {
    regex: /^Solution\s+(\d+)[.:)]\s/i,
    source: '^Solution\\s+(\\d+)[.:)]\\s',
    type: 'labeled',
  },
  {
    regex: /^Ans(?:wer)?\.?\s*(\d+)[.:)]\s/i,
    source: '^Ans(?:wer)?\\.?\\s*(\\d+)[.:)]\\s',
    type: 'labeled',
  },
  { regex: /^(\d+)\s*\.\s/, source: '^(\\d+)\\s*\\.\\s', type: 'numbered' },
  {
    // "1: C (three)." — only when an option letter follows the colon
    regex: /^(\d+)\s*:\s*(?=\(?[A-Da-d]\b)/,
    source: '^(\\d+)\\s*:\\s*(?=\\(?[A-Da-d]\\b)',
    type: 'numbered',
  },
  { regex: /^## Q(\d+)\.\s/i, source: '^## Q(\\d+)\\.\\s', type: 'labeled' },
  { regex: /^Q\.(\d+)\.\s/i, source: '^Q\\.(\\d+)\\.\\s', type: 'labeled' },
  { regex: /^Q(\d+)\.\s/i, source: '^Q(\\d+)\\.\\s', type: 'labeled' },
  {
    regex: /^Question\s+(\d+)[:.]?\s/i,
    source: '^Question\\s+(\\d+)[:.]?\\s',
    type: 'labeled',
  },
  { regex: /^(\d+)\)\s/, source: '^(\\d+)\\)\\s', type: 'numbered' },
];

/** Fallback when the solutions section is a Mathpix itemize list and nothing else matches. */
const ITEMIZE_SOLUTION_PATTERNS = [
  {
    regex: /^\\item\[(\d+)\.\]/,
    source: '^\\\\item\\[(\\d+)\\.\\]',
    type: 'numbered' as const,
  },
  {
    regex: /^\\item\[(\d+)\]/,
    source: '^\\\\item\\[(\\d+)\\]',
    type: 'numbered' as const,
  },
];

/**
 * Infer how answers are numbered in a solutions section by scoring line matches.
 */
export function inferSolutionNumberingRegex(
  solutionsSection: string,
): InferredNumberingPattern | null {
  const lines = solutionsSection
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .slice(0, 80);

  if (lines.length === 0) {
    return null;
  }

  const best = scoreSolutionPattern(lines, CANDIDATE_PATTERNS);
  const chosen = best ?? scoreSolutionPattern(lines, ITEMIZE_SOLUTION_PATTERNS);

  if (!chosen) {
    return null;
  }

  return {
    regex: chosen.pattern.source,
    type: chosen.pattern.type,
    exampleLine: chosen.line,
  };
}

function scoreSolutionPattern(
  lines: string[],
  patterns: ReadonlyArray<{
    regex: RegExp;
    source: string;
    type: 'numbered' | 'labeled';
  }>,
): {
  score: number;
  pattern: { regex: RegExp; source: string; type: 'numbered' | 'labeled' };
  line: string;
} | null {
  let best: {
    score: number;
    pattern: { regex: RegExp; source: string; type: 'numbered' | 'labeled' };
    line: string;
  } | null = null;

  for (const pattern of patterns) {
    let score = 0;
    let exampleLine = '';

    for (const line of lines) {
      if (pattern.regex.test(line)) {
        score++;
        if (!exampleLine) {
          exampleLine = line;
        }
      }
    }

    if (!best || score > best.score) {
      best = { score, pattern, line: exampleLine };
    }
  }

  if (!best || best.score < 2) {
    return null;
  }

  return best;
}
