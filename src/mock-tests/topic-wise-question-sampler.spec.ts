import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { sampleTopicWiseQuestionIds } from './topic-wise-question-sampler';

const EXAM = new Types.ObjectId().toString();
const SUBJECT = new Types.ObjectId().toString();
const TOPIC = new Types.ObjectId().toString();

function row() {
  return {
    _id: new Types.ObjectId(),
    subject: new Types.ObjectId(SUBJECT),
    topic: new Types.ObjectId(TOPIC),
  };
}

describe('sampleTopicWiseQuestionIds', () => {
  const model = { aggregate: jest.fn() };
  const run = (extra: Record<string, unknown> = {}, topic = TOPIC) =>
    sampleTopicWiseQuestionIds(model as any, {
      exam: EXAM,
      subject: SUBJECT,
      topic,
      difficultyDistribution: { easy: 2, medium: 0, hard: 1 },
      ...extra,
    });

  beforeEach(() => {
    model.aggregate.mockReset();
    model.aggregate.mockImplementation(async (pipeline: any[]) =>
      Array.from({ length: pipeline[1].$sample.size }, row),
    );
  });

  it('rejects a missing or malformed topic', async () => {
    await expect(run({}, '')).rejects.toThrow(BadRequestException);
    await expect(run({}, 'bad')).rejects.toThrow(BadRequestException);
    expect(model.aggregate).not.toHaveBeenCalled();
  });

  it('samples only the levels that need questions, in order', async () => {
    const result = await run();
    expect(model.aggregate).toHaveBeenCalledTimes(2);
    expect(result.map(q => q.difficultyLevel)).toEqual([
      'easy',
      'easy',
      'hard',
    ]);
  });

  it('does not add a tag clause without tagIds', async () => {
    await run();
    await run({ tagIds: [] });
    for (const [pipeline] of model.aggregate.mock.calls) {
      expect(pipeline[0].$match).not.toHaveProperty('tags');
    }
  });

  it('matches any of the given tags for every difficulty level', async () => {
    const a = new Types.ObjectId().toString();
    const b = new Types.ObjectId().toString();
    await run({ tagIds: [a, b] });
    expect(model.aggregate).toHaveBeenCalledTimes(2);
    for (const [pipeline] of model.aggregate.mock.calls) {
      const ids = pipeline[0].$match.tags.$in.map((id: Types.ObjectId) =>
        id.toString(),
      );
      expect(ids).toEqual([a, b]);
      expect(pipeline[0].$match.topic.toString()).toBe(TOPIC);
    }
  });

  it('fails when the tag-filtered pool is too small', async () => {
    model.aggregate.mockResolvedValue([row()]);
    await expect(
      run({ tagIds: [new Types.ObjectId().toString()] }),
    ).rejects.toThrow(/Not enough easy questions/);
  });
});
