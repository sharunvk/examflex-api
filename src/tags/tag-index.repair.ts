import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Tag, TagDocument } from './schemas/tag.schema';

interface IndexInfo {
  name?: string;
  key?: Record<string, unknown>;
  partialFilterExpression?: unknown;
}

/** Name indexes that also count soft-deleted tags, which blocks name reuse. */
export function legacyTagNameIndexNames(indexes: IndexInfo[]): string[] {
  return indexes.flatMap(index => {
    const { name, key, partialFilterExpression } = index;
    if (!name || partialFilterExpression != null) return [];
    const isNameIndex =
      key?.subject === 1 && key?.topic === 1 && key?.name === 1;
    return isNameIndex ? [name] : [];
  });
}

/**
 * Mongoose does not change the options of an existing index, so the old
 * unique index is swapped for the partial one at startup. Safe to run again.
 */
@Injectable()
export class TagIndexRepair implements OnModuleInit {
  private readonly logger = new Logger(TagIndexRepair.name);

  constructor(
    @InjectModel(Tag.name)
    private readonly tagModel: Model<TagDocument>,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      const legacy = legacyTagNameIndexNames(await this.listIndexes());
      if (legacy.length === 0) return;

      // The partial index only covers documents that have isDeleted: false.
      await this.tagModel.updateMany(
        { isDeleted: { $exists: false } },
        { $set: { isDeleted: false } },
        { timestamps: false },
      );
      for (const name of legacy) {
        await this.tagModel.collection.dropIndex(name);
      }
      await this.tagModel.createIndexes();
      this.logger.log('Rebuilt the tag name index to ignore deleted tags');
    } catch (error) {
      // Tags still work without the swap, so do not block startup.
      this.logger.error(
        `Could not rebuild the tag name index: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async listIndexes(): Promise<IndexInfo[]> {
    try {
      return await this.tagModel.collection.indexes();
    } catch (error) {
      // 26: the collection does not exist yet.
      if ((error as { code?: number }).code === 26) return [];
      throw error;
    }
  }
}
