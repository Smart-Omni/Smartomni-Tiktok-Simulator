import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '@/lib/api';
import { errorText } from '@/lib/errorText';
import { cancelReasonLabel, discountLabel, labelOf, reasonText, trackingText } from '@/lib/labels';

const fail = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
const errorOf = (path: string) => api(path).then(() => { throw new Error('expected a failure'); }, (e: ApiError) => e);

describe('labels', () => {
  it.each([
    'UNPAID', 'AWAITING_SHIPMENT', 'AWAITING_COLLECTION', 'PARTIALLY_SHIPPING', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED', 'CANCELLED',
    'CANCELLATION_REQUEST_PENDING', 'CANCELLATION_REQUEST_SUCCESS', 'CANCELLATION_REQUEST_CANCELLED', 'CANCELLATION_REQUEST_COMPLETE',
    'RETURN_OR_REFUND_REQUEST_PENDING', 'AWAITING_BUYER_RESPONSE', 'REFUND_OR_RETURN_REQUEST_REJECT', 'AWAITING_BUYER_SHIP', 'BUYER_SHIPPED_ITEM',
    'REJECT_RECEIVE_PACKAGE', 'RETURN_OR_REFUND_REQUEST_SUCCESS', 'RETURN_OR_REFUND_REQUEST_CANCEL', 'RETURN_OR_REFUND_REQUEST_COMPLETE',
    'NO_ARBITRATION', 'IN_ARBITRATION', 'ARBITRATION_WIN', 'ARBITRATION_LOSS', 'REFUND', 'RETURN_AND_REFUND',
    'CHANGED_MIND', 'DAMAGED_ITEM', 'NOT_AS_DESCRIBED', 'WRONG_ITEM', 'OTHER',
  ])('has a label for %s', (code) => {
    expect(labelOf(code)).not.toBe(code);
  });

  it('shows an unknown code and a custom cancel reason as they are', () => {
    expect(labelOf('SOMETHING_NEW')).toBe('SOMETHING_NEW');
    expect(cancelReasonLabel('Out of stock')).toBe('Hết hàng');
    expect(cancelReasonLabel('Called the shop')).toBe('Called the shop');
    expect(reasonText('CHANGED_MIND')).toBe('Changed mind');
  });

  it('translates carrier events and voucher discounts, and keeps what it does not know', () => {
    expect(trackingText('Your package was delivered!')).toBe('Kiện hàng đã được giao!');
    expect(trackingText('Delivery attempt failed: nobody home')).toBe('Giao hàng không thành công: nobody home');
    expect(trackingText('Something else')).toBe('Something else');
    expect(discountLabel('10% off (max 30000 VND)')).toBe('Giảm 10% (tối đa ₫30.000)');
    expect(discountLabel('20000 VND off')).toBe('Giảm ₫20.000');
    expect(discountLabel('free gift')).toBe('free gift');
  });
});

describe('error texts', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('translates by code, then by message, and keeps the rest', () => {
    expect(errorText('this coupon has expired', 'coupon_expired')).toBe('Voucher đã hết hạn.');
    expect(errorText('the order must be at least 200000 VND to use this coupon', 'coupon_min_spend')).toContain('₫200.000');
    expect(errorText('Unknown order')).toBe('Không tìm thấy đơn hàng.');
    expect(errorText('Something new', 'new_code')).toBe('Something new');
  });

  it('api() translates /demo errors and keeps the original', async () => {
    fail(400, { code: 'return_window_closed', message: 'the 15-day return window closed' });
    const e = await errorOf('/demo/x');
    expect(e.message).toBe('Đã hết thời hạn trả hàng.');
    expect(e).toMatchObject({ code: 'return_window_closed', status: 400, originalMessage: 'the 15-day return window closed' });
  });

  it('api() leaves /test-admin errors alone', async () => {
    fail(400, { code: 'invalid_decision', message: 'the request is X; this action needs Y' });
    expect((await errorOf('/test-admin/x')).message).toBe('the request is X; this action needs Y');
  });
});
