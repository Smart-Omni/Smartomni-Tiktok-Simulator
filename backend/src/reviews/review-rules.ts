import { HttpException, HttpStatus } from '@nestjs/common';

/** Shopee-style limits (docs/product-reviews-plan.md Q1-Q8, DECISIONS RV-2). Windows run on the BUSINESS clock. */
export const REVIEW_WINDOW_DAYS = 30;
export const EDIT_WINDOW_DAYS = 30;
export const MAX_EDITS = 1;
export const MAX_REVIEW_MEDIA = 5;
export const MAX_REVIEW_TEXT = 1000;
export const MAX_REPLY_TEXT = 500;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** A review rule violation with a stable machine code (`{code, message}` like the coupon and order rules). */
export class ReviewRuleError extends HttpException {
  constructor(readonly code: string, message: string, status: HttpStatus = HttpStatus.UNPROCESSABLE_ENTITY) {
    super({ code, message }, status);
  }
}

/** "Linh Tran" -> "L***n"; one-letter names stay "L***". Used when the buyer rated anonymously. */
export function maskName(name: string): string {
  const chars = [...name.replace(/\s+/g, '')];
  if (chars.length === 0) return '***';
  if (chars.length === 1) return `${chars[0]}***`;
  return `${chars[0]}***${chars[chars.length - 1]}`;
}

/** Average rounded to one decimal (null when there is no review). */
export function averageRating(distribution: Record<1 | 2 | 3 | 4 | 5, number>): number | null {
  let total = 0;
  let sum = 0;
  for (const star of [1, 2, 3, 4, 5] as const) {
    total += distribution[star];
    sum += star * distribution[star];
  }
  return total === 0 ? null : Math.round((sum / total) * 10) / 10;
}

/** Opaque keyset token over (createdAt DESC, id DESC). */
export interface PageCursor {
  createdAt: Date;
  id: string;
}
export function encodeCursor(c: PageCursor): string {
  return Buffer.from(JSON.stringify([c.createdAt.toISOString(), c.id])).toString('base64url');
}
export function decodeCursor(token: string | undefined): PageCursor | undefined {
  if (!token) return undefined;
  try {
    const raw: unknown = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
    if (Array.isArray(raw) && typeof raw[0] === 'string' && typeof raw[1] === 'string') {
      const createdAt = new Date(raw[0]);
      if (!Number.isNaN(createdAt.getTime())) return { createdAt, id: raw[1] };
    }
  } catch {
    // fall through
  }
  throw new ReviewRuleError('invalid_page_token', 'pageToken is not valid', HttpStatus.BAD_REQUEST);
}
