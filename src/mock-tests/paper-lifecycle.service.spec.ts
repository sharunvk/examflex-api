import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { PaperLifecycleService } from './paper-lifecycle.service';
import { MockTestDocument } from './schemas/mock-test.schema';
import { MockTestAttemptDocument } from '../mock-test-attempts/schemas/mock-test-attempt.schema';
import { PaperType } from '../common/enums/paper-type.enum';

const ID = '507f1f77bcf86cd799439011';
const ACTOR = '507f1f77bcf86cd799439015';
const _id = new Types.ObjectId(ID);
const actor = new Types.ObjectId(ACTOR);

function query(value: unknown) {
  const q = {
    select: jest.fn(),
    lean: jest.fn(),
    exec: jest.fn().mockResolvedValue(value),
  };
  q.select.mockReturnValue(q);
  q.lean.mockReturnValue(q);
  return q;
}

describe('PaperLifecycleService', () => {
  const papers = {
    findOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
    updateOne: jest.fn(),
  };
  const attempts = { exists: jest.fn() };
  const service = new PaperLifecycleService(
    papers as unknown as Model<MockTestDocument>,
    attempts as unknown as Model<MockTestAttemptDocument>,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    papers.findOne.mockReturnValue(query({ _id, isActive: true }));
    papers.findOneAndUpdate.mockReturnValue(query({ _id }));
    papers.updateOne.mockReturnValue(query({}));
    attempts.exists.mockResolvedValue(null);
  });

  it('archives, recording who and when', async () => {
    await service.archive(ID, ACTOR);

    expect(papers.findOneAndUpdate).toHaveBeenCalledWith(
      { _id },
      {
        $set: {
          archivedAt: expect.any(Date),
          archivedBy: actor,
          updatedBy: actor,
        },
      },
      { new: true },
    );
  });

  it('archives without an actor', async () => {
    await service.archive(ID);

    expect(papers.findOneAndUpdate.mock.calls[0][1]).toEqual({
      $set: { archivedAt: expect.any(Date) },
    });
  });

  it('unarchives by removing both fields', async () => {
    await service.unarchive(ID, ACTOR);

    expect(papers.findOneAndUpdate.mock.calls[0][1]).toEqual({
      $unset: { archivedAt: 1, archivedBy: 1 },
      $set: { updatedBy: actor },
    });
  });

  it('renames only the title', async () => {
    await service.rename(ID, 'New', ACTOR);

    expect(papers.findOneAndUpdate.mock.calls[0][1]).toEqual({
      $set: { title: 'New', updatedBy: actor },
    });
  });

  it('rejects bad and unknown ids', async () => {
    await expect(service.archive('bad')).rejects.toThrow(BadRequestException);
    await expect(service.softDelete('bad')).rejects.toThrow(
      BadRequestException,
    );
    papers.findOneAndUpdate.mockReturnValue(query(null));
    await expect(service.archive(ID)).rejects.toThrow(NotFoundException);
    papers.findOne.mockReturnValue(query(null));
    await expect(service.softDelete(ID)).rejects.toThrow(NotFoundException);
    expect(papers.updateOne).not.toHaveBeenCalled();
  });

  it('soft deletes a paper with no attempts, limited to its type', async () => {
    await service.softDelete(ID, ACTOR, PaperType.SPRINT);

    expect(papers.findOne).toHaveBeenCalledWith({
      _id,
      paperType: PaperType.SPRINT,
    });
    expect(attempts.exists).toHaveBeenCalledWith({ mockTest: _id });
    expect(papers.updateOne).toHaveBeenCalledTimes(1);
    expect(papers.updateOne).toHaveBeenCalledWith(
      { _id },
      { $set: { isDeleted: true, isActive: false, updatedBy: actor } },
    );
  });

  it('refuses to delete an attempted paper without writing', async () => {
    attempts.exists.mockResolvedValue({ _id: 'a' });

    await expect(service.softDelete(ID)).rejects.toThrow(ConflictException);
    expect(papers.updateOne).not.toHaveBeenCalled();
  });

  it('restores the paper if an attempt appears during the delete', async () => {
    attempts.exists
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ _id: 'a' });

    await expect(service.softDelete(ID)).rejects.toMatchObject({
      response: { details: { code: 'PAPER_HAS_ATTEMPTS' } },
    });
    expect(papers.updateOne).toHaveBeenLastCalledWith(
      { _id },
      { $set: { isDeleted: false, isActive: true } },
    );
  });
});
