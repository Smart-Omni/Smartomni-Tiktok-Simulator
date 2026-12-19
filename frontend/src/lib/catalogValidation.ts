/** Limits of the /demo catalog request schemas. */
export const MAX_SKUS = 100;
export const MAX_PRICE = 2_000_000_000;
export const MAX_STOCK = 99_999;
export const wholeNumber = (value: string, min: number, max: number) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) >= min && Number(value) <= max;
export const validPrice = (value: string) => wholeNumber(value, 1, MAX_PRICE);
export const validStock = (value: string) => wholeNumber(value, 0, MAX_STOCK);
export const validText = (value: string, max: number) => value.trim().length > 0 && value.trim().length <= max;
export interface VariantDraft { sellerSku: string; name: string; price: string; attributeName: string; stock: Record<string, string> }
export const emptyVariant = (): VariantDraft => ({ sellerSku: '', name: '', price: '', attributeName: '', stock: {} });
export function variantError(v: VariantDraft): string | undefined {
  if (!validText(v.sellerSku, 100)) return 'SKU người bán phải có 1–100 ký tự.';
  if (!validText(v.name, 200)) return 'Tên phân loại phải có 1–200 ký tự.';
  if (v.attributeName && !validText(v.attributeName, 100)) return 'Tên thuộc tính phải có 1–100 ký tự.';
  if (!validPrice(v.price)) return 'Giá phải là số nguyên từ 1 đến 2.000.000.000 VND.';
  if (Object.values(v.stock).some((n) => !validStock(n))) return 'Tồn kho phải là số nguyên từ 0 đến 99.999.';
}
export const variantBody = (v: VariantDraft) => ({ sellerSku: v.sellerSku.trim(), name: v.name.trim(), priceVnd: Number(v.price), ...(v.attributeName.trim() ? { attributeName: v.attributeName.trim() } : {}), ...(Object.keys(v.stock).length ? { stock: Object.fromEntries(Object.entries(v.stock).map(([k, n]) => [k, Number(n)])) } : {}) });
