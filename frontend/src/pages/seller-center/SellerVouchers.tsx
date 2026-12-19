import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Copy, Download, FlaskConical, Pencil, Plus } from 'lucide-react';
import { TestToolbar, TestToolsButton, TestToolsSheet } from '@/components/seller/TestTools';
import { CouponsPanel } from '@/features/coupons.console';
import { LoyaltyVouchersForm } from '@/pages/console/LoyaltyVouchersForm';
import { toast } from 'sonner';
import { Loaded, NativeSelect, SellerCard } from '@/components/seller/SellerUi';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { discountLabel, labelOf } from '@/lib/labels';
import { useAuth } from '@/lib/auth';
import { createCoupon, createCouponBatch, deactivateCouponBatch, getBusinessClock, getCoupons, getCouponBatch, listCouponBatches, patchCoupon } from '@/lib/endpoints';
import { shopPrice } from '@/lib/format';
import type { Coupon, CouponBatchCode, DemoSession } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';
import { cn } from '@/lib/utils';

/** Form rules and request body from the former /seller Coupons tab. */
const DAY_MS = 86_400_000;
const wholeInRange = (v: string, max: number) => /^\d+$/.test(v) && Number.isSafeInteger(Number(v)) && Number(v) >= 1 && Number(v) <= max;
export const emptyVoucher = { title: '', promoCode: '', kind: 'AMOUNT_OFF', value: '', cap: '', minSpend: '', days: '7', limit: '', audience: 'ALL', startAt: '' };
export type VoucherForm = typeof emptyVoucher;

function fieldError(f: Record<string, string>, key: string): string | undefined {
  const value = f[key];
  if (key === 'title') return value.trim().length >= 1 && value.trim().length <= 100 ? undefined : 'Nhập tên từ 1–100 ký tự.';
  if (key === 'promoCode') return value.trim() === '' || /^[A-Za-z0-9]{6,12}$/.test(value.trim()) ? undefined : 'Dùng 6–12 chữ cái hoặc số, hoặc để trống.';
  if (key === 'startAt') return value === '' || Number.isFinite(Date.parse(value)) ? undefined : 'Chọn thời gian bắt đầu hợp lệ.';
  if (['cap', 'minSpend', 'limit'].includes(key) && value === '') return undefined;
  const max = key === 'quantity' ? 500 : key === 'limit' ? 1_000_000 : key === 'days' ? 99_999_999 : key === 'value' && f.kind === 'PERCENT_OFF' ? 100 : 2_000_000_000;
  if (['quantity', 'limit', 'days', 'value', 'cap', 'minSpend'].includes(key)) {
    if (key === 'cap' && f.kind !== 'PERCENT_OFF') return undefined;
    return wholeInRange(value, max) ? undefined : `Nhập số nguyên từ 1 đến ${max.toLocaleString('vi-VN')}.`;
  }
  return undefined;
}
const formValid = (f: Record<string, string>) => Object.keys(f).every((key) => !fieldError(f, key));
function expiresAt(days: string, businessNow: number): string {
  const end = businessNow + Number(days) * DAY_MS;
  if (!Number.isFinite(businessNow) || !Number.isFinite(new Date(end).getTime())) throw new Error('Không tính được hạn dùng từ đồng hồ nghiệp vụ và số ngày hiệu lực.');
  return new Date(end).toISOString();
}
const discountOf = (f: { kind: string; value: string; cap: string }) =>
  f.kind === 'AMOUNT_OFF' ? { type: 'AMOUNT_OFF', amountVnd: Number(f.value) } : { type: 'PERCENT_OFF', percentage: Number(f.value), ...(f.cap ? { maxDiscountVnd: Number(f.cap) } : {}) };

function validityBody(f: { startAt: string; days: string }, businessNow: number) {
  if (!Number.isFinite(businessNow)) throw new Error('Không đọc được đồng hồ nghiệp vụ.');
  const start = f.startAt ? Date.parse(f.startAt) : businessNow;
  if (!Number.isFinite(start)) throw new Error('Chọn thời gian bắt đầu hợp lệ.');
  return { ...(f.startAt ? { startAt: new Date(start).toISOString() } : {}), endAt: expiresAt(f.days, start) };
}

/** An empty code is allowed: the backend then generates a 10-character code. */
export function voucherValid(f: VoucherForm): boolean {
  return formValid(f);
}

export function voucherBody(f: VoucherForm, businessNow: number) {
  return {
    title: f.title.trim(),
    ...(f.promoCode.trim() ? { promoCode: f.promoCode.trim() } : {}),
    discount: discountOf(f),
    ...validityBody(f, businessNow),
    audience: f.audience,
    ...(f.minSpend ? { minSpendVnd: Number(f.minSpend) } : {}),
    ...(f.limit ? { redemptionLimit: Number(f.limit) } : {}),
  };
}

export const MAX_BATCH_QUANTITY = 500;
export const emptyBatch = { title: '', kind: 'PERCENT_OFF', value: '', cap: '', minSpend: '', days: '30', quantity: '10', audience: 'ALL', startAt: '' };
export type BatchForm = typeof emptyBatch;

export function batchValid(f: BatchForm): boolean {
  return formValid(f);
}

/** No promoCode and no redemptionLimit: every code is generated and single-use. */
export function batchBody(f: BatchForm, businessNow: number) {
  return {
    title: f.title.trim(),
    discount: discountOf(f),
    ...validityBody(f, businessNow),
    audience: f.audience,
    quantity: Number(f.quantity),
    ...(f.minSpend ? { minSpendVnd: Number(f.minSpend) } : {}),
  };
}

const csvCell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
export function batchCsv(codes: CouponBatchCode[]): string {
  return ['promo_code,coupon_id,redeemed_count,status', ...codes.map((c) => [c.promoCode, c.id, c.redeemedCount, c.status].map(csvCell).join(','))].join('\n') + '\n';
}

const tone = (s: string) => (s === 'ONGOING' ? 'bg-teal-soft text-teal' : s === 'DEACTIVATED' || s === 'EXPIRED' ? 'bg-buyer-soft text-buyer-ink' : 'bg-[#FFF4E0] text-[#9A5B00]');
const StatusPill = ({ status }: { status: string }) => <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', tone(status))}>{labelOf(status)}</span>;
const day = (iso: string) => new Date(iso).toLocaleDateString('vi-VN');

/** Form dialog shell shared by New voucher and New code batch: submit errors from the API show inside the dialog. */
function FormDialog({ title, description, submit, canSubmit, onClose, onSubmit, children }: { title: string; description: string; submit: string; canSubmit: boolean; onClose: () => void; onSubmit: () => Promise<void>; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="theme-seller font-sans sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!canSubmit || busy) return;
            setBusy(true);
            setError(undefined);
            try {
              await onSubmit();
            } catch (err) {
              setError((err as Error).message);
              setBusy(false);
            }
          }}
        >
          {children}
          {error ? (
            <Alert variant="destructive" className="sm:col-span-2">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit" disabled={!canSubmit || busy}>
              {submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Text inputs and selects bound to one form object. */
function useFormFields<F extends Record<string, string>>(prefix: string, initial: F) {
  const [f, setF] = useState(initial);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const text = (key: keyof F & string, label: string, extra: { placeholder?: string; numeric?: boolean; maxLength?: number; upper?: boolean; hint?: string; type?: 'datetime-local' } = {}) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${prefix}-${key}`}>{label}</Label>
      <Input
        id={`${prefix}-${key}`}
        value={f[key]}
        type={extra.type}
        step={extra.type === 'datetime-local' ? 1 : undefined}
        placeholder={extra.placeholder}
        maxLength={extra.maxLength}
        inputMode={extra.numeric ? 'numeric' : undefined}
        onBlur={() => setTouched((previous) => ({ ...previous, [key]: true }))}
        aria-invalid={touched[key] && !!fieldError(f, key)}
        aria-describedby={touched[key] && fieldError(f, key) ? `${prefix}-${key}-error` : undefined}
        onChange={(e) => setF({ ...f, [key]: extra.upper ? e.target.value.toUpperCase() : e.target.value })}
      />
      {touched[key] && fieldError(f, key) ? <span id={`${prefix}-${key}-error`} className="text-xs text-destructive" role="alert">{fieldError(f, key)}</span> : null}
      {extra.hint ? <span className="text-xs text-muted-foreground">{extra.hint}</span> : null}
    </div>
  );
  const select = (key: keyof F & string, label: string, options: [string, string][]) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${prefix}-${key}`}>{label}</Label>
      <NativeSelect id={`${prefix}-${key}`} className="h-9" value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
  return { f, text, select };
}

const KIND_OPTIONS: [string, string][] = [
  ['AMOUNT_OFF', 'Giảm số tiền (VND)'],
  ['PERCENT_OFF', 'Giảm phần trăm'],
];
const AUDIENCE_OPTIONS: [string, string][] = [
  ['ALL', 'Tất cả người mua'],
  ['NEW', 'Chỉ người mua mới'],
];

function NewVoucherDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (f: VoucherForm) => Promise<void> }) {
  const { f, text, select } = useFormFields('voucher', emptyVoucher);
  return (
    <FormDialog title="Voucher mới" description="Không thể đổi mã và mức giảm sau khi tạo. Số ngày hiệu lực tính từ thời gian bắt đầu." submit="Tạo voucher" canSubmit={voucherValid(f)} onClose={onClose} onSubmit={() => onCreate(f)}>
      {text('title', 'Tên', { maxLength: 100 })}
      {text('promoCode', 'Mã', { placeholder: '6-12 chữ cái/số', maxLength: 12, upper: true, hint: 'Để trống để tự tạo mã 10 ký tự' })}
      {select('kind', 'Loại giảm giá', KIND_OPTIONS)}
      {text('value', f.kind === 'AMOUNT_OFF' ? 'Giảm số tiền (VND)' : 'Phần trăm giảm (1-100)', { numeric: true })}
      {f.kind === 'PERCENT_OFF' ? text('cap', 'Giảm tối đa VND (không bắt buộc)', { numeric: true }) : null}
      {text('minSpend', 'Đơn tối thiểu VND (không bắt buộc)', { numeric: true })}
      {text('startAt', 'Bắt đầu lúc (không bắt buộc)', { type: 'datetime-local', hint: 'Giờ địa phương. Để trống để bắt đầu từ giờ nghiệp vụ hiện tại. Số ngày hiệu lực tính từ thời gian bắt đầu.' })}
      {text('days', 'Số ngày hiệu lực', { numeric: true })}
      {text('limit', 'Giới hạn lượt dùng (không bắt buộc)', { numeric: true })}
      {select('audience', 'Đối tượng', AUDIENCE_OPTIONS)}
    </FormDialog>
  );
}

function NewBatchDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (f: BatchForm) => Promise<void> }) {
  const { f, text, select } = useFormFields('batch', emptyBatch);
  return (
    <FormDialog
      title="Lô mã mới"
      description="Mỗi mã dùng được một lần. Mã không công khai: người mua phải tự nhập. Số ngày hiệu lực tính từ thời gian bắt đầu."
      submit="Tạo lô mã"
      canSubmit={batchValid(f)}
      onClose={onClose}
      onSubmit={() => onCreate(f)}
    >
      {text('title', 'Tên', { placeholder: 'Loyalty Diamond 30%', maxLength: 100 })}
      {text('quantity', `Số lượng (1-${MAX_BATCH_QUANTITY})`, { numeric: true })}
      {select('kind', 'Loại giảm giá', KIND_OPTIONS)}
      {text('value', f.kind === 'AMOUNT_OFF' ? 'Giảm số tiền (VND)' : 'Phần trăm giảm (1-100)', { numeric: true })}
      {f.kind === 'PERCENT_OFF' ? text('cap', 'Giảm tối đa VND (không bắt buộc)', { numeric: true }) : null}
      {text('minSpend', 'Đơn tối thiểu VND (không bắt buộc)', { numeric: true })}
      {text('startAt', 'Bắt đầu lúc (không bắt buộc)', { type: 'datetime-local', hint: 'Giờ địa phương. Để trống để bắt đầu từ giờ nghiệp vụ hiện tại.' })}
      {text('days', 'Hiệu lực (ngày)', { numeric: true })}
      {select('audience', 'Đối tượng', AUDIENCE_OPTIONS)}
    </FormDialog>
  );
}

const localDateTime = (iso: string) => {
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) ? new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 19) : '';
};
export interface VoucherEdit { title: string; startAt: string; endAt: string; limit: string; minSpend: string }
export function voucherEditError(f: VoucherEdit, redeemed: number): string | undefined {
  if (!f.title.trim() || f.title.trim().length > 100) return 'Tên phải có 1–100 ký tự.';
  const start = Date.parse(f.startAt), end = Date.parse(f.endAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 'Thời gian kết thúc phải sau thời gian bắt đầu.';
  if (f.limit !== '' && (!wholeInRange(f.limit, 1_000_000) || Number(f.limit) < redeemed)) return `Giới hạn lượt dùng phải từ ${Math.max(1, redeemed)} đến 1.000.000.`;
  if (f.minSpend !== '' && !wholeInRange(f.minSpend, 2_000_000_000)) return 'Đơn tối thiểu phải từ 1–2.000.000.000 VND, hoặc để trống.';
}
export const voucherEditBody = (f: VoucherEdit) => ({ title: f.title.trim(), startAt: new Date(f.startAt).toISOString(), endAt: new Date(f.endAt).toISOString(), redemptionLimit: f.limit === '' ? null : Number(f.limit), minSpendVnd: f.minSpend === '' ? null : Number(f.minSpend) });

function EditVoucherDialog({ coupon, onClose, onSave }: { coupon: Coupon; onClose: () => void; onSave: (body: ReturnType<typeof voucherEditBody>) => Promise<void> }) {
  const [f, setF] = useState<VoucherEdit>({ title: coupon.title, startAt: localDateTime(coupon.startAt), endAt: localDateTime(coupon.endAt), limit: coupon.redemptionLimit == null ? '' : String(coupon.redemptionLimit), minSpend: coupon.minSpendVnd == null ? '' : String(coupon.minSpendVnd) });
  const error = voucherEditError(f, coupon.redeemedCount);
  return <FormDialog title="Sửa voucher" description={coupon.promoCode ?? coupon.id} submit="Lưu voucher" canSubmit={!error} onClose={onClose} onSubmit={() => onSave({ ...voucherEditBody(f), startAt: f.startAt === localDateTime(coupon.startAt) ? coupon.startAt : new Date(f.startAt).toISOString(), endAt: f.endAt === localDateTime(coupon.endAt) ? coupon.endAt : new Date(f.endAt).toISOString() })}>
    {([['title', 'Tên', 'text'], ['startAt', 'Bắt đầu lúc', 'datetime-local'], ['endAt', 'Kết thúc lúc', 'datetime-local'], ['limit', 'Giới hạn lượt dùng (không bắt buộc)', 'text'], ['minSpend', 'Đơn tối thiểu VND (không bắt buộc)', 'text']] as const).map(([key, label, type]) => <label key={key} className="flex flex-col gap-2 text-xs"><span>{label}</span><Input aria-label={label} type={type} step={type === 'datetime-local' ? 1 : undefined} maxLength={key === 'title' ? 100 : undefined} inputMode={key === 'limit' || key === 'minSpend' ? 'numeric' : undefined} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} /></label>)}
    {error && <p role="alert" className="text-xs text-destructive sm:col-span-2">{error}</p>}
  </FormDialog>;
}

function CodesDialog({ seller, batchId, onClose }: { seller: DemoSession; batchId: string; onClose: () => void }) {
  const detail = useAsync(() => getCouponBatch(seller, batchId), [seller.sessionToken, seller.shopId, batchId]);
  const [deactivating, setDeactivating] = useState<CouponBatchCode>();
  const [usage, setUsage] = useState(false);
  const copyAll = async (codes: CouponBatchCode[]) => {
    try {
      await navigator.clipboard.writeText(codes.map((c) => c.promoCode).join('\n'));
      toast.success(`Đã sao chép ${codes.length} mã`);
    } catch {
      toast.error('Không sao chép được vào clipboard');
    }
  };
  const download = (title: string, codes: CouponBatchCode[]) => {
    const url = URL.createObjectURL(new Blob([batchCsv(codes)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'codes'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="theme-seller font-sans sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Mã{detail.data ? ` của ${detail.data.batch.title}` : ''}</DialogTitle>
          <DialogDescription>Mỗi mã dùng được một lần. Mã không công khai: người mua phải tự nhập.</DialogDescription>
        </DialogHeader>
        <Loaded result={detail} what="mã">
          {(d) => (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  {d.batch.redeemed} / {d.batch.quantity} đã dùng
                </span>
                <Button size="sm" variant="outline" className="ml-auto" onClick={() => copyAll(d.codes)}>
                  <Copy /> Sao chép tất cả
                </Button>
                <Button size="sm" variant="outline" onClick={() => download(d.batch.title, d.codes)}>
                  <Download /> Tải CSV
                </Button>
                <Button size="sm" variant="outline" className="seller-test-button" onClick={() => setUsage(true)}>
                  <FlaskConical /> Xem lượt dùng
                </Button>
              </div>
              <div className="max-h-96 overflow-y-auto rounded-lg ring-1 ring-line-soft">
                <Table aria-label="Mã">
                  <TableHeader>
                    <TableRow className="bg-surface-2 hover:bg-surface-2">
                      <TableHead className="pl-4">Mã</TableHead>
                      <TableHead>Đã dùng</TableHead>
                      <TableHead>Trạng thái</TableHead>
                      <TableHead className="text-right">Thao tác</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.codes.map((c) => (
                      <TableRow key={c.id} aria-label={`Mã ${c.promoCode}`}>
                        <TableCell className="pl-4 font-mono font-semibold">{c.promoCode}</TableCell>
                        <TableCell>{c.redeemedCount}</TableCell>
                        <TableCell>
                          <StatusPill status={c.status} />
                        </TableCell>
                        <TableCell className="text-right"><Button variant="outline" size="sm" disabled={c.status === 'DEACTIVATED'} aria-label={`Tắt ${c.promoCode}`} onClick={() => setDeactivating(c)}>Tắt</Button></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </Loaded>
        {usage && <TestToolsSheet open title="Lượt dùng mã" description="Đơn hàng đã dùng từng mã trong lô này." tabs={[{ label: 'Lượt dùng mã', scope: 'shop', render: () => <CouponsPanel shopId={seller.shopId} initialBatchId={batchId} /> }]} onOpenChange={(o) => !o && setUsage(false)} />}
        {deactivating && <FormDialog title="Tắt mã?" description={`Không thể bật lại ${deactivating.promoCode} sau khi tắt.`} submit="Tắt mã" canSubmit onClose={() => setDeactivating(undefined)} onSubmit={async () => { await patchCoupon(seller, deactivating.id, { deactivated: true }); setDeactivating(undefined); detail.reload(); toast.success('Đã tắt mã'); }}><span className="text-xs text-muted-foreground sm:col-span-2">Các mã khác trong lô vẫn dùng được.</span></FormDialog>}
      </DialogContent>
    </Dialog>
  );
}

function SingleVouchers({ seller, tabs }: { seller: DemoSession; tabs: ReactNode }) {
  const list = useAsync(() => getCoupons(seller), [seller.sessionToken, seller.shopId], 10000);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<Coupon>();

  const toggle = async (id: string, deactivated: boolean) => {
    setBusy(id);
    try {
      await patchCoupon(seller, id, { deactivated });
      toast.success(deactivated ? 'Đã tắt voucher' : 'Đã bật lại voucher');
      list.reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <SellerCard className="seller-voucher-panel">
      <div className="seller-voucher-toolbar">
        {tabs}
        <Button onClick={() => setCreating(true)}>
          <Plus /> Voucher mới
        </Button>
      </div>
        <Loaded result={list} what="voucher">
          {(d) =>
            d.items.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">Chưa có voucher.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="bg-surface-2 hover:bg-surface-2">
                    <TableHead className="pl-4">Mã</TableHead>
                    <TableHead>Tên</TableHead>
                    <TableHead>Mức giảm</TableHead>
                    <TableHead>Đơn tối thiểu</TableHead>
                    <TableHead>Đã dùng</TableHead>
                    <TableHead>Trạng thái</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.items.map((c) => (
                    <TableRow key={c.id} aria-label={`Voucher ${c.promoCode ?? c.id}`}>
                      <TableCell className="pl-4 font-mono font-semibold">{c.promoCode ?? '—'}</TableCell>
                      <TableCell>
                        {c.title}
                        {c.audience === 'NEW' ? <span className="ml-2 rounded-full bg-surface px-2 py-0.5 text-xs">Người mua mới</span> : null}
                      </TableCell>
                      <TableCell>{discountLabel(c.discountText)}</TableCell>
                      <TableCell>{c.minSpendVnd != null ? shopPrice(c.minSpendVnd) : '—'}</TableCell>
                      <TableCell>
                        {c.redeemedCount}
                        {c.redemptionLimit != null ? ` / ${c.redemptionLimit}` : ''}
                      </TableCell>
                      <TableCell>
                        <StatusPill status={c.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost" onClick={() => setEditing(c)}><Pencil size={13} />Sửa</Button>
                        <Button size="sm" variant="outline" disabled={busy === c.id} onClick={() => toggle(c.id, c.status !== 'DEACTIVATED')}>
                          {c.status === 'DEACTIVATED' ? 'Bật lại' : 'Tắt'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          }
        </Loaded>
      </SellerCard>
      {editing && <EditVoucherDialog coupon={editing} onClose={() => setEditing(undefined)} onSave={async (body) => { await patchCoupon(seller, editing.id, body); toast.success('Đã lưu voucher'); setEditing(undefined); list.reload(); }} />}

      {creating ? (
        <NewVoucherDialog
          onClose={() => setCreating(false)}
          onCreate={async (f) => {
            const clock = await getBusinessClock();
            await createCoupon(seller, voucherBody(f, Date.parse(clock.now)));
            toast.success('Đã tạo voucher');
            setCreating(false);
            list.reload();
          }}
        />
      ) : null}
    </>
  );
}

function CodeBatches({ seller, tabs }: { seller: DemoSession; tabs: ReactNode }) {
  const list = useAsync(() => listCouponBatches(seller), [seller.sessionToken, seller.shopId], 10000);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const deactivate = async (batchId: string) => {
    setBusy(batchId);
    try {
      await deactivateCouponBatch(seller, batchId);
      toast.success('Đã tắt lô mã');
      list.reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <SellerCard className="seller-voucher-panel">
      <div className="seller-voucher-toolbar">
        {tabs}
        <Button onClick={() => setCreating(true)}>
          <Plus /> Lô mã mới
        </Button>
      </div>
        <Loaded result={list} what="lô mã">
          {(d) =>
            d.items.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">Chưa có lô mã.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="bg-surface-2 hover:bg-surface-2">
                    <TableHead className="pl-4">Tên</TableHead>
                    <TableHead>Mức giảm</TableHead>
                    <TableHead>Trạng thái</TableHead>
                    <TableHead>Đã dùng</TableHead>
                    <TableHead>Hiệu lực từ</TableHead>
                    <TableHead>Hiệu lực đến</TableHead>
                    <TableHead>Tạo mới</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.items.map((b) => (
                    <TableRow key={b.id} aria-label={`Lô ${b.title}`}>
                      <TableCell className="pl-4 font-semibold">{b.title}</TableCell>
                      <TableCell>{discountLabel(b.discountText)}</TableCell>
                      <TableCell>
                        <StatusPill status={b.status} />
                      </TableCell>
                      <TableCell>
                        {b.redeemed} / {b.quantity}
                      </TableCell>
                      <TableCell>{day(b.startAt)}</TableCell>
                      <TableCell>{day(b.endAt)}</TableCell>
                      <TableCell>{day(b.createdAt)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button size="sm" variant="outline" onClick={() => setViewing(b.id)}>
                          Xem mã
                        </Button>
                        <Button size="sm" variant="outline" className="ml-2" disabled={busy === b.id || b.status === 'DEACTIVATED'} onClick={() => deactivate(b.id)}>
                          Tắt
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          }
        </Loaded>
      </SellerCard>

      {creating ? (
        <NewBatchDialog
          onClose={() => setCreating(false)}
          onCreate={async (f) => {
            const clock = await getBusinessClock();
            const created = await createCouponBatch(seller, batchBody(f, Date.parse(clock.now)));
            toast.success(`Đã tạo ${created.codes.length} mã`);
            setCreating(false);
            setViewing(created.batch.id);
            list.reload();
          }}
        />
      ) : null}
      {viewing ? (
        <CodesDialog
          seller={seller}
          batchId={viewing}
          onClose={() => {
            setViewing(null);
            list.reload();
          }}
        />
      ) : null}
    </>
  );
}

/** TEST: loyalty tier batches from /test-admin, with the result message. */
function LoyaltyBatchesPanel({ shopId }: { shopId: string }) {
  const [msg, setMsg] = useState('');
  const [round, setRound] = useState(0);
  return <div>
    {msg ? <div className="state state-empty" role="status">{msg}</div> : null}
    <LoyaltyVouchersForm key={round} shopId={shopId} onCreated={(m) => { setMsg(m); setRound((r) => r + 1); }} onClose={() => setRound((r) => r + 1)} />
  </div>;
}

function Vouchers({ seller }: { seller: DemoSession }) {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'batches' ? 'batches' : 'vouchers';
  const [round, setRound] = useState(0);
  const tabs = (
      <Tabs value={tab} onValueChange={(v) => setParams(v === 'batches' ? { tab: 'batches' } : {}, { replace: true })}>
        <TabsList variant="line" className="h-11 justify-start gap-2">
          <TabsTrigger value="vouchers">Voucher</TabsTrigger>
          <TabsTrigger value="batches">Lô mã</TabsTrigger>
        </TabsList>
      </Tabs>
  );
  return <div className="seller-vouchers-page">
    <TestToolbar>
      <TestToolsButton
        title="Công cụ test voucher"
        description="Tạo mỗi hạng loyalty một lô mã dùng một lần, và xem đơn hàng nào đã dùng từng mã."
        onClose={() => setRound((r) => r + 1)}
        tabs={[
          { label: 'Lô loyalty', scope: 'shop', render: () => <LoyaltyBatchesPanel shopId={seller.shopId} /> },
          { label: 'Lượt dùng mã', scope: 'shop', render: () => <CouponsPanel shopId={seller.shopId} /> },
        ]}
      />
    </TestToolbar>
    {tab === 'batches' ? <CodeBatches key={round} seller={seller} tabs={tabs} /> : <SingleVouchers key={round} seller={seller} tabs={tabs} />}
  </div>;
}

export function SellerVouchers() {
  const { seller } = useAuth();
  // the route is guarded by RequireRole SELLER
  return seller ? <Vouchers key={`${seller.sessionToken}:${seller.shopId}`} seller={seller} /> : null;
}
