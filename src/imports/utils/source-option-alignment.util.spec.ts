import {
  alignOptionsToSource,
  parseSourceOptions,
} from './source-option-alignment.util';

const markdown = `5. Which statements are correct?
(a) A only
(b) B only
(c) C only
(d) Both A and B`;

const options = (texts: string[], labels = ['a', 'b', 'c', 'd']) =>
  texts.map((text, index) => ({ label: labels[index], text }));

describe('parseSourceOptions', () => {
  it('parses a-d options line by line', () => {
    expect(parseSourceOptions(markdown)).toEqual({
      a: 'A only',
      b: 'B only',
      c: 'C only',
      d: 'Both A and B',
    });
  });

  it('uses the last a-d run when the stem also lists (a)-(d) statements', () => {
    const result = parseSourceOptions(
      `Consider:\n(a) stmt one\n(b) stmt two\n(c) stmt three\n(d) stmt four\n\nWhich are correct?\n(a) a and b\n(b) b and c\n(c) c and d\n(d) all`,
    );
    expect(result?.d).toBe('all');
    expect(result?.a).toBe('a and b');
  });

  it('joins continuation lines up to a blank line', () => {
    const result = parseSourceOptions(
      '(a) first\nmore of first\n(b) two\n(c) three\n(d) four\n\nFig. 1',
    );
    expect(result?.a).toBe('first more of first');
    expect(result?.d).toBe('four');
  });

  it('returns null when options are missing or out of order', () => {
    expect(parseSourceOptions('no options here')).toBeNull();
    expect(parseSourceOptions('(a) 1\n(b) 2\n(c) 3')).toBeNull();
    expect(parseSourceOptions('(b) 1\n(a) 2\n(c) 3\n(d) 4')).toBeNull();
  });
});

describe('alignOptionsToSource', () => {
  const texts = ['A only', 'B only', 'C only', 'Both A and B'];

  it('leaves correctly labelled options untouched', () => {
    const output = { options: options(texts), correctAnswer: 'd' };
    const result = alignOptionsToSource(output, markdown);
    expect(result.status).toBe('aligned');
    expect(result.output).toBe(output);
  });

  it('tolerates LaTeX/whitespace/punctuation differences', () => {
    const output = {
      options: options(['A  only.', 'B only', 'C only', 'Both A and B']),
      correctAnswer: 'a',
    };
    expect(alignOptionsToSource(output, markdown).status).toBe('aligned');
  });

  it('restores PDF labels and translates correctAnswer when the model moved options', () => {
    // Model moved the correct option ("Both A and B") to label a.
    const output = {
      options: options(['Both A and B', 'A only', 'B only', 'C only']),
      correctAnswer: 'a',
    };
    const result = alignOptionsToSource(output, markdown);

    expect(result.status).toBe('repaired');
    expect(result.output.options).toEqual(options(texts));
    expect(result.output.correctAnswer).toBe('d');
  });

  it('repairs options returned out of array order under their own labels', () => {
    const output = {
      options: options(
        ['Both A and B', 'C only', 'B only', 'A only'],
        ['d', 'c', 'b', 'a'],
      ),
      correctAnswer: 'd',
    };
    const result = alignOptionsToSource(output, markdown);
    expect(result.status).toBe('aligned');
  });

  it('does not touch output when option text cannot be tied to the PDF', () => {
    const output = {
      options: options(['I and II only', 'III and IV only', 'x', 'y']),
      correctAnswer: 'b',
    };
    const result = alignOptionsToSource(output, markdown);
    expect(result.status).toBe('unmatched');
    expect(result.output).toBe(output);
  });

  it('skips when the PDF options are images or unparseable', () => {
    const output = { options: options(texts), correctAnswer: 'a' };
    expect(
      alignOptionsToSource(
        output,
        '(a) ![](x.png)\n(b) ![](y.png)\n(c) ![](z.png)\n(d) ![](w.png)',
      ).status,
    ).toBe('skipped');
    expect(alignOptionsToSource(output, 'no options').status).toBe('skipped');
    expect(alignOptionsToSource(output, undefined).status).toBe('skipped');
  });
});
