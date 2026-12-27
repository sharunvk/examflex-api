import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Types } from 'mongoose';
import { CreateTopicWiseDraftDto } from './create-topic-wise-draft.dto';

const oid = () => new Types.ObjectId().toString();

const base = () => ({
  exam: oid(),
  subject: oid(),
  topic: oid(),
  totalQuestions: 10,
  durationInMinutes: 15,
  difficultyDistribution: { easy: 4, medium: 3, hard: 3 },
});

async function errorsFor(payload: Record<string, unknown>) {
  const errors = await validate(
    plainToInstance(CreateTopicWiseDraftDto, payload),
  );
  return errors.map(e => e.property);
}

describe('CreateTopicWiseDraftDto tagIds', () => {
  it('is optional', async () => {
    expect(await errorsFor(base())).toEqual([]);
  });

  it('accepts unique mongo ids', async () => {
    expect(await errorsFor({ ...base(), tagIds: [oid(), oid()] })).toEqual([]);
    expect(await errorsFor({ ...base(), tagIds: [] })).toEqual([]);
  });

  it('rejects non-mongo ids, duplicates, non-arrays and oversize lists', async () => {
    const dup = oid();
    expect(await errorsFor({ ...base(), tagIds: ['nope'] })).toContain(
      'tagIds',
    );
    expect(await errorsFor({ ...base(), tagIds: [dup, dup] })).toContain(
      'tagIds',
    );
    expect(await errorsFor({ ...base(), tagIds: oid() })).toContain('tagIds');
    expect(
      await errorsFor({ ...base(), tagIds: Array.from({ length: 51 }, oid) }),
    ).toContain('tagIds');
  });
});
