import { Json, PathsFragment, arr, bool, int, obj, op, str } from './helpers';

/**
 * Product reviews on the demo router (backend/src/demo/reviews.controller.ts, backend/src/reviews/reviews.service.ts).
 * Not a TikTok API (DECISIONS RV-1). Rule errors are `{code, message}` bodies with the status given per operation.
 */

const SESSION = ['DemoSession'];
const UNAUTH = 'Missing, unknown or expired `x-demo-session` header (DemoSessionGuard).';
const VALIDATION = 'Body/query failed zod validation (`message: "Validation failed"` plus `issues: [{path, message}]`).';
const NOT_BUYER = 'The session is not a BUYER session.';
const shopId = { name: 'shopId', description: 'Shop id (Shop.id).', example: '3f6c1d0e-8a54-4a52-9c7e-0d2b6f1a9b11' };
const reviewId = { name: 'reviewId', description: 'Review id (`id` of a review view).', example: '7800123456789012345' };
const orderId = { name: 'orderId', description: 'Marketplace order id (Order.externalId).', example: '576011223344556677' };
const productId = { name: 'productId', description: 'Marketplace product id (Product.externalId).', example: '7500123456789012' };
const dt = (d?: string, nullable = false): Json => str(d, { format: 'date-time', ...(nullable ? { nullable: true } : {}) });
const starN = (d: string): Json => int(d, { minimum: 1, maximum: 5, nullable: true });

const Review: Json = obj(
  {
    id: str('Review id'),
    shopId: str('Shop.id of the reviewed product'),
    orderId: str('Order.externalId; null for a seeded historical review (DECISIONS RV-4)', { nullable: true }),
    productId: str('Product.externalId'),
    productTitle: str(),
    skuId: str('Sku.externalId'),
    variant: str('Variant name at purchase time'),
    rating: int('1-5', { minimum: 1, maximum: 5 }),
    productQuality: starN('Optional sub-rating'),
    sellerService: starN('Optional sub-rating'),
    deliverySpeed: starN('Optional sub-rating'),
    text: str('0-1000 chars (may be empty)'),
    media: arr(obj({ uri: str('`sim-media/{uuid}` (or a seeded http(s) URL)'), url: str('Public image URL') })),
    anonymous: bool(),
    author: str('Buyer name (or the display name of a seeded review), `F***l` (first and last letter) when anonymous'),
    edited: bool('True after the one allowed edit'),
    createdAt: dt('Business clock'),
    updatedAt: dt('Business clock'),
    sellerReply: { ...obj({ text: str(), repliedAt: dt(undefined, true) }), nullable: true },
    helpfulCount: int(),
    votedHelpful: bool('The viewing buyer voted this review helpful'),
    isMine: bool('Written by the viewing buyer'),
    canEdit: bool('The viewing buyer can still edit it (no edit yet, within 30 days)'),
  },
  ['id', 'shopId', 'rating', 'text', 'media', 'author', 'createdAt', 'helpfulCount'],
);
const reviewExample = {
  id: '7800123456789012345',
  shopId: '3f6c1d0e-8a54-4a52-9c7e-0d2b6f1a9b11',
  orderId: '576011223344556677',
  productId: '7500123456789012',
  productTitle: 'Áo thun cotton basic',
  skuId: '7510123456789013',
  variant: 'Trắng / M',
  rating: 5,
  productQuality: 5,
  sellerService: 4,
  deliverySpeed: 5,
  text: 'Soft fabric, true to size.',
  media: [{ uri: 'sim-media/0b6f1c2e-4d7a-4f0e-9a51-2c3d4e5f6a7b', url: 'http://localhost:8090/demo/media/images/0b6f1c2e-4d7a-4f0e-9a51-2c3d4e5f6a7b' }],
  anonymous: false,
  author: 'Lan Phạm',
  edited: false,
  createdAt: '2026-10-20T08:00:00.000Z',
  updatedAt: '2026-10-20T08:00:00.000Z',
  sellerReply: { text: 'Thank you!', repliedAt: '2026-10-21T08:00:00.000Z' },
  helpfulCount: 2,
  votedHelpful: false,
  isMine: false,
  canEdit: false,
};
const Summary: Json = obj(
  {
    average: { type: 'number', nullable: true, description: 'Average rating, one decimal; null without reviews' },
    total: int(),
    distribution: obj({ '5': int(), '4': int(), '3': int(), '2': int(), '1': int() }),
    withText: int('Reviews with a non-empty text'),
    withMedia: int('Reviews with at least one image'),
  },
  ['average', 'total', 'distribution', 'withText', 'withMedia'],
);
const summaryExample = { average: 4.7, total: 3, distribution: { '5': 2, '4': 1, '3': 0, '2': 0, '1': 0 }, withText: 3, withMedia: 1 };
const flag = (d: string) => ({ schema: str(undefined, { enum: ['true', 'false'] }), description: d });
const listQuery = [
  { name: 'rating', description: 'Only this star rating (1-5).', schema: int(undefined, { minimum: 1, maximum: 5 }) },
  { name: 'withMedia', ...flag('`true`: only reviews with images.') },
  { name: 'withText', ...flag('`true`: only reviews with a text.') },
  { name: 'pageToken', description: 'Opaque `nextPageToken` of the previous page (newest first). A bad token is 400 `invalid_page_token`.' },
  { name: 'pageSize', description: '1-50, default 10.', schema: int(undefined, { minimum: 1, maximum: 50, default: 10 }) },
];
const ReviewFields: Record<string, Json> = {
  rating: int('1-5', { minimum: 1, maximum: 5 }),
  productQuality: starN('1-5 or null'),
  sellerService: starN('1-5 or null'),
  deliverySpeed: starN('1-5 or null'),
  text: str('0-1000 chars, trimmed', { maxLength: 1000 }),
  mediaUris: { ...arr(str('`uri` returned by POST /demo/shops/{shopId}/media/images for the same shop')), maxItems: 5 },
  anonymous: bool('Show the name masked'),
};

export const paths: PathsFragment = {
  '/demo/catalog/{shopId}/{productId}/reviews': {
    get: op({
      tag: 'Demo Reviews',
      summary: 'Product reviews and rating summary (public)',
      description:
        'Public, like the product detail. Newest first. `summary` always covers every review of the product (filters only change `items`). An optional BUYER `x-demo-session` fills `isMine`, `votedHelpful` and `canEdit`; without it they are false.',
      handler: 'ReviewsDemoController.productReviews',
      security: [],
      pathParams: [shopId, productId],
      query: listQuery,
      ok: { description: 'Summary and one page of reviews.', schema: obj({ summary: Summary, items: arr(Review), nextPageToken: str('Empty on the last page') }, ['summary', 'items', 'nextPageToken']), example: { summary: summaryExample, items: [reviewExample], nextPageToken: '' } },
      errors: { 400: `${VALIDATION} Or \`invalid_page_token\`.`, 404: 'Unknown product in this shop.' },
      errorShape: 'nest',
    }),
  },
  '/demo/buyer/reviews/pending': {
    get: op({
      tag: 'Demo Reviews',
      summary: 'Items the buyer can still rate',
      description: 'BUYER only. SKUs of the buyer\'s COMPLETED orders (all shops) without a review, whose order completed less than 30 days ago (business clock). Newest completion first.',
      handler: 'ReviewsDemoController.pending',
      security: SESSION,
      ok: {
        description: 'Orders with items to rate.',
        schema: obj({ items: arr(obj({ orderId: str(), shop: obj({ id: str(), name: str() }), completedAt: dt(), rateBefore: dt('completedAt + 30 days'), items: arr(obj({ skuId: str(), productId: str(), productName: str(), variant: str(), quantity: int() })) })) }, ['items']),
        example: { items: [{ orderId: '576011223344556677', shop: { id: '3f6c1d0e-8a54-4a52-9c7e-0d2b6f1a9b11', name: 'Cửa hàng Mộc Lan' }, completedAt: '2026-10-20T08:00:00.000Z', rateBefore: '2026-11-19T08:00:00.000Z', items: [{ skuId: '7510123456789013', productId: '7500123456789012', productName: 'Áo thun cotton basic', variant: 'Trắng / M', quantity: 2 }] }] },
      },
      errors: { 401: UNAUTH, 403: NOT_BUYER },
      errorShape: 'nest',
    }),
  },
  '/demo/buyer/reviews': {
    get: op({
      tag: 'Demo Reviews',
      summary: 'Reviews written by the buyer',
      description: 'BUYER only, newest first, every shop.',
      handler: 'ReviewsDemoController.mine',
      security: SESSION,
      ok: { description: 'Own reviews.', schema: obj({ items: arr(Review) }, ['items']), example: { items: [{ ...reviewExample, isMine: true, canEdit: true }] } },
      errors: { 401: UNAUTH, 403: NOT_BUYER },
      errorShape: 'nest',
    }),
  },
  '/demo/shops/{shopId}/orders/{orderId}/reviews': {
    post: op({
      tag: 'Demo Reviews',
      summary: 'Rate the items of a completed order',
      description:
        'BUYER only, own order. One review per (order, SKU); several SKUs in one call, all or nothing. Rules: order COMPLETED (422 `order_not_completed`) and completed less than 30 days ago (422 `review_window_closed`); SKU in the order (422 `sku_not_in_order`) and sent once (400 `duplicate_sku`); not rated yet (409 `already_reviewed`); at most 5 images, each uploaded to this shop (400 `too_many_media` / `invalid_media`). Timestamps use the business clock.',
      handler: 'ReviewsDemoController.create',
      security: SESSION,
      pathParams: [shopId, orderId],
      body: {
        schema: obj({ items: { ...arr(obj({ skuId: str('Sku.externalId of an order line'), ...ReviewFields }, ['skuId', 'rating'])), minItems: 1, maxItems: 20 } }, ['items']),
        example: { items: [{ skuId: '7510123456789013', rating: 5, productQuality: 5, sellerService: 4, deliverySpeed: 5, text: 'Soft fabric, true to size.', mediaUris: ['sim-media/0b6f1c2e-4d7a-4f0e-9a51-2c3d4e5f6a7b'], anonymous: false }] },
      },
      ok: { description: 'Created reviews.', schema: obj({ items: arr(Review) }, ['items']), example: { items: [{ ...reviewExample, sellerReply: null, helpfulCount: 0, isMine: true, canEdit: true }] } },
      status: 201,
      errors: { 400: `${VALIDATION} Or duplicate_sku / too_many_media / invalid_media.`, 401: UNAUTH, 403: NOT_BUYER, 404: "Unknown order (or not this buyer's).", 409: '`already_reviewed`.', 422: '`order_not_completed`, `review_window_closed`, `sku_not_in_order`, `product_not_found`.' },
      errorShape: 'nest',
    }),
  },
  '/demo/buyer/reviews/{reviewId}': {
    patch: op({
      tag: 'Demo Reviews',
      summary: 'Edit own review (once)',
      description: 'BUYER only, own review. Only the fields sent change (at least one). One edit (409 `edit_limit_reached`) within 30 days of the review (422 `edit_window_closed`).',
      handler: 'ReviewsDemoController.edit',
      security: SESSION,
      pathParams: [reviewId],
      body: { schema: obj(ReviewFields), example: { rating: 4, text: 'Still good after a week.' } },
      ok: { description: 'Review after the edit.', schema: obj({ review: Review }, ['review']), example: { review: { ...reviewExample, edited: true, isMine: true } } },
      errors: { 400: VALIDATION, 401: UNAUTH, 403: NOT_BUYER, 404: "Unknown review (or not this buyer's).", 409: '`edit_limit_reached`.', 422: '`edit_window_closed`.' },
      errorShape: 'nest',
    }),
  },
  '/demo/reviews/{reviewId}/helpful': {
    put: op({
      tag: 'Demo Reviews',
      summary: 'Vote a review helpful',
      description: 'BUYER only, not own review (403 `own_review`). Idempotent: the count moves once per buyer.',
      handler: 'ReviewsDemoController.helpful',
      security: SESSION,
      pathParams: [reviewId],
      ok: { description: 'New count.', schema: obj({ id: str(), helpfulCount: int(), votedHelpful: bool() }, ['id', 'helpfulCount', 'votedHelpful']), example: { id: '7800123456789012345', helpfulCount: 3, votedHelpful: true } },
      errors: { 401: UNAUTH, 403: `${NOT_BUYER} Or \`own_review\`.`, 404: 'Unknown review.' },
      errorShape: 'nest',
    }),
    delete: op({
      tag: 'Demo Reviews',
      summary: 'Take back a helpful vote',
      description: 'BUYER only. Idempotent.',
      handler: 'ReviewsDemoController.unhelpful',
      security: SESSION,
      pathParams: [reviewId],
      ok: { description: 'New count.', schema: obj({ id: str(), helpfulCount: int(), votedHelpful: bool() }, ['id', 'helpfulCount', 'votedHelpful']), example: { id: '7800123456789012345', helpfulCount: 2, votedHelpful: false } },
      errors: { 401: UNAUTH, 403: `${NOT_BUYER} Or \`own_review\`.`, 404: 'Unknown review.' },
      errorShape: 'nest',
    }),
  },
  '/demo/shops/{shopId}/reviews': {
    get: op({
      tag: 'Demo Reviews',
      summary: 'Reviews of the shop (seller)',
      description: 'SELLER of the shop only. Newest first. `summary` covers every review of the shop and adds `toReply` (reviews without a reply).',
      handler: 'ReviewsDemoController.shopReviews',
      security: SESSION,
      pathParams: [shopId],
      query: [...listQuery, { name: 'replied', ...flag('`true`: only replied; `false`: only still to reply.') }],
      ok: {
        description: 'Summary and one page.',
        schema: obj({ summary: { ...Summary, properties: { ...(Summary.properties as Json), toReply: int() } }, items: arr(Review), nextPageToken: str() }, ['summary', 'items', 'nextPageToken']),
        example: { summary: { ...summaryExample, toReply: 1 }, items: [reviewExample], nextPageToken: '' },
      },
      errors: { 400: VALIDATION, 401: UNAUTH, 403: 'Not the seller of this shop.' },
      errorShape: 'nest',
    }),
  },
  '/demo/shops/{shopId}/reviews/{reviewId}/reply': {
    put: op({
      tag: 'Demo Reviews',
      summary: 'Reply to a review (seller)',
      description: 'SELLER of the shop only. One reply per review; calling again replaces it. 1-500 chars.',
      handler: 'ReviewsDemoController.reply',
      security: SESSION,
      pathParams: [shopId, reviewId],
      body: { schema: obj({ text: str('1-500 chars, trimmed', { minLength: 1, maxLength: 500 }) }, ['text']), example: { text: 'Thank you for your order!' } },
      ok: { description: 'Review with the reply.', schema: obj({ review: Review }, ['review']), example: { review: reviewExample } },
      errors: { 400: VALIDATION, 401: UNAUTH, 403: 'Not the seller of this shop.', 404: 'Unknown review in this shop.' },
      errorShape: 'nest',
    }),
  },
};
