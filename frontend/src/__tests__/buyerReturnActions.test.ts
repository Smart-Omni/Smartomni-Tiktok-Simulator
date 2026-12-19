import { describe, expect, it } from 'vitest';
import { buyerReturnActions } from '@/components/shop/BuyerAftersaleRequests';
import type { Aftersale } from '@/lib/types';

const actions = (status: string, arbitrationStatus = 'NO_ARBITRATION') => buyerReturnActions({ kind: 'RETURN', status, arbitrationStatus } as Aftersale);

describe('buyerReturnActions', () => {
  it.each(['RETURN_OR_REFUND_REQUEST_PENDING', 'AWAITING_BUYER_SHIP', 'BUYER_SHIPPED_ITEM', 'REFUND_OR_RETURN_REQUEST_REJECT', 'REJECT_RECEIVE_PACKAGE'])('offers a dispute on %s', (status) => {
    expect(actions(status)).toContain('dispute');
  });

  it.each(['RETURN_OR_REFUND_REQUEST_CANCEL', 'RETURN_OR_REFUND_REQUEST_SUCCESS', 'RETURN_OR_REFUND_REQUEST_COMPLETE'])('offers nothing on %s', (status) => {
    expect(actions(status)).toEqual([]);
  });

  it('offers no second dispute', () => {
    expect(actions('REFUND_OR_RETURN_REQUEST_REJECT', 'ARBITRATION_LOSS')).toEqual([]);
  });
});
