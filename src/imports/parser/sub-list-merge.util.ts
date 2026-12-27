import { NumberedBlock } from './numbered-block.parser';

/**
 * Statement lists written as plain "1. 2. 3." look exactly like question
 * numbers, so the boundary parser splits one question into several:
 *
 *   4. Mark True or False.      ← stem, no options
 *   1. ... 2. ... 3. ...        ← statements, no options
 *   4. ...  (a) (b) (c) (d)     ← last statement, carries the options
 *   5. Next question
 *
 * Blocks are merged back only when all of this holds: the stem has no options,
 * numbering restarts at 1 and runs consecutively, the first block of the run
 * that has options ends it, and the paper's numbering then resumes above the
 * stem (or the document ends). Anything else is left exactly as parsed.
 */
export function mergeSplitSubLists(blocks: NumberedBlock[]): NumberedBlock[] {
  const merged: NumberedBlock[] = [];

  for (let index = 0; index < blocks.length; index++) {
    const stem = blocks[index];
    const end = findSubListEnd(blocks, index);

    if (end === null) {
      merged.push(stem);
      continue;
    }

    const items = blocks
      .slice(index + 1, end + 1)
      .map(item => `${item.number}. ${item.content}`);

    merged.push({
      number: stem.number,
      content: [stem.content, ...items].join('\n').trim(),
    });
    index = end;
  }

  return merged;
}

/** Index of the last block belonging to the stem's sub-list, or null. */
function findSubListEnd(
  blocks: NumberedBlock[],
  stemIndex: number,
): number | null {
  const stem = blocks[stemIndex];
  if (hasOptionRun(stem.content)) {
    return null;
  }

  for (let index = stemIndex + 1; index < blocks.length; index++) {
    const expected = index - stemIndex;
    if (blocks[index].number !== expected) {
      return null;
    }

    if (hasOptionRun(blocks[index].content)) {
      const next = blocks[index + 1];
      const resumes = !next || next.number > stem.number;
      // A single "1." is not enough evidence of a list.
      return expected >= 2 && resumes ? index : null;
    }
  }

  return null;
}

const OPTION_RUNS: readonly RegExp[] = [
  // (a)…(d), inline or one per line, including \item[(a)]
  /\(\s*a\s*\)[\s\S]*?\(\s*b\s*\)[\s\S]*?\(\s*c\s*\)[\s\S]*?\(\s*d\s*\)/i,
  /\(\s*1\s*\)[\s\S]*?\(\s*2\s*\)[\s\S]*?\(\s*3\s*\)[\s\S]*?\(\s*4\s*\)/,
  // a) … / A. … at the start of a line
  /^\s*a\)[\s\S]*?^\s*b\)[\s\S]*?^\s*c\)[\s\S]*?^\s*d\)/im,
  /^\s*A\.\s[\s\S]*?^\s*B\.\s[\s\S]*?^\s*C\.\s[\s\S]*?^\s*D\.\s/m,
];

export function hasOptionRun(content: string): boolean {
  return OPTION_RUNS.some(pattern => pattern.test(content));
}
