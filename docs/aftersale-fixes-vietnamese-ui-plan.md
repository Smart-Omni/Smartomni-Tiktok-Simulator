# Plan: Sửa luồng hoàn hàng và chuyển giao diện sang tiếng Việt

Hai phần độc lập:

- **Phần A** sửa 7 điểm chưa khớp của luồng hoàn hàng (backend, và một quy tắc hiện nút ở frontend).
- **Phần B** đổi toàn bộ chữ trên frontend sang tiếng Việt. Backend giữ nguyên.

Mỗi phase là một commit, chỉ commit khi cổng kiểm tra của phase đạt. Không push.

| Nhánh | Tách từ | Phase |
|---|---|---|
| `fix/aftersale-consistency` | `feature/test-ship-back-return` (cùng sửa `aftersale.service.ts`) | A1-A3 |
| `feature/vietnamese-ui` | `fix/aftersale-consistency` (cùng sửa nút tranh chấp) | B1-B5 |

**Cổng kiểm tra** (chạy tuần tự, vì chạy song song làm `SellerOrders.test.tsx` quá 5 giây):

- Backend: `npm run typecheck && npm run lint && npm run build && npm test`
- Frontend: `npm run typecheck && npm run lint && npm test && npm run build`

Phần A không cần migration.

---

## Phần A: Luồng hoàn hàng

### Phase A1: Tranh chấp

`fix(aftersale): restrict who can open and rule on a dispute`

| Việc | File |
|---|---|
| `/dispute` chỉ nhận phiên buyer (seller: 403) và chỉ yêu cầu của chính buyer đó (của người khác: 404), dùng lại `ownedByBuyer` | `demo/aftersale.controller.ts`, `aftersale.service.ts` |
| Xóa route `/demo/.../arbitrate` và schema `Arbitrate` | `demo/aftersale.controller.ts` |
| Chặn **mở** tranh chấp khi yêu cầu ở `RETURN_OR_REFUND_REQUEST_CANCEL`, `_SUCCESS`, `_COMPLETE`: 400 `dispute_not_allowed`. Đặt trong `arbitrate()` nên test-admin cũng theo. Phán quyết một tranh chấp đã mở thì không bị chặn | `aftersale.service.ts` |
| Lịch sử: `fromStatus` = `toStatus` = trạng thái hoàn hiện tại; ghi chú là `arbitration: NO_ARBITRATION -> IN_ARBITRATION`, kèm ghi chú của operator nếu có | `aftersale.service.ts` |
| Ẩn nút "Open dispute" theo cùng quy tắc | `BuyerAftersaleRequests.tsx` (`buyerReturnActions`) |
| Bỏ route khỏi OpenAPI, xuất lại `openapi.json`, sửa `api-reference.md` và `seller-center-test-tools-plan.md` dòng 118 | `openapi/simulator.paths.ts`, `docs/` |

Test:

- Sửa `openapi-upgrade-2026.e2e-spec.ts`: bước phán quyết chuyển sang `/test-admin/aftersale/:ref/arbitration`.
- Mới: buyer khác mở tranh chấp nhận 404; phiên seller nhận 403; route `/arbitrate` cũ trả 404.
- Mới: 3 trạng thái bị chặn trả 400 và không sinh webhook; `REJECT` và `REJECT_RECEIVE_PACKAGE` vẫn mở được.
- Mới: nội dung lịch sử; nút tranh chấp ẩn/hiện theo từng trạng thái.

### Phase A2: Số tiền hoàn

`fix(aftersale): make refund amounts add up`

| Việc | File |
|---|---|
| `refunds/calculate`: phí ship chỉ khác 0 khi `request_type = CANCEL` | `aftersale.service.ts` (`calculateRefund`) |
| Tách `distribute()` đang nằm riêng trong finance thành hàm dùng chung | mới: `common/distribute.ts`; sửa `finance.calculator.ts` |
| Khi có `refund_total`, chia cho các dòng theo số tiền đã trả; tổng dòng luôn bằng tổng yêu cầu và không dòng nào vượt số đã trả | `aftersale.service.ts` (`createReturnCore`, `insertRequest`) |
| Cập nhật mô tả Calculate Refund, xuất lại `openapi.json`, sửa `api-reference.md` và `tts-toolkit-alignment.md` dòng 191 | `openapi/tiktok-c.paths.ts`, `docs/` |
| Sửa DA-8 | `DECISIONS.md` |

Test:

- Sửa test Calculate Refund: hoàn cả đơn trả phí ship 0; `CANCEL` vẫn có phí ship.
- Mới: hoàn 100.000đ cho 3 món bằng giá ra 33.334 + 33.333 + 33.333; nhiều món khác giá; không gửi `refund_total` thì như cũ.
- `finance.calculator.spec.ts` phải đạt mà không sửa (chứng minh tách hàm không đổi kết quả).

Yêu cầu đã tạo trước đó không được tính lại.

### Phase A3: Đối soát và tài liệu

`fix(finance): stop holding settlement after a rejected return parcel`

| Việc | File |
|---|---|
| Bỏ `REJECT_RECEIVE_PACKAGE` khỏi `PENDING_RETURN_STATUSES`. Đơn vẫn bị giữ khi `IN_ARBITRATION` | `tiktok/finance.calculator.ts` |
| Sửa F4; thêm mục mới cho quy tắc tranh chấp của A1 | `DECISIONS.md` |
| Mục 8 ghi lại tranh chấp đã hỗ trợ và giới hạn của nó | `smartomni-requirements/phase-07.md` |
| Sửa dòng "Settlement Hold on Active Return" | `tiktok-finance-api-handover.md` |

Test mới: từ chối kiện thì `SETTLED`; mở tranh chấp thì quay lại `UNSETTLED`; có phán quyết thì `SETTLED`.

**Lưu ý:** đơn đã vào sao kê có thể rời sao kê khi buyer mở tranh chấp muộn. Điều này vốn đã xảy ra khi buyer tạo yêu
cầu hoàn cho đơn `COMPLETED`, nên plan giữ cùng cách xử lý và ghi rõ vào F4.

---

## Phần B: Giao diện tiếng Việt

### Phạm vi và cách làm

- **Thay thẳng** chữ tiếng Anh bằng tiếng Việt, không làm nút chuyển ngôn ngữ và không thêm thư viện i18n.
- Phạm vi: trang buyer, Seller Center, đăng nhập, trang cấp quyền `/seller/authorize`, Test Console; gồm cả
  `aria-label`, placeholder, toast, thông báo lỗi do frontend viết.
- **Giữ nguyên:**
  - toàn bộ `backend/`, `contracts/`, và dữ liệu từ DB (tên sản phẩm, tên shop, review, tin nhắn);
  - mã kỹ thuật ở Test Console và ô dữ liệu thô: `IN_ARBITRATION`, tên webhook, scope, đường dẫn API;
  - route, key `sessionStorage`, tên biến, tên test.
- Ngày giờ theo `vi-VN`; tiền vẫn theo định dạng hiện tại.

### Những chỗ dễ sai

1. **Giá trị gửi lên backend không được dịch.** Lý do hủy của seller trong `OrderActions.tsx` đang gửi nguyên văn
   `Out of stock`, và SmartOmni nhận được chuỗi này. Tách thành `{ value, label }`: `value` giữ nguyên, chỉ `label` đổi.
2. **`humanize()` và `label()` sinh chữ từ mã** (khoảng 24 chỗ gọi), không có chuỗi để dịch. Cần bảng nhãn theo mã.
3. **Lỗi từ backend là tiếng Anh** và được hiện thẳng ở khoảng 50 chỗ. Backend có khoảng 50 mã lỗi nghiệp vụ, nên dịch
   theo `code` ở một nơi.
4. **Test tìm phần tử theo chữ tiếng Anh**: hầu hết test frontend và 11 spec Playwright phải sửa cùng.

### Phase B1: Nền

`feat(ui): add Vietnamese labels, errors and dates`

- `src/lib/labels.ts`: nhãn cho trạng thái đơn, hủy/hoàn, tranh chấp, gói hàng, loại hoàn, lý do; mã lạ thì hiện nguyên mã.
- `src/lib/errorText.ts`: `code` sang tiếng Việt. `ApiError.message` trả về bản dịch, giữ câu gốc ở `originalMessage`.
  Không có bản dịch thì hiện câu gốc; các lời gọi `/test-admin` luôn hiện câu gốc để dễ debug.
- `src/lib/format.ts`: hàm ngày giờ dùng chung `vi-VN`, thay các chỗ `toLocaleString('en-GB')` hoặc không có locale.
- `index.html`: `lang="vi"`; kiểm tra font Inter đang tải có bộ ký tự tiếng Việt.
- Sửa quy tắc "All UI text in English" trong `CLAUDE.md` và `README.md`.
- Test: mọi trạng thái trong `lib/types.ts` đều có nhãn; lỗi có mã, mã lạ và lỗi `/test-admin`.

Từ dùng thống nhất:

| Tiếng Anh | Tiếng Việt |
|---|---|
| Cart / Checkout / Order | Giỏ hàng / Thanh toán / Đơn hàng |
| To pay / To ship / In transit | Chờ thanh toán / Chờ giao hàng / Đang giao |
| Delivered / Completed / Cancelled | Đã giao / Hoàn thành / Đã hủy |
| Return and refund / Refund only | Trả hàng và hoàn tiền / Chỉ hoàn tiền |
| Awaiting buyer shipment / Return in transit | Chờ người mua gửi hàng / Đang hoàn về shop (trùng với SmartOmni) |
| Dispute / Arbitration | Khiếu nại / Phân xử |
| Voucher / SKU / Webhook / Token | giữ nguyên |
| Test tools / Test actions | Công cụ test / Thao tác test |

### Phase B2: Trang buyer và đăng nhập

`feat(shop): translate the buyer pages to Vietnamese`

`pages/shop/` (8 file), `components/shop/` (9), `ShopLayout`, `LoginPage`, `ChatThread` và các component chung, cùng test
của chúng. Khoảng 3.500 dòng code cần rà.

### Phase B3: Seller Center

`feat(seller-center): translate Seller Center to Vietnamese`

`pages/seller-center/` (12 file), `components/seller/` (9), `SellerLayout`, `lib/sellerOrders.ts`, nhãn trong `mocks/`, cùng
test. Khoảng 3.800 dòng. Xử lý lý do hủy của seller ở đây (mục 1 phía trên), kèm test body gửi đi vẫn là `Out of stock`.

### Phase B4: Test Console và trang cấp quyền

`feat(console): translate the Test Console and consent page to Vietnamese`

`pages/console/` (19 file), `features/` (7), `components/console/`, `LegacyLayout`, `ConsolePage`, `AuthorizePage`, cùng test.
Khoảng 2.200 dòng. `sellerTestToolsCoverage.test.ts` chỉ kiểm tra lời gọi API nên không bị ảnh hưởng.

### Phase B5: E2E và rà soát

`test(e2e): match the Vietnamese UI`

- Sửa các spec trong `e2e/tests/` dùng chữ trên giao diện.
- Quét chữ tiếng Anh còn sót trong JSX, `aria-label`, `placeholder`, `title`, `toast`.
- Mở từng trang trên trình duyệt ở cỡ desktop và mobile: tràn chữ ở nút, tab, bảng, menu bên.
- Chạy Playwright trên Docker. E2E chỉ dùng lại được từ phase này; trong B2-B4 nó sẽ lỗi vì chữ đã đổi.
- `git diff` của B1-B5 không được có file nào trong `backend/` hay `contracts/`.

---

## Ngoài phạm vi

- **Tự hoàn tiền theo kết quả tranh chấp.** Cần chốt `ARBITRATION_WIN` là buyer hay seller thắng. Hiện tại buyer thắng thì yêu
  cầu vẫn giữ trạng thái cũ, và đơn bị từ chối kiện sẽ được đối soát như không hoàn.
- Timeout cho các bước đang chờ; dịch dữ liệu seed; nút chuyển ngôn ngữ; thay đổi phía SmartOmni.
