import { splitStemAndOptions } from './split-stem-options.util';

describe('splitStemAndOptions', () => {
  it('splits one-option-per-line blocks', () => {
    expect(splitStemAndOptions('Stem\n(a) w\n(b) x\n(c) y\n(d) z')).toEqual({
      stem: 'Stem',
      options: ['w', 'x', 'y', 'z'],
    });
  });

  it('splits one-line options', () => {
    expect(splitStemAndOptions('Stem\n\n(A) w (B) x (C) y (D) z')).toEqual({
      stem: 'Stem',
      options: ['w', 'x', 'y', 'z'],
    });
  });

  it('prefers the listed options over statements written on one line', () => {
    const block =
      'Consider:\n(a) p (b) q (c) r (d) s\n(a) w\n(b) x\n(c) y\n(d) z';

    expect(splitStemAndOptions(block)).toEqual({
      stem: 'Consider:\n(a) p (b) q (c) r (d) s',
      options: ['w', 'x', 'y', 'z'],
    });
  });

  it('removes the LaTeX list wrapper', () => {
    const block =
      'Stem\n\\begin{itemize}\n\\item[(A)] w\n\\item[(B)] x\n\\item[(C)] y\n\\item[(D)] z\n\\end{itemize}';

    expect(splitStemAndOptions(block)).toEqual({
      stem: 'Stem',
      options: ['w', 'x', 'y', 'z'],
    });
  });

  it.each([
    'Stem\n(a) ![](https://x.test/a.png)\n(b) x\n(c) y\n(d) z',
    'Stem\n(a) w\n(b) x\n(c) y\n(d) z\n\n\\includegraphics{https://x.test/f.png}',
  ])('leaves a block with figures untouched: %j', markdown => {
    expect(splitStemAndOptions(markdown)).toEqual({
      stem: markdown,
      options: [],
    });
  });

  it.each([undefined, '', 'No options here'])(
    'returns %j unsplit',
    markdown => {
      expect(splitStemAndOptions(markdown)).toEqual({
        stem: markdown ?? '',
        options: [],
      });
    },
  );
});
