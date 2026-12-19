/**
 * Vietnamese labels for the codes the API returns (statuses, reasons, actors). Only the label is translated:
 * requests keep sending the code itself. An unknown code is shown as it is, so it cannot go unnoticed.
 */
const LABELS: Record<string, string> = {
  // order
  UNPAID: 'Chờ thanh toán',
  AWAITING_SHIPMENT: 'Chờ giao hàng',
  AWAITING_COLLECTION: 'Chờ lấy hàng',
  PARTIALLY_SHIPPING: 'Giao một phần',
  IN_TRANSIT: 'Đang giao',
  DELIVERED: 'Đã giao',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
  ON_HOLD: 'Tạm giữ',
  // package
  TO_FULFILL: 'Chờ xử lý',
  PROCESSING: 'Đang xử lý',
  FULFILLING: 'Đang vận chuyển',
  // cancellation
  CANCELLATION_REQUEST_PENDING: 'Chờ duyệt hủy',
  CANCELLATION_REQUEST_SUCCESS: 'Đã duyệt hủy',
  CANCELLATION_REQUEST_CANCELLED: 'Từ chối hủy',
  CANCELLATION_REQUEST_COMPLETE: 'Đã hủy và hoàn tiền',
  // return
  RETURN_OR_REFUND_REQUEST_PENDING: 'Chờ người bán duyệt',
  AWAITING_BUYER_RESPONSE: 'Chờ người mua phản hồi',
  REFUND_OR_RETURN_REQUEST_REJECT: 'Đã từ chối yêu cầu',
  AWAITING_BUYER_SHIP: 'Chờ người mua gửi hàng',
  BUYER_SHIPPED_ITEM: 'Đang hoàn về shop',
  REJECT_RECEIVE_PACKAGE: 'Từ chối nhận hàng hoàn',
  RETURN_OR_REFUND_REQUEST_SUCCESS: 'Đã chấp nhận hoàn tiền',
  RETURN_OR_REFUND_REQUEST_CANCEL: 'Người mua đã rút yêu cầu',
  RETURN_OR_REFUND_REQUEST_COMPLETE: 'Đã hoàn tiền',
  REFUND: 'Chỉ hoàn tiền',
  RETURN_AND_REFUND: 'Trả hàng và hoàn tiền',
  EXCHANGE: 'Đổi hàng',
  REPLACEMENT: 'Gửi hàng thay thế',
  CANCEL: 'Hủy đơn',
  BUYER_CANCEL: 'Người mua hủy',
  // arbitration; which side WIN favours is not documented, so the label does not say
  NO_ARBITRATION: 'Không có khiếu nại',
  IN_ARBITRATION: 'Đang phân xử',
  ARBITRATION_WIN: 'Thắng khiếu nại (WIN)',
  ARBITRATION_LOSS: 'Thua khiếu nại (LOSS)',
  // reasons
  CHANGED_MIND: 'Đổi ý, không muốn mua nữa',
  ORDERED_BY_MISTAKE: 'Đặt nhầm',
  WRONG_ADDRESS: 'Sai địa chỉ',
  DAMAGED_ITEM: 'Hàng bị lỗi hoặc hư hỏng',
  NOT_AS_DESCRIBED: 'Không đúng mô tả',
  WRONG_ITEM: 'Giao sai hàng',
  OTHER: 'Lý do khác',
  ITEM_AS_DESCRIBED: 'Sản phẩm đúng mô tả',
  RETURN_WINDOW_EXPIRED: 'Hết thời hạn đổi trả',
  ITEM_USED_OR_DAMAGED: 'Hàng trả lại đã qua sử dụng hoặc hư hỏng',
  ALREADY_SHIPPED: 'Đơn đã giao cho đơn vị vận chuyển',
  // product, SKU, shop, voucher
  ACTIVATE: 'Đang bán',
  SELLER_DEACTIVATED: 'Ngừng bán',
  DRAFT: 'Bản nháp',
  DELETED: 'Đã xóa',
  NORMAL: 'Bình thường',
  ACTIVE: 'Đang hoạt động',
  NOT_STARTED: 'Chưa bắt đầu',
  ONGOING: 'Đang diễn ra',
  EXPIRED: 'Đã hết hạn',
  DEACTIVATED: 'Đã tắt',
  // actors
  BUYER: 'Người mua',
  SELLER: 'Người bán',
  SYSTEM: 'Hệ thống',
  SHOP: 'Shop',
  CUSTOMER_SERVICE: 'Nhân viên hỗ trợ',
  ROBOT: 'Robot',
  OPERATOR: 'Nhân viên vận hành',
  TEST_CONSOLE: 'Test Console',
};

export const labelOf = (code: string): string => LABELS[code] ?? code;

/** Free-text cancel reasons are stored in English; known ones are shown in Vietnamese, anything else as written. */
const CANCEL_REASON_TEXT: Record<string, string> = {
  'out of stock': 'Hết hàng',
  'buyer asked to cancel': 'Người mua yêu cầu hủy',
  other: 'Lý do khác',
  'changed mind': LABELS.CHANGED_MIND,
  'ordered by mistake': LABELS.ORDERED_BY_MISTAKE,
  'wrong address': LABELS.WRONG_ADDRESS,
};

export const cancelReasonLabel = (reason: string): string => CANCEL_REASON_TEXT[reason.trim().toLowerCase()] ?? labelOf(reason);

/** Carrier events are stored as English sentences. */
const TRACKING_TEXT: Record<string, string> = {
  'Seller has arranged the shipment. Waiting for the carrier to collect the parcel.': 'Người bán đã sắp xếp vận chuyển. Đang chờ đơn vị vận chuyển lấy hàng.',
  'The parcel was collected by the carrier and is in transit.': 'Đơn vị vận chuyển đã lấy hàng, kiện hàng đang trên đường giao.',
  'Your package was delivered!': 'Kiện hàng đã được giao!',
  'The package was cancelled.': 'Kiện hàng đã bị hủy.',
  'The seller updated the tracking information.': 'Người bán đã cập nhật thông tin vận chuyển.',
};
const FAILED_DELIVERY = 'Delivery attempt failed: ';

export const trackingText = (text: string): string =>
  text.startsWith(FAILED_DELIVERY) ? `Giao hàng không thành công: ${text.slice(FAILED_DELIVERY.length)}` : (TRACKING_TEXT[text] ?? text);

/** "10% off (max 30000 VND)" or "20000 VND off", as the API writes a voucher's discount. */
export function discountLabel(text: string): string {
  const amount = (n: string) => `₫${new Intl.NumberFormat('vi-VN').format(Number(n))}`;
  const percent = /^(\d+)% off(?: \(max (\d+) VND\))?$/.exec(text);
  if (percent) return `Giảm ${percent[1]}%${percent[2] ? ` (tối đa ${amount(percent[2])})` : ''}`;
  const off = /^(\d+) VND off$/.exec(text);
  return off ? `Giảm ${amount(off[1])}` : text;
}

/** CHANGED_MIND -> "Changed mind": the text the API stores as a cancel reason. Not for display. */
export const reasonText = (code: string): string => code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ');
