import { hasOptionRun, mergeSplitSubLists } from './sub-list-merge.util';

const OPTIONS = '\n(a) w\n(b) x\n(c) y\n(d) z';
const block = (number: number, content: string) => ({ number, content });
const numbers = (blocks: { number: number }[]) => blocks.map(b => b.number);

describe('mergeSplitSubLists', () => {
  const split = [
    block(4, 'Mark True or False.'),
    block(1, 'first'),
    block(2, 'second'),
    block(3, `third${OPTIONS}`),
    block(5, `next${OPTIONS}`),
  ];

  it('folds a restarted statement list back into its stem', () => {
    const merged = mergeSplitSubLists(split);

    expect(numbers(merged)).toEqual([4, 5]);
    expect(merged[0].content).toBe(
      `Mark True or False.\n1. first\n2. second\n3. third${OPTIONS}`,
    );
  });

  it('folds a list that ends the document', () => {
    expect(numbers(mergeSplitSubLists(split.slice(0, 4)))).toEqual([4]);
  });

  it('folds two statement questions in a row', () => {
    const merged = mergeSplitSubLists([
      block(1, 'stem one'),
      block(1, 'a'),
      block(2, `b${OPTIONS}`),
      block(2, 'stem two'),
      block(1, 'c'),
      block(2, `d${OPTIONS}`),
    ]);

    expect(numbers(merged)).toEqual([1, 2]);
  });

  it.each([
    [
      'the stem already has options',
      [
        block(4, `done${OPTIONS}`),
        block(1, 'x'),
        block(2, `y${OPTIONS}`),
        block(5, 'z'),
      ],
    ],
    [
      'the numbering does not restart at 1',
      [block(4, 'stem'), block(5, 'x'), block(6, `y${OPTIONS}`)],
    ],
    [
      'only one item follows',
      [block(4, 'stem'), block(1, `x${OPTIONS}`), block(5, 'z')],
    ],
    [
      'the restart is a new section rather than a list',
      [
        block(90, 'numerical'),
        block(1, 'x'),
        block(2, `y${OPTIONS}`),
        block(3, 'z'),
      ],
    ],
    [
      'no block ever has options',
      [block(4, 'stem'), block(1, 'x'), block(2, 'y')],
    ],
  ])('leaves blocks alone when %s', (_, blocks) => {
    expect(mergeSplitSubLists(blocks)).toEqual(blocks);
  });
});

describe('hasOptionRun', () => {
  it.each([
    '(A) One (B) Two (C) Three (D) Four',
    '\\item[(A)] w\n\\item[(B)] x\n\\item[(C)] y\n\\item[(D)] z',
    '(1) w (2) x (3) y (4) z',
    'a) w\nb) x\nc) y\nd) z',
    'A. w\nB. x\nC. y\nD. z',
  ])('recognises %j', content => {
    expect(hasOptionRun(content)).toBe(true);
  });

  it('ignores a reference to only two options', () => {
    expect(hasOptionRun('Both (a) and (b) are right')).toBe(false);
  });
});
