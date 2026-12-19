import { useId, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowUpDown, Check, ChevronDown, ChevronLeft, ChevronRight, History, ImageIcon, Package, Pencil, Plus, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Loaded, NativeSelect, SellerCard } from '@/components/seller/SellerUi';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { labelOf } from '@/lib/labels';
import { useAuth } from '@/lib/auth';
import { addSku, deleteProduct, getCatalog, getInventoryHistory, patchProduct, patchSku } from '@/lib/endpoints';
import { shopPrice } from '@/lib/format';
import type { Catalog, CatalogProduct, CatalogSku, DemoSession } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';
import { cn } from '@/lib/utils';
import { emptyVariant, MAX_SKUS, validPrice, validStock, variantBody, variantError } from '@/lib/catalogValidation';
import { VariantExtras } from '@/components/seller/VariantExtras';
import { EditSkuDialog } from '@/components/seller/EditSkuDialog';
import { TestToolbar, TestToolsButton } from '@/components/seller/TestTools';
import { MediaPanel } from '@/pages/console/MediaPanel';
import { BulkProductsForm } from '@/pages/console/ShopsPanel';

/** Rules from the former /seller catalog (SellerCatalog). */
const STATUSES = ['DRAFT', 'ACTIVATE', 'SELLER_DEACTIVATED'];
export const isWholeVnd = validPrice;
const LOW_STOCK = 5;
export const isLowStock = (p: CatalogProduct) => p.skus.some((s) => s.status === 'NORMAL' && s.totalStock <= LOW_STOCK);

type Run = (fn: () => Promise<unknown>, done: string) => Promise<boolean>;

const statusTone = (s: string) => (s === 'ACTIVATE' ? 'bg-teal-soft text-teal' : s === 'DELETED' ? 'bg-buyer-soft text-buyer-ink' : 'bg-[#FFF4E0] text-[#9A5B00]');
const productStatus = (status: string) => ({ ACTIVATE: 'Đang bán', SELLER_DEACTIVATED: 'Ngừng bán', DRAFT: 'Bản nháp', DELETED: 'Đã xóa' })[status] ?? labelOf(status);

function SkuRow({ sku, warehouses, disabled, onPatch }: { sku: CatalogSku; warehouses: Catalog['warehouses']; disabled: boolean; onPatch: (body: Record<string, unknown>, done: string) => Promise<boolean> }) {
  const [price, setPrice] = useState(String(sku.priceVnd));
  const [stock, setStock] = useState<Record<string, string>>(Object.fromEntries(sku.stock.map((s) => [s.warehouseId, String(s.quantity)])));
  const priceValid = isWholeVnd(price);
  const stockValid = Object.values(stock).every(validStock);
  const [editing, setEditing] = useState(false);
  const normal = sku.status === 'NORMAL';
  return (
    <TableRow aria-label={`SKU ${sku.sellerSku}`} className="seller-sku-row">
      <TableCell className="py-3">
        <div className="flex flex-col">
          <span className="font-medium">{sku.sellerSku}</span>
          <span className="font-mono text-xs text-muted-foreground">{sku.externalId}</span>
          <Button variant="ghost" size="sm" className="w-fit" disabled={disabled} onClick={() => setEditing(true)}><Pencil size={12} />Sửa SKU</Button>
          {editing && <EditSkuDialog sku={sku} onClose={() => setEditing(false)} onSave={(body) => onPatch(body, 'SKU updated')} />}
        </div>
      </TableCell>
      <TableCell className="py-3">
        {sku.name}
        {normal ? null : <span className="ml-2 rounded-full bg-surface px-2 py-0.5 text-xs font-semibold text-muted-foreground">{labelOf(sku.status)}</span>}
      </TableCell>
      <TableCell className="py-3">
        <div className="seller-sku-price">
          <span>₫</span>
          <Input aria-label={`Giá của ${sku.sellerSku}`} inputMode="numeric" value={price} disabled={disabled} onChange={(e) => setPrice(e.target.value)} className="h-8 w-28" />
          <Button size="icon" variant="ghost" aria-label="Đặt" title="Lưu giá" disabled={disabled || !priceValid || Number(price) === sku.priceVnd} onClick={() => onPatch({ priceVnd: Number(price) }, 'Đã cập nhật giá')}>
            <Check size={14} />
          </Button>
        </div>
        {!priceValid && <span className="text-xs text-destructive">Giá: 1–2.000.000.000 VND.</span>}
      </TableCell>
      <TableCell className="py-3">
        <div className="seller-sku-stock">
          {warehouses.map((w) => (
            <label key={w.externalId} className="flex flex-col gap-0.5 text-[11px] text-muted-foreground">
              {w.name}
              <Input
                aria-label={`Tồn kho của ${sku.sellerSku} tại ${w.name}`}
                inputMode="numeric"
                value={stock[w.externalId] ?? '0'}
                disabled={disabled}
                onChange={(e) => setStock({ ...stock, [w.externalId]: e.target.value })}
                className="h-8 w-16"
              />
            </label>
          ))}
          <Button
            size="icon"
            variant="outline"
            aria-label="Đặt"
            title="Lưu tồn kho"
            disabled={disabled || !stockValid}
            onClick={() => onPatch({ stock: Object.fromEntries(Object.entries(stock).map(([k, v]) => [k, Number(v)])) }, 'Đã cập nhật tồn kho')}
          >
            <Check size={14} />
          </Button>
        </div>
        {!stockValid && <span className="text-xs text-destructive">Tồn kho: 0–99.999 mỗi kho.</span>}
      </TableCell>
      <TableCell className="py-3 text-right">
        <Button size="sm" variant="outline" className={cn('seller-sku-toggle', normal && 'is-active')} disabled={disabled} onClick={() => onPatch({ status: normal ? 'DEACTIVATED' : 'NORMAL' }, normal ? 'Đã ngừng bán phân loại' : 'Đã bật bán phân loại')}>
          {normal ? 'Tắt' : 'Bật'}
        </Button>
      </TableCell>
    </TableRow>
  );
}

function ProductCard({ seller, product: p, warehouses, run }: { seller: DemoSession; product: CatalogProduct; warehouses: Catalog['warehouses']; run: Run }) {
  const deleted = p.status === 'DELETED';
  const known = STATUSES.includes(p.status);
  const [title, setTitle] = useState(p.title);
  const [variant, setVariant] = useState(emptyVariant);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const prices = p.skus.map((s) => s.priceVnd);
  const minPrice = prices.length ? Math.min(...prices) : null;
  const maxPrice = prices.length ? Math.max(...prices) : null;

  const addVariant = async (e: FormEvent) => {
    e.preventDefault();
    if (variantError(variant) || p.skus.length >= MAX_SKUS) return;
    if (await run(() => addSku(seller, p.id, variantBody(variant)), 'Đã thêm phân loại')) {
      setVariant(emptyVariant());
    }
  };

  return (
    <SellerCard label={`Sản phẩm ${p.externalId}`} className={cn('seller-product-card', expanded && 'is-expanded')}>
      <div className="seller-product-summary">
        <div className="seller-product-info">
        {p.images?.[0] ? (
          <img src={p.images[0].url} alt={`Ảnh chính của ${p.title}`} className="size-12 rounded-md object-cover ring-1 ring-line-soft" />
        ) : (
          <div aria-label="Không có ảnh" className="flex size-12 items-center justify-center rounded-md bg-surface text-muted-foreground">
            <ImageIcon className="size-5" />
          </div>
        )}
        <div className="seller-product-identity">
          <h2 className="text-base font-bold">{p.title}</h2>
          {p.categoryPath?.length ? <span title={p.categoryPath.map((c) => c.name).join(' / ')}>{p.categoryPath.at(-1)?.name}</span> : null}
          <span className="font-mono text-xs text-muted-foreground">#{p.externalId}</span>
        </div>
        </div>
        <div className="seller-product-numbers">
          <strong>{minPrice === null ? 'Không có phân loại' : minPrice === maxPrice ? shopPrice(minPrice) : `${shopPrice(minPrice)} – ${shopPrice(maxPrice!)}`}</strong>
          <span>{p.skus.length} phân loại</span>
        </div>
        <div className="seller-product-stock"><strong>{p.skus.reduce((sum, s) => sum + s.totalStock, 0).toLocaleString('vi-VN')}</strong><span className={cn(isLowStock(p) && 'is-low')}>{isLowStock(p) ? 'Sắp hết hàng' : 'Sản phẩm còn lại'}</span></div>
        <div><span className={cn('seller-product-status', statusTone(p.status))}><i />{productStatus(p.status)}</span>{p.isNotForSale && <span className="mt-1 block text-xs text-muted-foreground">Không bán</span>}</div>
        <Button variant="outline" size="sm" aria-expanded={expanded} aria-controls={detailsId} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Thu gọn' : 'Quản lý'} <ChevronDown className={cn('size-3.5 transition-transform', expanded && 'rotate-180')} />
        </Button>
      </div>
      <div id={detailsId} hidden={!expanded} className="seller-product-editor">
      {!deleted ? (
        <div className="seller-product-settings">
          <label className="seller-product-title-field"><span>Tên</span><div>
          <Input aria-label={`Tên của ${p.externalId}`} maxLength={500} value={title} onChange={(e) => setTitle(e.target.value)} className="h-8 w-64" />
          <Button size="sm" variant="outline" disabled={!title.trim() || title.trim().length > 500 || title === p.title} onClick={() => run(() => patchProduct(seller, p.id, { title: title.trim() }), 'Đã đổi tên sản phẩm')}>
            Đổi tên
          </Button>
          </div></label>
          <label className="seller-product-status-field"><span>Trạng thái</span>
          <NativeSelect aria-label={`Trạng thái của ${p.externalId}`} value={known ? p.status : ''} onChange={(e) => run(() => patchProduct(seller, p.id, { status: e.target.value }), 'Đã cập nhật trạng thái')}>
            {known ? null : <option value="">{labelOf(p.status)}</option>}
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {productStatus(s)}
              </option>
            ))}
          </NativeSelect>
          </label>
          <div className="seller-product-settings-actions"><Button asChild size="sm" variant="outline">
            <Link to={`/seller-center/products/${encodeURIComponent(p.id)}/edit`}>
              <Pencil /> Sửa chi tiết
            </Link>
          </Button>
          <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={14} /> Xóa
          </Button>
          </div>
        </div>
      ) : null}
      <div className="seller-product-editor-heading"><Package size={15} /><strong>Phân loại & tồn kho</strong><span className="seller-sku-count">{p.skus.length}</span></div>
      <div className="seller-sku-table">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>SKU người bán</TableHead>
              <TableHead>Phân loại</TableHead>
              <TableHead>Giá</TableHead>
              <TableHead>Tồn kho theo kho</TableHead>
              <TableHead className="text-right">Tình trạng</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {p.skus.map((s) => (
              // re-key on the stored values so the inputs reset after a save, as in SellerCatalog
              <SkuRow key={`${s.id}:${s.priceVnd}:${s.totalStock}`} sku={s} warehouses={warehouses} disabled={deleted} onPatch={(body, done) => run(() => patchSku(seller, s.id, body), done)} />
            ))}
          </TableBody>
        </Table>
      </div>
      {!deleted ? (
        <form onSubmit={addVariant} className="seller-add-variant" aria-label={`Thêm phân loại cho ${p.externalId}`}>
          <label><span>SKU người bán</span>
          <Input aria-label="SKU người bán mới" placeholder="SKU người bán" required maxLength={100} value={variant.sellerSku} onChange={(e) => setVariant({ ...variant, sellerSku: e.target.value })} className="h-8 w-36" />
          </label><label><span>Phân loại</span>
          <Input aria-label="Tên phân loại mới" placeholder="Phân loại" required maxLength={200} value={variant.name} onChange={(e) => setVariant({ ...variant, name: e.target.value })} className="h-8 w-36" />
          </label><label><span>Giá (VND)</span>
          <Input aria-label="Giá phân loại mới" placeholder="Giá VND" inputMode="numeric" required value={variant.price} onChange={(e) => setVariant({ ...variant, price: e.target.value })} className="h-8 w-32" />
          </label><Button type="submit" size="sm" disabled={!!variantError(variant) || p.skus.length >= MAX_SKUS}>
            <Plus /> Thêm phân loại
          </Button>
          <VariantExtras value={variant} onChange={setVariant} warehouses={warehouses} label={`cho ${p.externalId}`} />
          {p.skus.length >= MAX_SKUS ? <span className="text-xs text-muted-foreground">Đã đạt tối đa 100 phân loại.</span> : variant.price && variantError(variant) ? <span className="text-xs text-destructive">{variantError(variant)}</span> : null}
        </form>
      ) : null}
      </div>
      {confirmDelete ? (
        <Dialog open onOpenChange={(o) => !o && setConfirmDelete(false)}>
          <DialogContent className="theme-seller font-sans sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Xóa sản phẩm?</DialogTitle>
              <DialogDescription>“{p.title}” sẽ bị gỡ khỏi gian hàng. Không thể hoàn tác.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirmDelete(false)}>
                Giữ sản phẩm
              </Button>
              <Button
                variant="destructive"
                onClick={async () => {
                  setConfirmDelete(false);
                  await run(() => deleteProduct(seller, p.id), 'Đã xóa sản phẩm');
                }}
              >
                Xóa sản phẩm
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </SellerCard>
  );
}

const PRODUCTS_PER_PAGE = 10;

function ProductList({ seller, catalog, lowOnly, run, onHistory }: { seller: DemoSession; catalog: Catalog; lowOnly: boolean; run: Run; onHistory: () => void }) {
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('ALL');
  const [sort, setSort] = useState('default');
  const source = lowOnly ? catalog.items.filter(isLowStock) : catalog.items;
  const term = query.trim().toLocaleLowerCase();
  const items = source.filter((p) => (status === 'ALL' || p.status === status) && (!term || [p.title, p.externalId, ...p.skus.map((s) => s.sellerSku)].some((v) => v.toLocaleLowerCase().includes(term))));
  if (sort === 'name') items.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === 'stock') items.sort((a, b) => a.skus.reduce((sum, s) => sum + s.totalStock, 0) - b.skus.reduce((sum, s) => sum + s.totalStock, 0));
  const pages = Math.max(1, Math.ceil(items.length / PRODUCTS_PER_PAGE));
  const currentPage = Math.min(page, pages);
  const offset = (currentPage - 1) * PRODUCTS_PER_PAGE;
  return (
    <div className="seller-catalog">
      <div className="seller-catalog-statuses" aria-label="Lọc trạng thái sản phẩm">
        {[{ value: 'ALL', label: 'Tất cả' }, ...STATUSES.map((value) => ({ value, label: productStatus(value) })), { value: 'DELETED', label: 'Đã xóa' }].map((option) => <button key={option.value} type="button" aria-pressed={status === option.value} onClick={() => { setStatus(option.value); setPage(1); }}>
          {option.label}<span>{source.filter((p) => option.value === 'ALL' || p.status === option.value).length}</span>
        </button>)}
      </div>
      <div className="seller-catalog-toolbar">
        <label className="seller-catalog-search"><Search size={16} /><Input aria-label="Tìm sản phẩm" placeholder="Tìm theo tên, mã sản phẩm hoặc SKU…" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />{query && <button type="button" aria-label="Xóa tìm kiếm sản phẩm" onClick={() => { setQuery(''); setPage(1); }}><X size={14} /></button>}</label>
        <label className="seller-catalog-sort"><ArrowUpDown size={14} /><NativeSelect aria-label="Sắp xếp sản phẩm" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}><option value="default">Thứ tự mặc định</option><option value="name">Tên: A đến Z</option><option value="stock">Tồn kho: thấp đến cao</option></NativeSelect></label>
        <div className="seller-catalog-actions"><Button variant="outline" size="icon" className="seller-catalog-history" aria-label="Lịch sử tồn kho" title="Lịch sử tồn kho" onClick={onHistory}><History size={14} /></Button><Button asChild><Link to="/seller-center/products/new"><Plus size={14} /> Thêm sản phẩm</Link></Button></div>
      </div>
      <div className="seller-catalog-columns" aria-hidden="true"><span>Thông tin sản phẩm</span><span>Giá / Phân loại</span><span>Tồn kho</span><span>Trạng thái</span><span>Thao tác</span></div>
      <div className="seller-product-list">
        {items.slice(offset, offset + PRODUCTS_PER_PAGE).map((p) => <ProductCard key={`${p.id}:${p.title}`} seller={seller} product={p} warehouses={catalog.warehouses} run={run} />)}
        {!items.length && <div className="seller-catalog-empty"><Package size={30} /><h2>{query || status !== 'ALL' ? 'Không có sản phẩm phù hợp' : 'Không có sản phẩm để hiển thị'}</h2>{(query || status !== 'ALL') && <Button variant="outline" onClick={() => { setQuery(''); setStatus('ALL'); setPage(1); }}>Xóa bộ lọc</Button>}</div>}
      </div>
      <nav aria-label="Phân trang sản phẩm" className="seller-product-pagination">
        <span>Hiển thị {items.length ? offset + 1 : 0}–{Math.min(offset + PRODUCTS_PER_PAGE, items.length)} trong {items.length} sản phẩm</span>
        <div>
          <Button variant="outline" size="sm" aria-label="Trang sản phẩm trước" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft className="size-3.5" /></Button>
          <span>Trang {currentPage} trong {pages}</span>
          <Button variant="outline" size="sm" aria-label="Trang sản phẩm sau" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}><ChevronRight className="size-3.5" /></Button>
        </div>
      </nav>
    </div>
  );
}

function StockHistory({ seller, onBack }: { seller: DemoSession; onBack: () => void }) {
  const history = useAsync(() => getInventoryHistory(seller), [seller.sessionToken, seller.shopId], 5000);
  const when = (iso: string) => new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'medium' });
  return (
    <>
    <nav className="seller-stock-breadcrumb" aria-label="Điều hướng lịch sử tồn kho"><button type="button" aria-label="Về danh sách sản phẩm" onClick={onBack}>Sản phẩm</button><ChevronRight size={12} aria-hidden="true" /><span aria-current="page">Lịch sử tồn kho</span></nav>
    <Loaded result={history} what="lịch sử tồn kho">
      {(d) => (
        <div className="flex flex-col gap-4">
          <SellerCard label="Thay đổi tồn kho" className="p-5">
            <h2 className="mb-3 text-base font-bold">Thay đổi tồn kho (trước / sau)</h2>
            {d.changes.length === 0 ? (
              <p className="text-sm text-muted-foreground">Chưa có thay đổi tồn kho.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>Kho</TableHead>
                    <TableHead className="text-right">Trước</TableHead>
                    <TableHead className="text-right">Sau</TableHead>
                    <TableHead>Nguồn</TableHead>
                    <TableHead>Request / ghi chú</TableHead>
                    <TableHead>Thời điểm</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.changes.map((c) => (
                    <TableRow key={c.seq}>
                      <TableCell>{c.seq}</TableCell>
                      <TableCell>
                        {c.sellerSku}
                        <div className="font-mono text-xs text-muted-foreground">{c.sku}</div>
                      </TableCell>
                      <TableCell>{c.warehouseName}</TableCell>
                      <TableCell className="text-right">{c.before}</TableCell>
                      <TableCell className="text-right">{c.after}</TableCell>
                      <TableCell>
                        <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', c.source === 'API' ? 'bg-teal-soft text-teal' : 'bg-surface')}>{c.source}</span>
                        {c.noop ? (
                          <span className="ml-1 rounded-full bg-[#FFF4E0] px-2 py-0.5 text-xs text-[#9A5B00]" title="Giá trị đã được lưu trước đó nên lần gửi lại không thay đổi gì">
                            gửi lại, không đổi
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{c.requestId ?? c.note}</TableCell>
                      <TableCell className="text-xs">{when(c.at)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </SellerCard>
          <SellerCard label="Các lần gọi API Update Inventory" className="p-5">
            <h2 className="mb-3 text-base font-bold">Các lần gọi API Update Inventory</h2>
            {d.attempts.length === 0 ? (
              <p className="text-sm text-muted-foreground">SmartOmni chưa gọi Update Inventory.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead>
                    <TableHead>Sản phẩm</TableHead>
                    <TableHead>Kết quả</TableHead>
                    <TableHead className="text-right">SKU</TableHead>
                    <TableHead>Request</TableHead>
                    <TableHead>Thời điểm</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.attempts.map((a) => (
                    <TableRow key={a.seq}>
                      <TableCell>{a.seq}</TableCell>
                      <TableCell className="font-mono text-xs">{a.product}</TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-xs font-semibold',
                            a.outcome === 'APPLIED' ? 'bg-teal-soft text-teal' : a.outcome === 'PARTIAL' ? 'bg-[#FFF4E0] text-[#9A5B00]' : 'bg-buyer-soft text-buyer-ink',
                          )}
                        >
                          {a.outcome}
                        </span>
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {a.itemsApplied} thành công / {a.itemsFailed} lỗi trong {a.itemsTotal}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{a.requestId}</TableCell>
                      <TableCell className="text-xs">{when(a.at)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </SellerCard>
        </div>
      )}
    </Loaded>
    </>
  );
}

/** Bulk product generator with its result message (the catalog reloads when the sheet closes). */
function BulkProductsPanel({ shopId }: { shopId: string }) {
  const [msg, setMsg] = useState('');
  return <div className="card">
    <h3>Tạo sản phẩm test</h3>
    <p className="muted">Tạo sản phẩm đang bán có SKU, giá và tồn kho, để thử nhập sản phẩm nhiều trang.</p>
    <BulkProductsForm shopId={shopId} shopName="shop này" onCreated={setMsg} />
    {msg ? <div className="state state-empty" role="status">{msg}</div> : null}
  </div>;
}

function Products({ seller }: { seller: DemoSession }) {
  const [params, setParams] = useSearchParams();
  const lowOnly = params.get('filter') === 'low-stock';
  const [tab, setTab] = useState('products');
  const catalog = useAsync(() => getCatalog(seller), [seller.sessionToken, seller.shopId]);

  const run: Run = async (fn, done) => {
    try {
      await fn();
      toast.success(done);
      catalog.reload();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  };

  return (
    <div className="seller-products-page flex flex-col gap-4">
      <TestToolbar>
        <TestToolsButton
          title="Công cụ test sản phẩm"
          description="Tạo sản phẩm test cho shop này, hoặc thử API tải media theo chuẩn TikTok."
          onClose={catalog.reload}
          tabs={[
            { label: 'Sản phẩm hàng loạt', scope: 'shop', render: () => <BulkProductsPanel shopId={seller.shopId} /> },
            { label: 'API tải media', scope: 'all', render: () => <MediaPanel /> },
          ]}
        />
      </TestToolbar>
      <div className={cn('flex-col gap-4', tab === 'products' ? 'flex' : 'hidden')}>
          {lowOnly ? (
            <div className="flex w-fit items-center gap-2 rounded-full bg-teal-soft px-3 py-1 text-sm text-teal">
              <SlidersHorizontal size={13} /> Sắp hết hàng (≤{LOW_STOCK})
              <button type="button" aria-label="Hiện tất cả sản phẩm" className="cursor-pointer" onClick={() => setParams({}, { replace: true })}>
                <X className="size-4" />
              </button>
            </div>
          ) : null}
          <Loaded result={catalog} what="sản phẩm">
            {(d) => <ProductList key={String(lowOnly)} seller={seller} catalog={d} lowOnly={lowOnly} run={run} onHistory={() => setTab('history')} />}
          </Loaded>
        </div>
      {tab === 'history' && <StockHistory seller={seller} onBack={() => setTab('products')} />}

    </div>
  );
}

export function SellerProducts() {
  const { seller } = useAuth();
  // the route is guarded by RequireRole SELLER
  return seller ? <Products key={`${seller.sessionToken}:${seller.shopId}`} seller={seller} /> : null;
}
