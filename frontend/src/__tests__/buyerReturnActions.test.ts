import { describe, expect, it } from 'vitest';
import { canCancelReturn, isReturnInProgress } from '@/components/shop/BuyerAftersaleRequests';
import type { Aftersale } from '@/lib/types';

const request = (status: string, arbitrationStatus = 'NO_ARBITRATION') => ({ kind: 'RETURN', status, arbitrationStatus }) as Aftersale;

describe('buyer return rules', () => {
  it.each(['RETURN_OR_REFUND_REQUEST_PENDING', 'AWAITING_BUYER_RESPONSE', 'AWAITING_BUYER_SHIP'])('can be cancelled while in %s', (status) => {
    expect(canCancelReturn(request(status))).toBe(true);
    expect(isReturnInProgress(request(status))).toBe(true);
  });

  it('is still in progress but can no longer be cancelled once the parcel is on its way back', () => {
    expect(canCancelReturn(request('BUYER_SHIPPED_ITEM'))).toBe(false);
    expect(isReturnInProgress(request('BUYER_SHIPPED_ITEM'))).toBe(true);
  });

  it.each(['REFUND_OR_RETURN_REQUEST_REJECT', 'REJECT_RECEIVE_PACKAGE', 'RETURN_OR_REFUND_REQUEST_CANCEL', 'RETURN_OR_REFUND_REQUEST_SUCCESS', 'RETURN_OR_REFUND_REQUEST_COMPLETE'])('is over on %s', (status) => {
    expect(canCancelReturn(request(status))).toBe(false);
    expect(isReturnInProgress(request(status))).toBe(false);
  });

  it('is in progress while a dispute is being ruled on', () => {
    expect(isReturnInProgress(request('REFUND_OR_RETURN_REQUEST_REJECT', 'IN_ARBITRATION'))).toBe(true);
    expect(isReturnInProgress(request('REFUND_OR_RETURN_REQUEST_REJECT', 'ARBITRATION_LOSS'))).toBe(false);
  });
});
