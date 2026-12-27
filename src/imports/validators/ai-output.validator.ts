import { Injectable, Logger } from '@nestjs/common';
import { ZodError } from 'zod';
import {
  AiQuestionBatchItem,
  AiQuestionOutput,
} from '../types/ai-question-output';
import {
  AiQuestionBatchEnvelopeSchema,
  AiQuestionBatchItemSchema,
  AiQuestionBatchOutputSchema,
  AiQuestionOutputSchema,
} from '../prompt/schemas';
import { jsonPreview, salvageJson } from '../utils/json-salvage.util';

export class AiOutputValidationError extends Error {
  constructor(
    message: string,
    readonly details?: string[],
  ) {
    super(message);
    this.name = 'AiOutputValidationError';
  }
}

export interface AiOutputValidationContext {
  chunkIndex?: number;
  questionNumbers?: number[];
  finishReason?: string | null;
  completionTokens?: number | null;
  responseChars?: number;
}

/** One batch entry that failed the schema, reported instead of failing the batch. */
export interface InvalidBatchItem {
  /** Question number the model gave, when it is readable. */
  number?: number;
  details: string[];
}

@Injectable()
export class AiOutputValidator {
  private readonly logger = new Logger(AiOutputValidator.name);

  validate(
    rawJson: string,
    context: AiOutputValidationContext = {},
  ): AiQuestionOutput {
    const parsed = this.parseModelJson(rawJson, context, 'single');

    try {
      return AiQuestionOutputSchema.parse(parsed);
    } catch (error) {
      if (error instanceof ZodError) {
        this.logSchemaFailure('single', context, error);
        throw new AiOutputValidationError(
          'Model response failed schema validation.',
          error.issues.map(
            issue => `${issue.path.join('.') || 'root'}: ${issue.message}`,
          ),
        );
      }

      throw error;
    }
  }

  /**
   * Without `onInvalid`, one bad entry rejects the whole batch. With it, bad
   * entries are reported one by one and the valid ones are returned.
   */
  validateBatch(
    rawJson: string,
    context: AiOutputValidationContext = {},
    onInvalid?: (item: InvalidBatchItem) => void,
  ): AiQuestionBatchItem[] {
    const parsed = this.parseModelJson(rawJson, context, 'batch');

    try {
      const questions = onInvalid
        ? this.parseBatchItems(parsed, context, onInvalid)
        : AiQuestionBatchOutputSchema.parse(parsed).questions;
      this.logger.log(
        `[zod] Batch schema validated ${questions.length} question(s)`,
      );
      return questions;
    } catch (error) {
      if (error instanceof ZodError) {
        this.logSchemaFailure('batch', context, error);
        throw new AiOutputValidationError(
          'Model batch response failed schema validation.',
          error.issues.map(
            issue => `${issue.path.join('.') || 'root'}: ${issue.message}`,
          ),
        );
      }

      throw error;
    }
  }

  private parseBatchItems(
    parsed: unknown,
    context: AiOutputValidationContext,
    onInvalid: (item: InvalidBatchItem) => void,
  ): AiQuestionBatchItem[] {
    const { questions } = AiQuestionBatchEnvelopeSchema.parse(parsed);
    const valid: AiQuestionBatchItem[] = [];

    for (const entry of questions) {
      const item = AiQuestionBatchItemSchema.safeParse(entry);
      if (item.success) {
        valid.push(item.data);
        continue;
      }

      this.logSchemaFailure('batch', context, item.error);
      const number = (entry as { number?: unknown } | null)?.number;
      onInvalid({
        number: typeof number === 'number' ? number : undefined,
        details: item.error.issues.map(
          issue => `${issue.path.join('.') || 'root'}: ${issue.message}`,
        ),
      });
    }

    return valid;
  }

  private parseModelJson(
    rawJson: string,
    context: AiOutputValidationContext,
    mode: 'single' | 'batch',
  ): unknown {
    try {
      const result = salvageJson(rawJson);

      if (result.strategy !== 'direct') {
        this.logger.warn(
          `[json] Recovered model JSON via ${result.strategy} (${this.formatContext(context)})`,
        );
      }

      return result.parsed;
    } catch (error) {
      const syntaxMessage =
        error instanceof SyntaxError ? error.message : 'Unknown parse error';

      this.logger.error(
        `[json] Failed to parse model JSON (${this.formatContext(context)}): ${syntaxMessage}; ` +
          `finish_reason=${context.finishReason ?? 'n/a'}, ` +
          `completion_tokens=${context.completionTokens ?? 'n/a'}, ` +
          `chars=${context.responseChars ?? rawJson.length}; ` +
          `preview="${jsonPreview(rawJson)}"`,
      );

      if (context.finishReason === 'length') {
        throw new AiOutputValidationError(
          mode === 'batch'
            ? 'Model batch response was truncated before valid JSON could be produced.'
            : 'Model response was truncated before valid JSON could be produced.',
        );
      }

      throw new AiOutputValidationError(
        mode === 'batch'
          ? 'Model batch response is not valid JSON.'
          : 'Model response is not valid JSON.',
      );
    }
  }

  private logSchemaFailure(
    mode: 'single' | 'batch',
    context: AiOutputValidationContext,
    error: ZodError,
  ): void {
    const issues = error.issues
      .map(issue => `${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('; ');

    this.logger.error(
      `[zod] ${mode} schema validation failed (${this.formatContext(context)}): ${issues}`,
    );
  }

  private formatContext(context: AiOutputValidationContext): string {
    const parts: string[] = [];

    if (context.chunkIndex !== undefined) {
      parts.push(`chunk=${context.chunkIndex}`);
    }

    if (context.questionNumbers?.length) {
      parts.push(`questions=[${context.questionNumbers.join(', ')}]`);
    }

    return parts.length > 0 ? parts.join(', ') : 'no context';
  }
}
