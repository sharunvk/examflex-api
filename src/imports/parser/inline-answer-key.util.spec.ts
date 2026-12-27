import {
  hasInlineAnswerKeyLabels,
  splitInlineAnswerKeyBlocks,
} from './inline-answer-key.util';

describe('hasInlineAnswerKeyLabels', () => {
  it('detects repeated per-question "Answer Key: (x)" labels', () => {
    expect(
      hasInlineAnswerKeyLabels('1. Q\nAnswer Key: (c)\n2. Q\nAnswer Key: (a)'),
    ).toBe(true);
  });

  it('does not treat a lone label or a real heading as inline labels', () => {
    expect(hasInlineAnswerKeyLabels('1. Q\nAnswer Key: (c)')).toBe(false);
    expect(hasInlineAnswerKeyLabels('1. Q\n\nAnswer Key\n1. (a)\n2. (b)')).toBe(
      false,
    );
    expect(hasInlineAnswerKeyLabels('## Answer Key\n1. (a)')).toBe(false);
  });
});

describe('splitInlineAnswerKeyBlocks', () => {
  it('splits each block at its Answer Key label and trims list wrappers', () => {
    const result = splitInlineAnswerKeyBlocks([
      {
        number: 1,
        content:
          'Stem\n(a) x\n(b) y\nAnswer Key: (b)\nExplanation: why\n\\end{itemize}',
      },
      {
        number: 2,
        content:
          'Stem2\n(a) x\n(b) y\nAnswer Key: (a)\nExplanation: because\n\\begin{itemize}',
      },
    ]);

    expect(result.split).toBe(true);
    expect(result.questions).toEqual([
      { number: 1, content: 'Stem\n(a) x\n(b) y' },
      { number: 2, content: 'Stem2\n(a) x\n(b) y' },
    ]);
    expect(result.solutions).toEqual([
      { number: 1, content: 'Answer Key: (b)\nExplanation: why' },
      { number: 2, content: 'Answer Key: (a)\nExplanation: because' },
    ]);
  });

  it('does nothing unless two or more blocks carry the label', () => {
    const questions = [
      { number: 1, content: 'Stem\nAnswer Key: (b)' },
      { number: 2, content: 'Stem2' },
    ];
    const result = splitInlineAnswerKeyBlocks(questions);

    expect(result.split).toBe(false);
    expect(result.questions).toBe(questions);
    expect(result.solutions).toEqual([]);
  });
});
