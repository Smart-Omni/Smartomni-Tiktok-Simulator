import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/lib/auth';
import type { Aftersale, DemoSession, Order, OrderStatus } from '@/lib/types';
import { actionsFor, hint, OrdersPage, tabOf } from '@/pages/shop/OrdersPage';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const future = new Date(Date.now() + 3600_000).toISOString();
const buyer: DemoSession = { sessionToken: 'tok-b', role: 'BUYER', shopId: 'shop-1', buyerId: 'buyer_1', expiresAt: future };

const order = (id: string, status: OrderStatus, createdAt: string, extra: Partial<Order> = {}): Order => ({
  id,
  shopId: 'shop-1',
  shop: { id: 'shop-1', name: 'Mộc Lan Shop' },
  status,
  createdAt,
  updatedAt: createdAt,
  paidAt: null,
  cancelReason: null,
  buyerRequestedCancel: false,
  recipient: { name: 'An', phone: '0900000001', addressLine: '12 Lê Lợi', district: 'Quận 1', city: 'Hồ Chí Minh' },
  buyer: { id: 'buyer_1', name: 'An' },
  amounts: { currency: 'VND', productTotalVnd: 258000, sellerDiscountVnd: 0, platformDiscountVnd: 0, subTotalVnd: 258000, shippingFeeVnd: 25000, taxVnd: 0, totalVnd: 283000 },
  items: [{ skuId: `${id}-sku`, productId: 'p', productName: 'Áo thun cotton basic', skuName: 'Trắng / M', sellerSku: 'TEE', unitPriceVnd: 129000, quantity: 2 }],
  ...extra,
});

const orders = [
  order('o1', 'UNPAID', '2026-10-21T05:00:00.000Z'),
  order('o2', 'AWAITING_SHIPMENT', '2026-10-21T04:00:00.000Z'),
  order('o3', 'IN_TRANSIT', '2026-10-21T03:00:00.000Z'),
  // bought from another shop than the buyer's own one (shop-1)
  order('o4', 'DELIVERED', '2026-10-21T02:00:00.000Z', { shopId: 'shop-2', shop: { id: 'shop-2', name: 'Pottery Shop' } }),
  order('o5', 'CANCELLED', '2026-10-21T01:00:00.000Z', { cancelReason: 'Changed mind' }),
];

const fulfillment = (orderId: string, tracking: string) => ({
  orderId,
  orderStatus: 'IN_TRANSIT',
  package: { id: `pkg-${orderId}`, status: 'FULFILLING', trackingNumber: tracking, provider: 'Simulator Express (fake carrier)' },
  blockedReason: null,
  tracking: [
    { status: 'PROCESSING', description: 'Seller has arranged the shipment.', at: '2026-10-21T03:10:00.000Z' },
    { status: 'FULFILLING', description: 'Parcel is in transit.', at: '2026-10-21T04:10:00.000Z' },
  ],
});

const renderOrders = () =>
  render(
    <MemoryRouter initialEntries={['/account/orders']}>
      <AuthProvider>
        <Routes>
          <Route path="/account/orders" element={<OrdersPage />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );

describe('tab and action rules', () => {
  it('maps every backend status to one tab', () => {
    const expected: Record<OrderStatus, string> = {
      UNPAID: 'to-pay',
      AWAITING_SHIPMENT: 'to-ship',
      AWAITING_COLLECTION: 'to-ship',
      PARTIALLY_SHIPPING: 'shipping',
      IN_TRANSIT: 'shipping',
      DELIVERED: 'delivered',
      COMPLETED: 'completed',
      CANCELLED: 'cancelled',
    };
    for (const [status, tab] of Object.entries(expected)) expect(tabOf(status as OrderStatus)).toBe(tab);
  });

  it('tells the buyer a paid order is with the seller at once (no hold)', () => {
    const paid = order('p', 'AWAITING_SHIPMENT', '2026-10-21T05:00:00.000Z');
    expect(hint(paid)).toBe('Người bán đang chuẩn bị đơn hàng.');
    expect(hint({ ...paid, buyerRequestedCancel: true })).toBe('Đã yêu cầu hủy, đang chờ người bán.');
  });

  it('offers the buyer actions per status', () => {
    const a = (status: OrderStatus, buyerRequestedCancel = false) => actionsFor({ status, buyerRequestedCancel });
    expect(a('UNPAID')).toEqual(['cancel', 'pay']);
    expect(a('AWAITING_SHIPMENT')).toEqual(['request-cancel']);
    expect(a('AWAITING_SHIPMENT', true)).toEqual([]);
    expect(a('AWAITING_COLLECTION')).toEqual(['track']);
    expect(a('IN_TRANSIT')).toEqual(['track']);
    expect(a('DELIVERED')).toEqual(['receive', 'track', 'return']);
    expect(a('COMPLETED')).toEqual(['track', 'return']);
    expect(a('CANCELLED')).toEqual([]);
  });
});

describe('OrdersPage', () => {
  const calls: { url: string; method: string; body?: unknown }[] = [];
  let returns: Aftersale[];
  let listedOrders: Order[];
  let returnFailure = false;
  let pendingReviews: unknown[] = [];
  let myReviews: unknown[] = [];
  const returnRequest = (id: string, status: string, arbitrationStatus: Aftersale['arbitrationStatus'] = 'NO_ARBITRATION'): Aftersale => ({
    id, orderId: 'o4', kind: 'RETURN', type: 'RETURN_AND_REFUND', status, arbitrationStatus,
    reason: 'DAMAGED_ITEM', role: 'BUYER', rejectReason: null, returnTrackingNumber: null,
    buyer: { id: 'buyer_1', name: 'An' }, refund: { subtotalVnd: 129000, shippingVnd: 0, totalVnd: 129000 },
    createdAt: '2026-10-22T00:00:00Z', updatedAt: '2026-10-22T00:00:00Z',
    items: [{ skuId: 'o4-sku', productName: 'Tee', skuName: 'M', quantity: 1 }],
  });
  beforeEach(() => {
    calls.length = 0;
    returns = [];
    listedOrders = [...orders];
    returnFailure = false;
    pendingReviews = [];
    myReviews = [];
    sessionStorage.clear();
    sessionStorage.setItem('sim.demo-session.BUYER', JSON.stringify(buyer));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET';
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        calls.push({ url, method, body });
        if (url === '/demo/buyer/orders') return json({ items: listedOrders });
        if (url === '/demo/buyer/reviews/pending') return json({ items: pendingReviews });
        if (url === '/demo/buyer/reviews') return json({ items: myReviews });
        if ((url === '/demo/shops/shop-1/aftersale' || url === '/demo/shops/shop-2/aftersale') && method === 'GET') {
          return json({ items: url.includes('shop-2') ? returns : [], requestReasons: ['CHANGED_MIND', 'DAMAGED_ITEM', 'OTHER'], rejectReasons: [] });
        }
        const f = /\/orders\/(o\d)\/fulfillment$/.exec(url);
        if (f) return json(fulfillment(f[1], `SIM-${f[1]}`));
        const cancelled = /\/aftersale\/(r\d+)\/cancel$/.exec(url);
        if (cancelled && method === 'POST') {
          if (returnFailure) return json({ code: 'invalid_transition', message: 'The request changed. Refresh and try again.' }, 400);
          returns = returns.map((r) => (r.id === cancelled[1] ? { ...r, status: 'RETURN_OR_REFUND_REQUEST_CANCEL' } : r));
          return json({ request: returns.find((r) => r.id === cancelled[1]) }, 201);
        }
        if (method === 'POST') return json({}, 201);
        return json({ message: 'nope' }, 404);
      }),
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const card = (id: string) => screen.getByRole('article', { name: `Đơn hàng ${id}` });

  it('shows the seller proposal returned with an aftersale request without changing its type', async () => {
    returns = [{ ...returnRequest('proposal', 'RETURN_OR_REFUND_REQUEST_PENDING'), sellerProposedReturnType: 'REFUND' }];
    renderOrders();
    expect(await screen.findByText('Đề xuất của người bán: Chỉ hoàn tiền')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Yêu cầu trả hàng proposal' })).getByText('Trả hàng và hoàn tiền')).toBeTruthy();
    expect(calls.filter((c) => c.method !== 'GET')).toHaveLength(0);
  });

  it('counts orders per tab and filters by tab', async () => {
    renderOrders();
    expect(await screen.findByRole('tab', { name: 'Tất cả (5)' })).toBeTruthy();
    for (const name of ['Chờ thanh toán (1)', 'Chờ giao hàng (1)', 'Đang giao (1)', 'Đã giao (1)', 'Đã hủy (1)']) expect(screen.getByRole('tab', { name })).toBeTruthy();
    expect(screen.getAllByRole('article')).toHaveLength(5);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Đã giao (1)' }));
    expect(screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['Đơn hàng o4']);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Đã hủy (1)' }));
    expect(within(card('o5')).getByText('Đã hủy: Đổi ý, không muốn mua nữa')).toBeTruthy();
  });

  it('counts and filters completed orders separately from delivered orders', async () => {
    listedOrders.push(order('o6', 'COMPLETED', '2026-10-22T00:00:00Z'));
    renderOrders();
    const completed = await screen.findByRole('tab', { name: 'Hoàn thành (1)' });
    expect(screen.getByRole('tab', { name: 'Đã giao (1)' })).toBeTruthy();
    fireEvent.mouseDown(completed);
    expect(screen.getAllByRole('article').map((item) => item.getAttribute('aria-label'))).toEqual(['Đơn hàng o6']);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Đã giao (1)' }));
    expect(screen.getAllByRole('article').map((item) => item.getAttribute('aria-label'))).toEqual(['Đơn hàng o4']);
  });

  it('lists the orders of every shop and names the shop on each card', async () => {
    renderOrders();
    await screen.findByRole('article', { name: 'Đơn hàng o1' });
    expect(within(card('o1')).getByText('Mộc Lan Shop')).toBeTruthy();
    expect(within(card('o4')).getByText('Pottery Shop')).toBeTruthy();
    expect(calls.filter((c) => c.url.endsWith('/aftersale')).map((c) => c.url).sort()).toEqual(['/demo/shops/shop-1/aftersale', '/demo/shops/shop-2/aftersale']);
  });

  it('shows the actions of each status on the cards', async () => {
    renderOrders();
    await screen.findByRole('article', { name: 'Đơn hàng o1' });
    const names = (id: string) => within(card(id)).queryAllByRole('button').filter((b) => !b.hasAttribute('aria-controls')).map((b) => b.textContent);
    expect(names('o1')).toEqual(['Hủy', 'Thanh toán ngay']);
    expect(names('o2')).toEqual(['Hủy']);
    expect(names('o3')).toEqual(['Theo dõi']);
    expect(names('o4')).toEqual(['Đã nhận hàng', 'Theo dõi', 'Yêu cầu trả hàng']);
    expect(names('o5')).toEqual([]);
  });

  it('confirms receipt of a delivered order in the shop that sold it', async () => {
    renderOrders();
    await screen.findByRole('article', { name: 'Đơn hàng o4' });
    fireEvent.click(within(card('o4')).getByRole('button', { name: 'Đã nhận hàng' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Xác nhận đã nhận đơn hàng #o4?')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.url === '/demo/shops/shop-2/orders/o4/confirm-receipt')).toBe(true));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('rates the items of a completed order from its card, and links a rated order to the review', async () => {
    listedOrders.push(order('o6', 'COMPLETED', '2026-10-22T00:00:00Z'), order('o7', 'COMPLETED', '2026-10-22T01:00:00Z'));
    pendingReviews = [{ orderId: 'o6', shop: { id: 'shop-1', name: 'Mộc Lan Shop' }, completedAt: '2026-10-22T00:00:00Z', rateBefore: '2026-11-21T00:00:00Z', items: [{ skuId: 'o6-sku', productId: 'p', productName: 'Áo thun cotton basic', variant: 'Trắng / M', quantity: 2 }] }];
    myReviews = [{ id: 'r9', shopId: 'shop-1', orderId: 'o7' }];
    renderOrders();
    const rated = await screen.findByRole('article', { name: 'Đơn hàng o7' });
    await waitFor(() => expect(within(card('o6')).getByRole('button', { name: 'Đánh giá' })).toBeTruthy());
    expect(within(rated).getByRole('link', { name: 'Xem đánh giá' }).getAttribute('href')).toBe('/account/reviews?tab=mine');

    fireEvent.click(within(card('o6')).getByRole('button', { name: 'Đánh giá' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(within(dialog).getByRole('radiogroup', { name: 'Điểm cho Áo thun cotton basic' })).getByRole('radio', { name: '4 sao' }));
    fireEvent.change(within(dialog).getByLabelText('Chia sẻ thêm về sản phẩm'), { target: { value: '  Nice fabric ' } });
    fireEvent.click(within(within(dialog).getByRole('radiogroup', { name: 'Dịch vụ của người bán của Áo thun cotton basic' })).getByRole('radio', { name: '5 sao' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gửi đánh giá' }));
    await waitFor(() => expect(calls.some((c) => c.url === '/demo/shops/shop-1/orders/o6/reviews')).toBe(true));
    expect(calls.find((c) => c.url === '/demo/shops/shop-1/orders/o6/reviews')?.body).toEqual({
      items: [{ skuId: 'o6-sku', rating: 4, productQuality: null, sellerService: 5, deliverySpeed: null, text: 'Nice fabric', mediaUris: [], anonymous: false }],
    });
  });

  it('collapses each order independently while keeping its summary and total visible', async () => {
    renderOrders();
    const unpaid = await screen.findByRole('article', { name: 'Đơn hàng o1' });
    const toggle = within(unpaid).getByRole('button', { name: 'Thu gọn đơn hàng o1' });
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(within(unpaid).queryByRole('button', { name: 'Thanh toán ngay' })).toBeNull();
    const header = unpaid.querySelector('header')!;
    expect(within(header).getByText('Mộc Lan Shop')).toBeTruthy();
    expect(within(header).getByText('Chờ thanh toán')).toBeTruthy();
    expect(header.textContent).toContain('283.000');
    expect(within(card('o4')).getByRole('button', { name: 'Yêu cầu trả hàng' })).toBeTruthy();
    fireEvent.click(within(unpaid).getByRole('button', { name: 'Mở rộng đơn hàng o1' }));
    expect(within(unpaid).getByRole('button', { name: 'Thanh toán ngay' })).toBeTruthy();
  });

  it('pays an unpaid order', async () => {
    renderOrders();
    fireEvent.click(within(await screen.findByRole('article', { name: 'Đơn hàng o1' })).getByRole('button', { name: 'Thanh toán ngay' }));
    await waitFor(() => expect(calls).toContainEqual({ url: '/demo/shops/shop-1/orders/o1/pay', method: 'POST', body: undefined }));
  });

  it('cancels an unpaid order at once and asks the seller for an order awaiting shipment', async () => {
    renderOrders();
    fireEvent.click(within(await screen.findByRole('article', { name: 'Đơn hàng o1' })).getByRole('button', { name: 'Hủy' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Hủy đơn hàng' }));
    await waitFor(() => expect(calls).toContainEqual({ url: '/demo/shops/shop-1/orders/o1/cancel', method: 'POST', body: { reason: 'Changed mind' } }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(within(card('o2')).getByRole('button', { name: 'Hủy' }));
    const dialog = await screen.findByRole('dialog', { name: 'Yêu cầu hủy đơn' });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Đặt nhầm' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gửi yêu cầu' }));
    await waitFor(() => expect(calls).toContainEqual({ url: '/demo/shops/shop-1/aftersale/cancellations', method: 'POST', body: { orderId: 'o2', reason: 'ORDERED_BY_MISTAKE' } }));
  });

  it('shows tracking of the shipping order, then of the order chosen with Track', async () => {
    renderOrders();
    const panel = await screen.findByRole('region', { name: 'Theo dõi vận chuyển' });
    expect(await within(panel).findByText('SIM-o3')).toBeTruthy();
    expect(within(panel).getByText('Simulator Express (fake carrier)')).toBeTruthy();
    const timeline = within(panel).getByRole('list', { name: 'Hành trình vận chuyển' });
    expect(within(timeline).getAllByRole('listitem')[0].textContent).toContain('Parcel is in transit.');

    fireEvent.click(within(card('o4')).getByRole('button', { name: 'Theo dõi' }));
    expect(await within(panel).findByText('SIM-o4')).toBeTruthy();
    // the tracking of an order bought in another shop is read from that shop
    expect(calls).toContainEqual({ url: '/demo/shops/shop-2/orders/o4/fulfillment', method: 'GET', body: undefined });
  });

  it('requests a return with type, reason and items', async () => {
    renderOrders();
    fireEvent.click(within(await screen.findByRole('article', { name: 'Đơn hàng o4' })).getByRole('button', { name: 'Yêu cầu trả hàng' }));
    const dialog = await screen.findByRole('dialog', { name: 'Yêu cầu trả hàng' });
    const submit = within(dialog).getByRole('button', { name: 'Gửi yêu cầu' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.click(within(dialog).getByRole('radio', { name: 'Trả hàng và hoàn tiền' }));
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Hàng bị lỗi hoặc hư hỏng' }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Trả Áo thun cotton basic (Trắng / M)' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tăng số lượng' }));
    expect(within(dialog).getByRole('button', { name: 'Tăng số lượng' }).hasAttribute('disabled')).toBe(true); // bought 2
    fireEvent.click(submit);
    await waitFor(() =>
      expect(calls).toContainEqual({
        url: '/demo/shops/shop-2/aftersale/returns',
        method: 'POST',
        body: { orderId: 'o4', items: [{ skuId: 'o4-sku', quantity: 2 }], returnType: 'RETURN_AND_REFUND', reason: 'DAMAGED_ITEM' },
      }),
    );
  });
  const buttons = (id: string) => within(card(id)).queryAllByRole('button').filter((b) => !b.hasAttribute('aria-controls')).map((b) => b.textContent);

  it('leaves only tracking and cancelling while a return is being handled', async () => {
    returns = [returnRequest('r1', 'AWAITING_BUYER_SHIP')];
    renderOrders();
    await screen.findByRole('group', { name: 'Yêu cầu trả hàng r1' });
    expect(buttons('o4')).toEqual(['Theo dõi', 'Hủy hoàn trả']);
    expect(within(card('o4')).getByText('Yêu cầu trả hàng đang được xử lý.')).toBeTruthy();
  });

  it('leaves only tracking once the return parcel is on its way', async () => {
    returns = [returnRequest('r1', 'BUYER_SHIPPED_ITEM')];
    renderOrders();
    await screen.findByRole('group', { name: 'Yêu cầu trả hàng r1' });
    expect(buttons('o4')).toEqual(['Theo dõi']);
  });

  it('offers the normal order actions again after the return is over', async () => {
    returns = [returnRequest('r1', 'REFUND_OR_RETURN_REQUEST_REJECT')];
    renderOrders();
    await screen.findByRole('group', { name: 'Yêu cầu trả hàng r1' });
    expect(buttons('o4')).toEqual(['Đã nhận hàng', 'Theo dõi', 'Yêu cầu trả hàng']);
  });

  it.each(['RETURN_OR_REFUND_REQUEST_SUCCESS', 'RETURN_OR_REFUND_REQUEST_COMPLETE'])('leaves only tracking when every unit is refunded (%s)', async (status) => {
    returns = [returnRequest('r1', status), returnRequest('r2', status)]; // 1 unit each, o4 has 2
    renderOrders();
    await screen.findByRole('group', { name: 'Yêu cầu trả hàng r1' });
    expect(buttons('o4')).toEqual(['Theo dõi']);
    expect(within(card('o4')).getByText('Toàn bộ sản phẩm đã được chấp nhận hoàn tiền.')).toBeTruthy();
  });

  it('keeps the normal actions for the units that were not refunded', async () => {
    returns = [returnRequest('r1', 'RETURN_OR_REFUND_REQUEST_SUCCESS'), returnRequest('r2', 'RETURN_OR_REFUND_REQUEST_CANCEL')];
    renderOrders();
    await screen.findByRole('group', { name: 'Yêu cầu trả hàng r1' });
    expect(buttons('o4')).toEqual(['Đã nhận hàng', 'Theo dõi', 'Yêu cầu trả hàng']);
  });

  it('cancels one return after confirmation, in the order shop, and keeps the others', async () => {
    returns = [returnRequest('r1', 'RETURN_OR_REFUND_REQUEST_PENDING'), returnRequest('r2', 'AWAITING_BUYER_SHIP')];
    returnFailure = true;
    renderOrders();
    const first = await screen.findByRole('group', { name: 'Yêu cầu trả hàng r1' });
    fireEvent.click(within(first).getByRole('button', { name: 'Hủy hoàn trả' }));
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
    const dialog = await screen.findByRole('dialog', { name: 'Hủy hoàn trả?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy hoàn trả' }));
    expect(await within(dialog).findByRole('alert')).toHaveProperty('textContent', 'Không thể thực hiện thao tác này ở trạng thái hiện tại. Hãy tải lại trang.');
    returnFailure = false;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy hoàn trả' }));
    await waitFor(() => expect(within(screen.getByRole('group', { name: 'Yêu cầu trả hàng r1' })).getByText('Đã hủy hoàn trả')).toBeTruthy());
    expect(calls).toContainEqual({ url: '/demo/shops/shop-2/aftersale/r1/cancel', method: 'POST', body: undefined });
    await waitFor(() => expect(buttons('o4')).toEqual(['Theo dõi', 'Hủy hoàn trả'])); // r2 is still being handled
  });
});
