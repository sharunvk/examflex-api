/**
 * End-to-end enrich over real paper layouts: real parser, chunker, validators
 * and mapper. Only structure detection, DeepSeek and storage are faked.
 * The fake model always answers "a", so any other correct answer can only come
 * from the paper's own answer key.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { ImportService } from './import.service';
import { AdaptiveBoundaryStrategy } from './parser/boundaries/adaptive-boundary.strategy';
import { MarkdownParserService } from './parser/markdown-parser.service';
import { QuestionMatcherService } from './parser/question-matcher.service';
import { QuestionParserService } from './parser/question-parser.service';
import { SolutionParserService } from './parser/solution-parser.service';
import { AdaptiveParserStrategy } from './parser/strategies/adaptive-parser.strategy';
import { StructureDetectorService } from './parser/structure-detector.service';
import { DocumentParserFactory } from './parser/factories/document-parser.factory';
import { QuestionChunkerService } from './chunking/question-chunker.service';
import { AiOutputValidator } from './validators/ai-output.validator';
import { BusinessValidator } from './validators/business.validator';
import { ImportQuestionSchema } from './validators/import-question.schema';
import { QuestionMapper } from './mapper/question.mapper';
import { MarkdownImageExtractorService } from './mapper/markdown-image.extractor';
import { PromptEnhancerComposer } from './prompt-enhancers/prompt-enhancer.composer';
import { PromptEnhancerRegistry } from './prompt-enhancers/prompt-enhancer.registry';
import { splitStemAndOptions } from './utils/split-stem-options.util';
import { DocumentStructure } from './types/document-structure';
import { MatchedQuestion } from './types/matched-question';
import { ImportQuestion } from './types/import-question';

const SUBJECT_ID = '507f1f77bcf86cd799439012';
const TOPIC_ID = '507f1f77bcf86cd799439013';
const EXAM_ID = '507f1f77bcf86cd799439015';

const fixture = (name: string): string =>
  readFileSync(join(__dirname, '__fixtures__', name), 'utf8');

function structure(marker?: string): DocumentStructure {
  return {
    questionPattern: {
      type: 'numbered',
      regex: '^(\\d+)\\.\\s',
      exampleMatch: '1. ',
    },
    solutionPattern: {
      location: marker ? 'separate' : 'inline',
      marker,
      matchesQuestionNumbering: true,
    },
    delimiter: { type: 'blank-line', value: '', confidence: 1 },
    metadata: {
      hasDifficulty: false,
      hasMarks: false,
      hasSubjectLabels: false,
    },
    detectedFormat: 'fixture',
    confidence: 0.95,
  };
}

async function parse(
  markdown: string,
  detected: DocumentStructure,
): Promise<MatchedQuestion[]> {
  const parser = new AdaptiveParserStrategy(
    new MarkdownParserService(),
    new QuestionParserService(),
    new SolutionParserService(),
    new QuestionMatcherService(),
    {
      detectStructure: async () => detected,
    } as unknown as StructureDetectorService,
    new AdaptiveBoundaryStrategy(),
  );
  const result = await parser.parseWithResult(markdown);
  return result.data;
}

/** Answers like the real model: no options in the block, no options out. */
function modelItem(question: MatchedQuestion) {
  const { stem, options } = splitStemAndOptions(question.question);
  return {
    number: question.number,
    questionText: stem,
    options: options.map((text, i) => ({ label: 'abcd'[i], text })),
    correctAnswer: 'a',
    explanation: question.solution ?? 'Explanation.',
    difficultyLevel: 'medium',
  };
}

type ModelItem = ReturnType<typeof modelItem>;

function setup(reply: (items: ModelItem[]) => unknown[] = items => items) {
  const extract = jest.fn(async (questions: MatchedQuestion[]) => ({
    content: JSON.stringify({ questions: reply(questions.map(modelItem)) }),
    finishReason: 'stop',
    completionTokens: 100,
    promptTokens: 100,
    totalTokens: 200,
  }));
  const registry = new PromptEnhancerRegistry();
  const unused = {} as never;
  const service = new ImportService(
    unused as DocumentParserFactory,
    unused,
    { extractQuestionsBatch: extract } as never,
    new AiOutputValidator(),
    new BusinessValidator(),
    new QuestionMapper(new MarkdownImageExtractorService()),
    new QuestionChunkerService(),
    unused,
    unused,
    unused,
    {
      clearSessionCache: jest.fn(),
      materializeQuestionImages: async (q: ImportQuestion) => q,
    } as never,
    unused,
    unused,
    new PromptEnhancerComposer(registry),
    registry,
    unused,
    {
      // A STEM subject turns thinking on, which means 5 questions per chunk.
      findById: () => ({
        select: () => ({
          lean: () => ({ exec: async () => ({ name: 'Zoology' }) }),
        }),
      }),
    } as never,
  );
  jest
    .spyOn(service as unknown as { sleep(): Promise<void> }, 'sleep')
    .mockResolvedValue(undefined);

  const enrich = (matchedQuestions: MatchedQuestion[]) =>
    service.enrichQuestions({
      matchedQuestions,
      subjectId: SUBJECT_ID,
      topicId: TOPIC_ID,
      examIds: [EXAM_ID],
    });

  const sentNumbers = () =>
    extract.mock.calls.map(([questions]) => questions.map(q => q.number));

  return { enrich, extract, sentNumbers };
}

const answers = (questions: ImportQuestion[]): string =>
  questions
    .map(
      q => 'abcd'[q.options.findIndex(option => option.id === q.correctAnswer)],
    )
    .join('');

const failsPersistSchema = (questions: ImportQuestion[]): string[] =>
  questions.flatMap(question => {
    const result = ImportQuestionSchema.safeParse(question);
    return result.success ? [] : result.error.issues.map(i => i.message);
  });

describe('PDF import pipeline on real paper layouts', () => {
  it('imports all 20 questions of the NCERT + PYQ test', async () => {
    const matched = await parse(
      fixture('living-world-ncert-pyq.md'),
      structure('Answer Key'),
    );
    const { enrich, extract } = setup();

    const result = await enrich(matched);

    expect(matched.map(q => q.number)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    expect(result.rejected).toEqual([]);
    expect(answers(result.questions)).toBe('aaabccbdbcadbcadcbdc');
    // Four chunks of five and no retries.
    expect(extract).toHaveBeenCalledTimes(4);
    expect(failsPersistSchema(result.questions)).toEqual([]);

    const trueFalse = result.questions[3].questionText.en.text;
    expect(trueFalse).toContain('1. Taxonomic categories');
    expect(trueFalse).toContain('4. Primata and Carnivora');
    expect(result.questions[7].options.map(o => o.en)).toEqual([
      'mangifera indica',
      'Mangifera Indica',
      'mangifera Indica',
      'Mangifera indica',
    ]);
    expect(matched[19].question).not.toContain('\\section');
  });

  it('reads "1: C" answer keys and one-line options', async () => {
    const matched = await parse(
      fixture('living-world-hard.md'),
      structure('Answer Key'),
    );
    const { enrich } = setup();

    const result = await enrich(matched);

    expect(result.rejected).toEqual([]);
    expect(answers(result.questions)).toBe('cbc');
    expect(result.questions[0].options.map(o => o.en)).toEqual([
      'One',
      'Two',
      'Three',
      'Four',
    ]);
    expect(result.questions[0].questionText.en.text).toContain('IV. tuberosum');
  });

  it('keeps one question when OCR writes the statements as 1. 2. 3.', async () => {
    const markdown = fixture('living-world-hard.md').replace(
      /^(IV|III|II|I)\. /gm,
      (_, roman: string) => `${['I', 'II', 'III', 'IV'].indexOf(roman) + 1}. `,
    );

    const matched = await parse(markdown, structure('Answer Key'));
    const result = await setup().enrich(matched);

    expect(matched.map(q => q.number)).toEqual([1, 2, 3]);
    expect(result.rejected).toEqual([]);
    expect(answers(result.questions)).toBe('cbc');
  });

  it('imports an inline "Answer Key:" paper with gaps in its numbering', async () => {
    const matched = await parse(
      fixture('neet-zoology-inline-answers.md'),
      structure(),
    );

    const result = await setup().enrich(matched);

    expect(matched.map(q => q.number)).toEqual([
      19, 23, 24, 27, 30, 36, 37, 41, 47, 49, 54, 55, 57, 60, 61, 62, 63, 66,
      67, 70,
    ]);
    expect(result.rejected).toEqual([]);
    expect(answers(result.questions)).toBe('cdcbccdcbacca' + 'ddacbdc');
    expect(result.questions[15].questionText.en.text).toContain('IV. Species');
  });

  describe('when the model returns a bad entry', () => {
    const paper = async () =>
      parse(fixture('living-world-ncert-pyq.md'), structure('Answer Key'));

    it('fails only that question and asks again for it alone', async () => {
      const { enrich, sentNumbers } = setup(items =>
        items.map(item =>
          item.number === 6 ? { ...item, options: [] } : item,
        ),
      );

      const result = await enrich(await paper());

      expect(result.stats).toMatchObject({ success: 19, failed: 1 });
      expect(sentNumbers()).toEqual([
        [1, 2, 3, 4, 5],
        [6, 7, 8, 9, 10],
        [6],
        [6],
        [11, 12, 13, 14, 15],
        [16, 17, 18, 19, 20],
      ]);
      const [rejected] = result.rejected;
      expect(rejected.stage).toBe('zod');
      expect(rejected.message).toContain('Question 6');
      expect(rejected.message).toContain('options');
    });

    it('recovers when the retry is good', async () => {
      let spoiled = false;
      const { enrich } = setup(items =>
        items.map(item => {
          if (item.number !== 6 || spoiled) return item;
          spoiled = true;
          return { ...item, difficultyLevel: 'extreme' };
        }),
      );

      const result = await enrich(await paper());

      expect(result.stats).toMatchObject({ success: 20, failed: 0 });
    });

    it('prefills the failed row and takes the answer from the key', async () => {
      const { enrich } = setup(items =>
        items.map(item =>
          item.number === 6 ? { ...item, options: [] } : item,
        ),
      );

      const [{ questionDraft }] = (await enrich(await paper())).rejected;

      expect(questionDraft?.options.map(o => o.en)).toEqual([
        'Mangifera Indica Linn.',
        'mangifera indica Linn.',
        'Mangifera indica Linn. (Linn. not italic)',
        'Mangifera Linn. indica',
      ]);
      expect(questionDraft?.questionText.en.text).toBe(
        'Linnaeus first described the mango. Which way of writing its name is correct?',
      );
      expect(questionDraft?.correctAnswer).toBe(questionDraft?.options[2].id);
    });

    it('leaves the answer unselected when the paper states none', async () => {
      const { enrich } = setup(items =>
        items.map(item => ({ ...item, options: [] })),
      );

      const [{ questionDraft }] = (
        await enrich([{ number: 1, question: 'A stem with no options' }])
      ).rejected;

      expect(questionDraft?.correctAnswer).toBe('');
    });
  });

  it('keeps each answer with its question when numbers repeat', async () => {
    const block = (stem: string) => `${stem}\n(a) w\n(b) x\n(c) y\n(d) z`;
    const { enrich, sentNumbers } = setup(items => [...items, items[0]]);

    const result = await enrich([
      { number: 1, question: block('Section A'), solution: 'Answer: (b)' },
      { number: 1, question: block('Section B'), solution: 'Answer: (d)' },
    ]);

    expect(sentNumbers()).toEqual([[1, 2]]);
    expect(result.questions.map(q => q.questionText.en.text)).toEqual([
      'Section A',
      'Section B',
    ]);
    expect(answers(result.questions)).toBe('bd');
  });
});
