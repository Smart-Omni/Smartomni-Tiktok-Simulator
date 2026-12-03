import { averageRating, decodeCursor, encodeCursor, maskName, ReviewRuleError } from '../src/reviews/review-rules';

describe('review rules', () => {
  it('masks a name to first and last letter', () => {
    expect(maskName('Linh Tran')).toBe('L***n');
    expect(maskName('Nguyễn Văn An')).toBe('N***n');
    expect(maskName('A')).toBe('A***');
    expect(maskName('   ')).toBe('***');
  });

  it('averages to one decimal and is null without reviews', () => {
    expect(averageRating({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 })).toBeNull();
    expect(averageRating({ 1: 0, 2: 0, 3: 0, 4: 1, 5: 2 })).toBe(4.7);
    expect(averageRating({ 1: 1, 2: 0, 3: 0, 4: 0, 5: 0 })).toBe(1);
  });

  it('round-trips a page cursor and refuses garbage', () => {
    const c = { createdAt: new Date('2026-11-01T10:00:00.000Z'), id: 'abc' };
    expect(decodeCursor(encodeCursor(c))).toEqual(c);
    expect(decodeCursor(undefined)).toBeUndefined();
    expect(decodeCursor('')).toBeUndefined();
    expect(() => decodeCursor('not-a-token')).toThrow(ReviewRuleError);
    expect(() => decodeCursor(Buffer.from('["nope","x"]').toString('base64url'))).toThrow(ReviewRuleError);
  });
});
