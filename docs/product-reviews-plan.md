# Plan: Đánh giá sản phẩm (Ratings & reviews) giống Shopee

Mục tiêu: thay bộ review mock (`frontend/src/mocks/reviews.ts`, 4 review cứng, điểm 4.8/1286 dùng chung cho
mọi sản phẩm) bằng review thật, lưu trong DB, với luồng giống Shopee:

1. Buyer xác nhận đã nhận hàng, rồi đánh giá từng sản phẩm trong đơn Completed (sao, sub-rating, nội dung, ảnh,
   ẩn tên).
2. Trang sản phẩm hiện điểm trung bình, phân bố sao, bộ lọc có số lượng (All, 5★…1★, With comments,
   With media), ảnh review, phản hồi của shop, nút "Helpful".
3. Seller Center có trang Reviews: lọc, xem và trả lời review.
4. Điểm và số lượt đánh giá trên ProductCard / ShopPage lấy từ dữ liệu thật.

> **Trạng thái (2026-12-03): đã làm xong Phase 1-9** trên nhánh `feature/product-reviews`, mỗi phase một commit.
> Khác plan: Phase 4 seed review lịch sử **không gắn đơn** thay vì tạo đơn COMPLETED (DECISIONS RV-4);
> Phase 8 chỉ thêm rating cho sản phẩm, chưa có điểm shop vì chưa trang nào hiển thị (RV-5).

Branch: `feature/product-reviews`, tách từ `develop`.

## Hiện trạng (đã kiểm)

- Backend không có model hay endpoint review. Router TikTok không có review API: `contracts/` chỉ có
  `return_under_review_version` (không liên quan), `docs/smartomni-requirements/` không yêu cầu đọc review.
  ⇒ Review chỉ nằm ở router `/demo` (ghi vào `DECISIONS.md`).
- Frontend: `Reviews()` trong `src/pages/shop/ProductPage.tsx` đọc `mockReviewSummary`; ảnh review là ô màu;
  rating/sold trên card đến từ `src/mocks/catalog.ts`. `docs/tiptopshop-plan.md` ghi rõ rating/review là mock
  (dòng 34, 77, 132): plan này là bước thay mock đó.
- Đơn chỉ lên `COMPLETED` qua Test Console / `test-admin` (`sandbox-admin.controller.ts`,
  `loyalty-admin.controller.ts`). Buyer không có nút "Order received" ⇒ nếu chỉ cho đánh giá đơn Completed thì
  trong demo không có đường nào tới nút "Rate". Plan thêm bước buyer xác nhận nhận hàng (Phase 2).
- Upload ảnh `POST /demo/shops/:shopId/media/images` gọi `assertSellerShop` ⇒ buyer chưa upload được ảnh.

## Quyết định đã chốt (mặc định đề xuất được dùng khi triển khai; tham khảo Shopee, chưa đối chiếu tài liệu Shopee chính thức)

| # | Câu hỏi | Mặc định đề xuất |
|---|---|---|
| Q1 | Khi nào được đánh giá? | Đơn `COMPLETED`, trong **30 ngày** kể từ `completedAt` (BusinessClock). |
| Q2 | Đơn vị đánh giá | Một review cho mỗi **(đơn, SKU)**. `OrderLine` là một dòng/đơn vị, nên nhiều dòng cùng SKU gộp lại. |
| Q3 | Sửa review | Sửa được **1 lần**, trong 30 ngày kể từ lúc tạo. Không xóa. |
| Q4 | Nội dung | Sao 1–5 bắt buộc; text 0–1000 ký tự; tối đa **5 ảnh**; không có video. |
| Q5 | Sub-rating | 3 mục tùy chọn 1–5: Product quality, Seller service, Delivery speed. |
| Q6 | Ẩn tên | Checkbox "Rate anonymously": hiện tên dạng `L***h`; không ẩn thì hiện tên buyer. |
| Q7 | Phản hồi của shop | Một phản hồi / review, tối đa 500 ký tự, seller sửa được. Seller không xóa/ẩn được review. |
| Q8 | Helpful | Buyer đăng nhập bấm/bỏ "Helpful"; không bấm được cho review của mình. |
| Q9 | Dòng đã hoàn tiền / trả hàng | Vẫn cho đánh giá (đơn giản nhất). Có thể đổi sau: chặn SKU đã có aftersale hoàn tiền toàn bộ. |
| Q10 | Điểm hiển thị | Tính khi đọc (`groupBy` theo productId), không lưu cột đếm. Đủ nhanh với dữ liệu simulator. |
| Q11 | Buyer xác nhận nhận hàng | Thêm nút "Order received" cho đơn `DELIVERED` → `COMPLETED` (như Shopee). |

## Thứ tự và lý do

| # | Phase | Vì sao ở vị trí này | Commit |
|---|---|---|---|
| 1 | Schema + migration + service `reviews` | Nền cho mọi phase sau | ⭐ |
| 2 | Buyer xác nhận nhận hàng | Không có nó thì không tới được đơn Completed trong demo | ⭐ |
| 3 | API `/demo` reviews (buyer, public, seller) + upload ảnh cho buyer | Backend xong trước UI | ⭐ |
| 4 | Seed review mẫu | Trang sản phẩm có dữ liệu ngay khi frontend đổi | ✅ |
| 5 | Trang sản phẩm đọc review thật | Thay mock nhìn thấy nhiều nhất | ⭐ |
| 6 | Luồng buyer đánh giá (Orders → Rate, My reviews) | Cần API Phase 3 | ⭐ |
| 7 | Seller Center: trang Reviews + reply | Cần API Phase 3 | ⭐ |
| 8 | Rating thật trên ProductCard / ShopPage | Thay mock rating còn lại | ✅ |
| 9 | Hoàn tất: e2e, tài liệu, xóa `mocks/reviews.ts` | Kiểm toàn bộ sau khi ghép | ✅ |

⭐ = phase quan trọng (đổi hành vi người dùng hoặc API, có migration).

### Quy tắc commit

- Mỗi phase kết thúc bằng **một commit** (Conventional Commits có scope, ví dụ `feat(reviews): ...`), chỉ
  commit khi test gate của phase pass. Phase ⭐ commit riêng.
- Test gate:
  - Backend đổi: trong `backend/`: `npm run typecheck && npm run lint && npm run build && npm test`.
  - Frontend đổi: trong `frontend/`: `npm run typecheck && npm run lint && npm test && npm run build`.
- **`scripts/seed-sales-history.sql` đang ở trạng thái staged (`A`)**: trước Phase 1 phải
  `git restore --staged scripts/seed-sales-history.sql`, hoặc luôn commit bằng đường dẫn cụ thể
  (`git commit -- <files>`), để file đó không lọt vào commit. Không đụng các file untracked khác
  (`scripts/*`, `tiktok_shop_seed_*.json`, `docs/AI_AGENT_LOCAL_VS_LIVE_RULES.md`).
- Không push, không mở PR nếu chưa được yêu cầu.

### Ràng buộc chung (mọi phase)

- Module `reviews` **không** được import vào `TiktokModule` (`test/routers.e2e-spec.ts` kiểm).
- Phase nào đổi route thì cập nhật OpenAPI viết tay trong `backend/src/openapi/` và chạy
  `npm run openapi:export` (`docs/openapi.json`); `test/openapi.e2e-spec.ts` fail nếu thiếu.
- Mọi timestamp review và cửa sổ 30 ngày dùng `BusinessClock`, không dùng `AuthClock`.
- Migration mới, không sửa migration đã áp dụng.
- UI text tiếng Anh; route legacy (`/buyer`, `/seller`, `/console`, `/seller/authorize`) vẫn chạy.
- Dùng lại `api()`, `ApiError`, `useAsync`, `vnd` trong `frontend/src/lib/`.

---

## Phase 1 – Schema, migration, service `reviews` ⭐

Migration `2026120x000000_product_reviews`:

```prisma
model ProductReview {
  id                String   @id @default(uuid())
  externalId        String   @unique          // id hiển thị/API, dạng số chuỗi như các id khác
  shopId            String
  shop              Shop     @relation(fields: [shopId], references: [id], onDelete: Cascade)
  productId         String
  product           Product  @relation(fields: [productId], references: [id], onDelete: Cascade)
  productExternalId String
  skuExternalId     String
  skuName           String                   // snapshot tên biến thể lúc mua
  orderId           String
  order             Order    @relation(fields: [orderId], references: [id], onDelete: Cascade)
  buyerId           String
  buyer             Buyer    @relation(fields: [buyerId], references: [id], onDelete: Cascade)
  rating            Int                      // 1..5
  productQuality    Int?                     // 1..5
  sellerService     Int?
  deliverySpeed     Int?
  text              String   @default("")
  mediaUris         Json     @default("[]")  // uri ảnh MediaAsset, tối đa 5
  anonymous         Boolean  @default(false)
  editCount         Int      @default(0)
  sellerReply       String?
  sellerRepliedAt   DateTime?
  createdAt         DateTime                 // BusinessClock
  updatedAt         DateTime                 // BusinessClock
  helpfulVotes      ProductReviewHelpful[]

  @@unique([orderId, skuExternalId])
  @@index([productId, createdAt])
  @@index([shopId, createdAt])
  @@index([buyerId])
}

model ProductReviewHelpful {
  reviewId  String
  review    ProductReview @relation(fields: [reviewId], references: [id], onDelete: Cascade)
  buyerId   String
  createdAt DateTime
  @@id([reviewId, buyerId])
}
```

Việc cần làm:
1. Thêm 2 model + quan hệ ngược ở `Shop`, `Product`, `Order`, `Buyer`; tạo migration mới.
2. `backend/src/reviews/` (module + service, không controller): `pendingForBuyer`, `create` (theo đơn, nhiều
   SKU trong một lần, trong transaction), `edit`, `listForProduct` (lọc + phân trang keyset), `summary`
   (avg, total, distribution, withText, withMedia), `listForShop`, `reply`, `toggleHelpful`, `maskName`.
   Mọi luật Q1–Q9 kiểm ở service, trả lỗi rõ (`409` đã đánh giá, `422` quá hạn / chưa Completed / quá 5 ảnh).
3. Reset (`backend/src/reset/`): xóa `productReviewHelpful` rồi `productReview` **trước** `order`, `product`,
   `buyer`, cả nhánh theo shop lẫn reset toàn bộ.
4. Test: unit test cho service (luật, mask tên, summary) và `test/seed-reset.e2e-spec.ts` vẫn pass.

## Phase 2 – Buyer xác nhận nhận hàng ⭐

1. `POST /demo/shops/:shopId/orders/:orderId/confirm-receipt` (buyer, chỉ đơn của mình, chỉ `DELIVERED`):
   gọi `orders.transition(..., 'COMPLETED', 'BUYER', ...)` để webhook / audit chạy như các transition khác.
2. Ghi vào `DECISIONS.md` (TikTok thật tự complete sau một khoảng thời gian; simulator thêm nút cho demo).
3. OpenAPI + export; e2e test trong `test/marketplace-buyer.e2e-spec.ts` (sai role, sai trạng thái, thành công).
4. Frontend: nút "Order received" ở tab Delivered của `OrdersPage` + test.

## Phase 3 – API `/demo` reviews ⭐

Controller `backend/src/demo/reviews.controller.ts` (JSON camelCase như các `/demo` khác):

| Method | Path | Ai gọi |
|---|---|---|
| GET | `/demo/catalog/:shopId/:productId/reviews?rating=&withMedia=&withText=&pageToken=&pageSize=` | Public (như `catalog/:shopId/:productId`) — trả `summary` + `items` |
| GET | `/demo/buyer/reviews/pending` | Buyer: các (đơn, SKU) Completed chưa đánh giá, còn trong hạn |
| GET | `/demo/buyer/reviews` | Buyer: review của mình (kèm `canEdit`) |
| POST | `/demo/shops/:shopId/orders/:orderId/reviews` | Buyer: `{ items: [{ skuId, rating, productQuality?, sellerService?, deliverySpeed?, text, mediaUris, anonymous }] }` |
| PATCH | `/demo/buyer/reviews/:reviewId` | Buyer: sửa 1 lần |
| PUT / DELETE | `/demo/reviews/:reviewId/helpful` | Buyer: bấm / bỏ Helpful |
| GET | `/demo/shops/:shopId/reviews?rating=&replied=&withMedia=&pageToken=` | Seller của shop |
| PUT | `/demo/shops/:shopId/reviews/:reviewId/reply` | Seller: `{ text }` tạo hoặc sửa phản hồi |

Upload ảnh cho buyer: mở `POST /demo/shops/:shopId/media/images` cho **buyer có ít nhất một đơn
`COMPLETED` ở shop đó** (seller vẫn như cũ). Ảnh lưu `MediaAsset` của shop đó; `mediaUris` khi tạo review phải
là ảnh thuộc cùng shop. Ghi lại trong `DECISIONS.md`.

Việc khác: OpenAPI + `docs/openapi.json`; `docs/api-reference.md`; e2e `test/demo-reviews.e2e-spec.ts` phủ
luật Q1–Q8, phân quyền (buyer khác, seller shop khác, không session) và lọc/đếm của summary.

## Phase 4 – Seed review mẫu

1. Trong `backend/src/seed/seed-reviews.ts`: 1–6 review cho mỗi sản phẩm đang bán (phân bố sao lệch về 5★,
   một số có text, có ảnh, có phản hồi shop, có ẩn tên).
   **Đổi so với bản đầu:** không tạo đơn `COMPLETED` giả. Seed mặc định hiện không tạo đơn nào và chạy mỗi lần
   khởi động; đơn seed sẽ lọt vào SmartOmni (Search Orders), finance và mọi test e2e. Review seed là dữ liệu
   lịch sử **không gắn đơn và buyer** (`orderId`/`buyerId` null, có `authorName`; migration mới
   `20261203010000`). Review tạo qua API luôn gắn đơn. Ghi ở `DECISIONS.md` RV-4.
2. Dữ liệu **cố định** (không random theo thời gian chạy, timestamp theo BusinessClock gốc), seed lại không
   nhân bản (upsert theo `externalId`). Ảnh review: dùng lại ảnh sản phẩm đã seed, không thêm file nhị phân.
3. Test: `seed-reset.e2e-spec.ts` (seed 2 lần, số review không đổi; reset sạch).

## Phase 5 – Trang sản phẩm đọc review thật ⭐

1. `src/lib/endpoints.ts`: `getProductReviews`, kiểu dữ liệu.
2. Viết lại `Reviews()` thành `src/components/shop/ProductReviews.tsx`:
   - Khối tổng: điểm `/5`, sao, số lượt; thanh phân bố.
   - Chip lọc có số: All, 5★, 4★, 3★, 2★, 1★, With comments (n), With media (n).
   - Mỗi review: avatar chữ cái, tên (hoặc tên đã ẩn), sao, ngày giờ, "Variation: …", sub-rating, text, ảnh
     (bấm mở lớn), khối "Seller's response", nút "Helpful (n)".
   - Phân trang "Load more"; trạng thái loading / empty ("No reviews yet") / lỗi.
3. Bỏ nhãn "Demo reviews"; `ProductPage` không còn import `mockReviewSummary` (chưa xóa file mock).
4. Cập nhật `src/__tests__/ProductPage.test.tsx` và thêm `ProductReviews.test.tsx`.

## Phase 6 – Luồng buyer đánh giá ⭐

1. `OrdersPage`: đơn Completed có nút "Rate" (còn SKU chưa đánh giá, còn hạn) / "View rating".
2. Dialog "Rate products" (như Shopee): mỗi SKU một khối — sao, 3 sub-rating, textarea có đếm ký tự, upload
   tối đa 5 ảnh, "Rate anonymously"; nút Submit gửi một lần cho cả đơn.
3. Trang `/account/reviews` ("My reviews"): danh sách review đã viết, nút Edit khi `canEdit`.
4. Test Vitest cho dialog (validate, gửi đúng body, lỗi 409/422).

## Phase 7 – Seller Center: Reviews ⭐

1. Route `/seller-center/reviews` + mục menu "Reviews".
2. Bảng/danh sách: sản phẩm, biến thể, sao, nội dung, ảnh, ngày, trạng thái phản hồi; lọc theo sao,
   "To reply / Replied", "With media"; ô thống kê (điểm shop, tổng review, tỉ lệ đã trả lời).
3. Reply inline (tạo/sửa), giới hạn 500 ký tự.
4. Test Vitest (`SellerCenterPages.test.tsx` hoặc file mới).

## Phase 8 – Rating thật trên ProductCard / ShopPage

1. Thêm `rating` (avg, 1 chữ số thập phân hoặc `null`) và `reviewCount` vào `GET /demo/catalog` và
   `GET /demo/catalog/:shopId/:productId`; thêm điểm shop vào API shop nếu có (OpenAPI + export).
2. `ProductCard`, `ProductPage` (dòng ★ | sold), `ShopPage` dùng số thật; không có review thì ẩn sao.
   `sold` vẫn từ mock (ngoài phạm vi).
3. Bỏ `rating` khỏi `src/mocks/catalog.ts` khi không còn chỗ dùng; cập nhật test HomePage/ShopPage.

## Phase 9 – Hoàn tất

1. Xóa `frontend/src/mocks/reviews.ts` và export trong `mocks/index.ts`.
2. E2E Playwright (`e2e/`): buyer nhận hàng → đánh giá có ảnh → review hiện ở trang sản phẩm → seller trả lời
   → buyer thấy phản hồi. Các e2e cũ vẫn pass.
3. Tài liệu: `README.md` (mục review), `DECISIONS.md`, `docs/api-reference.md`, `docs/tiptopshop-plan.md`
   (ghi rating/review không còn là mock).
4. Chạy đủ test gate backend + frontend + e2e, ghi kết quả.

## Ngoài phạm vi

- Video trong review, xu thưởng khi đánh giá, báo cáo review vi phạm, kiểm duyệt nội dung.
- Review API / webhook trên router TikTok (SmartOmni không cần; có thể làm sau nếu yêu cầu đổi).
