import { Logger } from '@nestjs/common';
import { Model } from 'mongoose';
import { legacyTagNameIndexNames, TagIndexRepair } from './tag-index.repair';
import { TagDocument, TagSchema } from './schemas/tag.schema';

const NAME_KEY = { subject: 1, topic: 1, name: 1 };
const LEGACY = { name: 'subject_1_topic_1_name_1', key: NAME_KEY };

function setup() {
  const collection = {
    indexes: jest.fn().mockResolvedValue([LEGACY]),
    dropIndex: jest.fn().mockResolvedValue(undefined),
  };
  const model = {
    collection,
    updateMany: jest.fn().mockResolvedValue(undefined),
    createIndexes: jest.fn().mockResolvedValue(undefined),
  };
  const repair = new TagIndexRepair(model as unknown as Model<TagDocument>);
  return { repair, model, collection };
}

describe('tag name index', () => {
  it('is unique only among tags that are not deleted', () => {
    expect(TagSchema.indexes()).toContainEqual([
      NAME_KEY,
      expect.objectContaining({
        unique: true,
        partialFilterExpression: { isDeleted: false },
      }),
    ]);
  });

  it('picks only the old full name index', () => {
    expect(
      legacyTagNameIndexNames([
        LEGACY,
        { name: '_id_', key: { _id: 1 } },
        { name: 'subject_1', key: { subject: 1 } },
        { key: NAME_KEY },
        {
          name: 'partial',
          key: NAME_KEY,
          partialFilterExpression: { isDeleted: false },
        },
      ]),
    ).toEqual(['subject_1_topic_1_name_1']);
  });
});

describe('TagIndexRepair', () => {
  let logError: jest.SpyInstance;

  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterEach(() => jest.restoreAllMocks());

  it('backfills isDeleted, drops the old index and creates the new one', async () => {
    const { repair, model, collection } = setup();
    await repair.onModuleInit();
    expect(model.updateMany).toHaveBeenCalledWith(
      { isDeleted: { $exists: false } },
      { $set: { isDeleted: false } },
      { timestamps: false },
    );
    expect(collection.dropIndex).toHaveBeenCalledWith(LEGACY.name);
    expect(model.createIndexes).toHaveBeenCalled();
  });

  it.each([
    ['already repaired', () => Promise.resolve([{ name: '_id_' }])],
    ['no collection yet', () => Promise.reject({ code: 26 })],
  ])('does nothing when %s', async (_label, indexes) => {
    const { repair, model, collection } = setup();
    collection.indexes.mockImplementation(indexes);
    await repair.onModuleInit();
    expect(model.updateMany).not.toHaveBeenCalled();
    expect(collection.dropIndex).not.toHaveBeenCalled();
    expect(logError).not.toHaveBeenCalled();
  });

  it.each([new Error('not authorised'), 'not authorised'])(
    'logs and keeps booting when the database refuses (%s)',
    async failure => {
      const { repair, collection } = setup();
      collection.indexes.mockRejectedValue(failure);
      await expect(repair.onModuleInit()).resolves.toBeUndefined();
      expect(logError).toHaveBeenCalledWith(
        expect.stringContaining('not authorised'),
      );
    },
  );
});
