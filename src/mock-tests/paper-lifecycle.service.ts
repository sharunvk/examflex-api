import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, UpdateQuery } from 'mongoose';
import { MockTest, MockTestDocument } from './schemas/mock-test.schema';
import {
  MockTestAttempt,
  MockTestAttemptDocument,
} from '../mock-test-attempts/schemas/mock-test-attempt.schema';
import { PaperType } from '../common/enums/paper-type.enum';
import {
  toActorObjectId,
  updatedByFields,
} from '../common/types/to-actor-object-id';

export const PAPER_HAS_ATTEMPTS = 'PAPER_HAS_ATTEMPTS';

/** The only changes allowed on a published paper of any type. */
@Injectable()
export class PaperLifecycleService {
  constructor(
    @InjectModel(MockTest.name)
    private readonly mockTestModel: Model<MockTestDocument>,
    @InjectModel(MockTestAttempt.name)
    private readonly attemptModel: Model<MockTestAttemptDocument>,
  ) {}

  async archive(id: string, actorUserId?: string): Promise<void> {
    const archivedBy = toActorObjectId(actorUserId);
    await this.update(id, {
      $set: {
        archivedAt: new Date(),
        ...(archivedBy ? { archivedBy } : {}),
        ...updatedByFields(actorUserId),
      },
    });
  }

  async unarchive(id: string, actorUserId?: string): Promise<void> {
    await this.update(id, {
      $unset: { archivedAt: 1, archivedBy: 1 },
      $set: updatedByFields(actorUserId),
    });
  }

  /** Attempts keep the title they were started with. */
  async rename(id: string, title: string, actorUserId?: string): Promise<void> {
    await this.update(id, {
      $set: { title, ...updatedByFields(actorUserId) },
    });
  }

  /**
   * Soft delete, refused once any attempt exists. Attempts are checked again
   * after the write; starting an attempt does the mirror check, so an attempted
   * paper cannot end up deleted when both happen at once.
   */
  async softDelete(
    id: string,
    actorUserId?: string,
    paperType?: PaperType,
  ): Promise<void> {
    const _id = this.requireId(id);
    const paper = await this.mockTestModel
      .findOne({ _id, ...(paperType ? { paperType } : {}) })
      .select('isActive')
      .lean()
      .exec();
    if (!paper) {
      throw new NotFoundException('Test not found');
    }
    await this.assertNoAttempts(_id);

    // updateOne skips the schema's soft-delete find hook, so the restore
    // below can still reach the document.
    await this.mockTestModel
      .updateOne(
        { _id },
        {
          $set: {
            isDeleted: true,
            isActive: false,
            ...updatedByFields(actorUserId),
          },
        },
      )
      .exec();

    try {
      await this.assertNoAttempts(_id);
    } catch (error) {
      await this.mockTestModel
        .updateOne(
          { _id },
          { $set: { isDeleted: false, isActive: paper.isActive } },
        )
        .exec();
      throw error;
    }
  }

  private async assertNoAttempts(mockTest: Types.ObjectId): Promise<void> {
    if (await this.attemptModel.exists({ mockTest })) {
      throw new ConflictException({
        message: "Can't be deleted, users have attempts",
        details: { code: PAPER_HAS_ATTEMPTS },
      });
    }
  }

  private async update(
    id: string,
    update: UpdateQuery<MockTestDocument>,
  ): Promise<void> {
    const paper = await this.mockTestModel
      .findOneAndUpdate({ _id: this.requireId(id) }, update, { new: true })
      .select('_id')
      .lean()
      .exec();
    if (!paper) {
      throw new NotFoundException('Test not found');
    }
  }

  private requireId(id: string): Types.ObjectId {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid mock test ID');
    }
    return new Types.ObjectId(id);
  }
}
