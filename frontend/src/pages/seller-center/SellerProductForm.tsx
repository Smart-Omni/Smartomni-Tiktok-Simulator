import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ImagePlus, Loader2, Plus, Save, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Loaded, NativeSelect, SellerCard } from '@/components/seller/SellerUi';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/lib/auth';
import { createProduct, getBrands, getCatalog, getCategories, getCategoryAttributes, getCategoryRules, patchProduct, uploadProductImage } from '@/lib/endpoints';
import { shopPrice } from '@/lib/format';
import {
  attributeValuesOf,
  categoryPath,
  imageFileProblem,
  leafOptions,
  listingBody,
  MAX_IMAGES,
  move,
  reconcileAttributes,
  splitValues,
  validateProductForm,
  type AttributeValues,
  type FormErrors,
} from '@/lib/productForm';
import type { Brand, CatalogProduct, CategoryAttribute, CategoryNode, CategoryRules, DemoSession } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';
import { cn } from '@/lib/utils';
import { emptyVariant, MAX_SKUS, variantBody, variantError, type VariantDraft } from '@/lib/catalogValidation';
import { VariantExtras } from '@/components/seller/VariantExtras';

interface ImageSlot {
  key: string;
  status: 'uploading' | 'done' | 'error';
  /** Server uri once uploaded. */
  uri?: string;
  /** Uploaded URL, or a local object URL while uploading. */
  src: string;
  error?: string;
}

let slotSeq = 0;
const nextKey = () => `img-${++slotSeq}`;

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-xs text-destructive">
      {message}
    </p>
  ) : null;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <SellerCard label={title} className="seller-listing-section">
      <div className="seller-listing-section-heading"><h2>{title}</h2></div>
      <div className="seller-listing-section-body">
      {children}
      </div>
    </SellerCard>
  );
}

function ImagesField({ seller, slots, setSlots, error }: { seller: DemoSession; slots: ImageSlot[]; setSlots: React.Dispatch<React.SetStateAction<ImageSlot[]>>; error?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const add = (files: File[]) => {
    const room = MAX_IMAGES - slots.length;
    if (files.length > room) toast.error(`Tối đa ${MAX_IMAGES} ảnh; ${files.length - Math.max(room, 0)} ảnh chưa được thêm`);
    for (const file of files.slice(0, Math.max(room, 0))) {
      const key = nextKey();
      const problem = imageFileProblem(file);
      const src = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : '';
      if (problem) {
        setSlots((s) => [...s, { key, status: 'error', src, error: problem }]);
        continue;
      }
      setSlots((s) => [...s, { key, status: 'uploading', src }]);
      uploadProductImage(seller, file).then(
        (img) => setSlots((s) => s.map((x) => (x.key === key ? { key, status: 'done', uri: img.uri, src: img.url } : x))),
        (e: Error) => setSlots((s) => s.map((x) => (x.key === key ? { ...x, status: 'error', error: `${file.name}: ${e.message}` } : x))),
      );
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    add([...e.dataTransfer.files]);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="seller-listing-images" role="list" aria-label="Ảnh sản phẩm">
        {slots.map((s, i) => (
          <div key={s.key} role="listitem" aria-label={`Ảnh ${i + 1}${i === 0 ? ' (chính)' : ''}`} className={cn('relative flex size-28 flex-col overflow-hidden rounded-lg ring-1', s.status === 'error' ? 'ring-destructive' : 'ring-line-soft')}>
            {s.src ? <img src={s.src} alt={`Ảnh sản phẩm ${i + 1}`} className="size-full object-cover" /> : <div className="size-full bg-surface" />}
            {i === 0 && s.status !== 'error' ? <span className="absolute left-1 top-1 rounded bg-teal px-1.5 text-[10px] font-semibold text-white">Chính</span> : null}
            {s.status === 'uploading' ? (
              <div className="absolute inset-0 flex items-center justify-center bg-white/70" role="status" aria-label="Đang tải lên">
                <Loader2 className="size-5 animate-spin" />
              </div>
            ) : null}
            {s.status === 'error' ? <div className="absolute inset-x-0 bottom-6 bg-destructive/90 px-1 text-[10px] text-white">Tải lên thất bại</div> : null}
            <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/40 text-white">
              <button type="button" aria-label={`Chuyển ảnh ${i + 1} sang trái`} disabled={i === 0} className="px-1 disabled:opacity-30" onClick={() => setSlots((x) => move(x, i, i - 1))}>
                <ChevronLeft className="size-4" />
              </button>
              <button type="button" aria-label={`Gỡ ảnh ${i + 1}`} className="px-1" onClick={() => setSlots((x) => x.filter((y) => y.key !== s.key))}>
                <Trash2 className="size-4" />
              </button>
              <button type="button" aria-label={`Chuyển ảnh ${i + 1} sang phải`} disabled={i === slots.length - 1} className="px-1 disabled:opacity-30" onClick={() => setSlots((x) => move(x, i, i + 1))}>
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
        ))}
        {slots.length < MAX_IMAGES ? (
          <button
            type="button"
            aria-label="Thêm ảnh"
            onClick={() => input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn('flex size-28 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-xs text-muted-foreground', dragging ? 'border-teal bg-teal-soft' : 'border-line-soft')}
          >
            <ImagePlus className="size-5" />
            Thêm ảnh
            <span>
              {slots.length}/{MAX_IMAGES}
            </span>
          </button>
        ) : null}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        data-testid="image-input"
        onChange={(e) => {
          add([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      {slots
        .filter((s) => s.status === 'error')
        .map((s) => (
          <p key={s.key} className="text-xs text-destructive">
            {s.error}
          </p>
        ))}
      <span className="seller-listing-file-limits">JPEG / PNG / WebP · 5 MB</span>
      <FieldError id="images-error" message={error} />
    </div>
  );
}

function CategoryField({ tree, value, onChange, error }: { tree: CategoryNode[]; value: string; onChange: (id: string) => void; error?: string }) {
  const [search, setSearch] = useState('');
  const leaves = useMemo(() => leafOptions(tree), [tree]);
  const path = categoryPath(tree, value);
  const levels: CategoryNode[][] = [tree];
  for (const n of path) if (n.children.length) levels.push(n.children);
  const q = search.trim().toLowerCase();
  const matches = q ? leaves.filter((l) => l.path.toLowerCase().includes(q)).slice(0, 20) : [];

  return (
    <div className="flex flex-col gap-3">
      <Input aria-label="Tìm danh mục" placeholder="Tìm danh mục theo tên" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-md" />
      {q ? (
        <ul aria-label="Danh mục phù hợp" className="max-h-56 max-w-xl overflow-y-auto rounded-md ring-1 ring-line-soft">
          {matches.length === 0 ? <li className="px-3 py-2 text-sm text-muted-foreground">Không có danh mục phù hợp.</li> : null}
          {matches.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-sm hover:bg-surface"
                onClick={() => {
                  onChange(m.id);
                  setSearch('');
                }}
              >
                {m.path}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {levels.map((nodes, depth) => (
          <NativeSelect
            key={depth}
            aria-label={`Danh mục cấp ${depth + 1}`}
            value={path[depth]?.id ?? ''}
            onChange={(e) => onChange(e.target.value || (path[depth - 1]?.id ?? ''))}
            className="h-9 min-w-48"
          >
            <option value="">Chọn…</option>
            {nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
                {n.isLeaf ? '' : ' ›'}
              </option>
            ))}
          </NativeSelect>
        ))}
      </div>
      {path.length ? <p className="text-sm">Đã chọn: {path.map((n) => n.name).join(' > ')}</p> : null}
      <FieldError id="category-error" message={error} />
    </div>
  );
}

function AttributeInput({ attr, value, onChange }: { attr: CategoryAttribute; value: string[]; onChange: (v: string[]) => void }) {
  const label = `${attr.name}${attr.isRequired ? ' *' : ''}`;
  const id = `attr-${attr.id}`;
  if (!attr.isCustomizable && attr.isMultipleSelection) {
    return (
      <fieldset className="flex flex-col gap-1">
        <legend className="text-sm font-medium">{label}</legend>
        <div className="flex max-h-32 flex-wrap gap-x-4 gap-y-1 overflow-y-auto">
          {attr.values.map((v) => (
            <label key={v.id} className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" checked={value.includes(v.name)} onChange={(e) => onChange(e.target.checked ? [...value, v.name] : value.filter((x) => x !== v.name))} />
              {v.name}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  if (!attr.isCustomizable) {
    return (
      <div className="flex flex-col gap-1">
        <Label htmlFor={id}>{label}</Label>
        <NativeSelect id={id} value={value[0] ?? ''} onChange={(e) => onChange(e.target.value ? [e.target.value] : [])} className="h-9">
          <option value="">Chọn…</option>
          {attr.values.map((v) => (
            <option key={v.id} value={v.name}>
              {v.name}
            </option>
          ))}
        </NativeSelect>
      </div>
    );
  }
  const listId = attr.values.length ? `${id}-options` : undefined;
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        list={listId}
        placeholder={attr.isMultipleSelection ? 'Các giá trị cách nhau bằng dấu phẩy' : attr.values.length ? 'Chọn hoặc nhập giá trị' : 'Nhập giá trị'}
        value={value.join(', ')}
        onChange={(e) => onChange(attr.isMultipleSelection ? splitValues(e.target.value) : e.target.value.trim() ? [e.target.value] : [])}
      />
      {listId ? (
        <datalist id={listId}>
          {attr.values.map((v) => (
            <option key={v.id} value={v.name} />
          ))}
        </datalist>
      ) : null}
    </div>
  );
}

function ProductForm({ seller, product, warehouses }: { seller: DemoSession; product?: CatalogProduct; warehouses: { externalId: string; name: string }[] }) {
  const navigate = useNavigate();
  const editing = Boolean(product);
  const categories = useAsync(() => getCategories(seller), [seller.sessionToken]);
  const brands = useAsync(() => getBrands(seller), [seller.sessionToken]);

  const [title, setTitle] = useState(product?.title ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [slots, setSlots] = useState<ImageSlot[]>(() => (product?.images ?? []).map((i) => ({ key: nextKey(), status: 'done', uri: i.uri, src: i.url })));
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? '');
  const [brandId, setBrandId] = useState(product?.brandId ?? '');
  const [attrValues, setAttrValues] = useState<AttributeValues>(() => (product ? attributeValuesOf(product) : {}));
  const [weightKg, setWeightKg] = useState(product?.packageWeight ? String(product.packageWeight.value) : '');
  const [weightUnit, setWeightUnit] = useState<'KILOGRAM' | 'POUND'>(product?.packageWeight?.unit === 'POUND' ? 'POUND' : 'KILOGRAM');
  const [dimensionsUnit, setDimensionsUnit] = useState<'CENTIMETER' | 'INCH'>(product?.packageDimensions?.unit === 'INCH' ? 'INCH' : 'CENTIMETER');
  const [notForSale, setNotForSale] = useState(product?.isNotForSale ?? false);
  const [dims, setDims] = useState({
    length: product?.packageDimensions ? String(product.packageDimensions.length) : '',
    width: product?.packageDimensions ? String(product.packageDimensions.width) : '',
    height: product?.packageDimensions ? String(product.packageDimensions.height) : '',
  });
  const [variants, setVariants] = useState<VariantDraft[]>([emptyVariant()]);
  const [attributes, setAttributes] = useState<CategoryAttribute[]>([]);
  const [rules, setRules] = useState<CategoryRules>();
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string>();

  const tree = categories.data?.categories ?? [];
  const leaf = categoryPath(tree, categoryId).at(-1)?.isLeaf === true;

  // Load the attributes and rules of the chosen leaf; values that do not fit the new category are dropped.
  useEffect(() => {
    let live = true;
    if (!categoryId || !leaf) {
      setAttributes([]);
      setRules(undefined);
      return;
    }
    Promise.all([getCategoryAttributes(seller, categoryId), getCategoryRules(seller, categoryId)]).then(
      ([a, r]) => {
        if (!live) return;
        setAttributes(a.attributes);
        setRules(r);
        setAttrValues((v) => reconcileAttributes(v, a.attributes));
      },
      (e: Error) => live && toast.error(`Không tải được thuộc tính của danh mục: ${e.message}`),
    );
    return () => {
      live = false;
    };
  }, [seller, categoryId, leaf]);

  const state = {
    title,
    description,
    imageUris: slots.filter((s) => s.status === 'done' && s.uri).map((s) => s.uri!),
    pendingImages: slots.filter((s) => s.status !== 'done').length,
    categoryId,
    brandId,
    attributes: attrValues,
    weightKg,
    weightUnit,
    dimensionsUnit,
    ...dims,
  };
  const errors: FormErrors = validateProductForm(state, leaf, attributes, rules);
  const variantErrors = editing ? [] : variants.map(variantError);
  const valid = Object.keys(errors).length === 0 && variantErrors.every((e) => !e) && (editing || (variants.length >= 1 && variants.length <= MAX_SKUS));
  const shown = (e?: string) => (touched ? e : undefined);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setServerError(undefined);
    if (!valid) return;
    setBusy(true);
    const listing = listingBody(state, attributes);
    try {
      if (product) {
        await patchProduct(seller, product.id, { title: title.trim(), description, ...listing, ...(notForSale !== product.isNotForSale ? { isNotForSale: notForSale } : {}) });
        toast.success('Đã lưu sản phẩm');
      } else {
        await createProduct(seller, { title: title.trim(), description, ...listing, skus: variants.map(variantBody) });
        toast.success('Đã tạo sản phẩm');
      }
      navigate('/seller-center/products');
    } catch (err) {
      setServerError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="seller-listing-form" aria-label={editing ? 'Sửa sản phẩm' : 'Thêm sản phẩm'}>
      <div className="seller-listing-actions">
        {product ? <span className="font-mono text-xs text-muted-foreground">#{product.externalId}</span> : null}
        <div className="seller-listing-save">
          <Button asChild type="button" variant="outline"><Link to="/seller-center/products">Hủy</Link></Button>
          <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Save size={14} />}{editing ? 'Lưu sản phẩm' : 'Tạo sản phẩm'}</Button>
        </div>
      </div>

      <div className="seller-listing-grid">
      <Section title="Thông tin cơ bản">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="product-title">Tên sản phẩm *</Label>
          <Input id="product-title" value={title} maxLength={500} onChange={(e) => setTitle(e.target.value)} aria-invalid={Boolean(shown(errors.title))} />
          <FieldError id="title-error" message={shown(errors.title)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="product-description">Mô tả</Label>
          <Textarea id="product-description" rows={5} maxLength={10000} value={description} onChange={(e) => setDescription(e.target.value)} />
          <FieldError id="description-error" message={shown(errors.description)} />
        </div>
        {editing && <label className="flex items-center gap-2"><input type="checkbox" checked={notForSale} onChange={(e) => setNotForSale(e.target.checked)} />Không bán</label>}
      </Section>

      <Section title="Ảnh *">
        <ImagesField seller={seller} slots={slots} setSlots={setSlots} error={shown(errors.images)} />
      </Section>

      <Section title="Danh mục & thương hiệu">
        <div className="seller-listing-classification"><div>
        <Loaded result={categories} what="danh mục">
          {() => <CategoryField tree={tree} value={categoryId} onChange={setCategoryId} error={shown(errors.category)} />}
        </Loaded>
              </div><div className="seller-listing-brand"><Label>Thương hiệu</Label>
        <Loaded result={brands} what="thương hiệu">
          {(d) => (
            <NativeSelect aria-label="Thương hiệu" value={brandId} onChange={(e) => setBrandId(e.target.value)} className="h-9 w-64">
              <option value="">Chưa chọn thương hiệu</option>
              {d.brands.map((b: Brand) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.authorized ? '' : ' (chưa được cấp quyền)'}
                </option>
              ))}
            </NativeSelect>
          )}
        </Loaded>
              </div></div>
      </Section>

      <Section title="Thuộc tính">
        {!leaf ? <p className="text-sm text-muted-foreground">Hãy chọn danh mục trước.</p> : null}
        {leaf && attributes.length === 0 ? <p className="text-sm text-muted-foreground">Danh mục này không có thuộc tính.</p> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          {attributes.map((a) => (
            <div key={a.id} className="flex flex-col gap-1">
              <AttributeInput attr={a} value={attrValues[a.id] ?? []} onChange={(v) => setAttrValues({ ...attrValues, [a.id]: v })} />
              <FieldError id={`attr-${a.id}-error`} message={shown(errors[`attr:${a.id}`])} />
            </div>
          ))}
        </div>
      </Section>

      <Section title="Vận chuyển">
        <div className="seller-listing-shipping"><label className="flex flex-col gap-2"><span>Đơn vị khối lượng</span><NativeSelect aria-label="Đơn vị khối lượng" value={weightUnit} onChange={(e) => setWeightUnit(e.target.value as typeof weightUnit)}><option value="KILOGRAM">Kilôgam</option><option value="POUND">Pound</option></NativeSelect></label><label className="flex flex-col gap-2"><span>Đơn vị kích thước</span><NativeSelect aria-label="Đơn vị kích thước" value={dimensionsUnit} onChange={(e) => setDimensionsUnit(e.target.value as typeof dimensionsUnit)}><option value="CENTIMETER">Xentimét</option><option value="INCH">Inch</option></NativeSelect></label></div>
        <div className="seller-listing-shipping">
          <div className="flex flex-col gap-1">
            <Label htmlFor="package-weight">Khối lượng ({weightUnit === 'KILOGRAM' ? 'kg' : 'lb'})</Label>
            <Input id="package-weight" inputMode="decimal" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="w-32" />
          </div>
          {(['length', 'width', 'height'] as const).map((k) => (
            <div key={k} className="flex flex-col gap-1">
              <Label htmlFor={`package-${k}`}>
                {{ length: 'Dài', width: 'Rộng', height: 'Cao' }[k]} ({dimensionsUnit === 'CENTIMETER' ? 'cm' : 'in'}){rules?.packageDimensionsRequired ? ' *' : ''}
              </Label>
              <Input id={`package-${k}`} inputMode="decimal" value={dims[k]} onChange={(e) => setDims({ ...dims, [k]: e.target.value })} className="w-28" />
            </div>
          ))}
        </div>
        <FieldError id="weight-error" message={shown(errors.weight)} />
        <FieldError id="dimensions-error" message={shown(errors.dimensions)} />
      </Section>

      <Section title="Phân loại">
        {product ? (
          <ul className="seller-listing-existing-skus">
            {product.skus.map((s) => (
              <li key={s.id}>
                <div><strong>{s.sellerSku}</strong><span>{s.name}</span></div><strong>{shopPrice(s.priceVnd)}</strong><span>{s.totalStock} trong kho</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col gap-2">
            {variants.map((v, i) => (
              <div key={i} className="seller-listing-variant" aria-label={`Phân loại ${i + 1}`} role="group">
                <label><span>SKU người bán *</span>
                <Input aria-label={`SKU người bán ${i + 1}`} placeholder="SKU người bán" maxLength={100} value={v.sellerSku} onChange={(e) => setVariants(variants.map((x, j) => (j === i ? { ...x, sellerSku: e.target.value } : x)))} className="h-8 w-40" />
                </label><label><span>Phân loại *</span>
                <Input aria-label={`Tên phân loại ${i + 1}`} placeholder="Phân loại" maxLength={200} value={v.name} onChange={(e) => setVariants(variants.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="h-8 w-40" />
                </label><label><span>Giá (VND) *</span>
                <Input aria-label={`Giá ${i + 1}`} placeholder="Giá VND" inputMode="numeric" value={v.price} onChange={(e) => setVariants(variants.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} className="h-8 w-32" />
                </label>
                {variants.length > 1 ? (
                  <Button type="button" size="icon" variant="ghost" aria-label={`Xóa phân loại ${i + 1}`} onClick={() => setVariants(variants.filter((_, j) => j !== i))}>
                    <X />
                  </Button>
                ) : null}
                <VariantExtras value={v} onChange={(value) => setVariants(variants.map((x, j) => j === i ? value : x))} warehouses={warehouses} label={String(i + 1)} />
                {touched && variantErrors[i] ? <span className="seller-listing-variant-error text-xs text-destructive">{variantErrors[i]}</span> : null}
              </div>
            ))}
            <Button type="button" size="sm" variant="outline" className="w-fit" disabled={variants.length >= MAX_SKUS} onClick={() => setVariants([...variants, emptyVariant()])}>
              <Plus /> Thêm phân loại
            </Button>
          </div>
        )}
      </Section>
      </div>

      {serverError ? (
        <Alert variant="destructive">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      ) : null}
      {touched && !valid ? <p className="text-sm text-destructive">Sửa các ô được đánh dấu trước khi lưu.</p> : null}
    </form>
  );
}

export function SellerProductForm() {
  const { seller } = useAuth();
  const { id } = useParams();
  const catalog = useAsync(() => (seller ? getCatalog(seller) : Promise.reject(new Error('Chưa đăng nhập'))), [seller?.sessionToken, seller?.shopId]);
  if (!seller) return null;
  return (
    <Loaded result={catalog} what="sản phẩm">
      {(d) => {
        const product = id ? d.items.find((p) => p.id === id) : undefined;
        if (id && (!product || product.status === 'DELETED')) {
          return (
            <SellerCard className="py-12 text-center text-sm text-muted-foreground">
              Sản phẩm này không tồn tại hoặc đã bị xóa. <Link to="/seller-center/products" className="text-teal underline">Về danh sách sản phẩm</Link>
            </SellerCard>
          );
        }
        return <ProductForm key={product?.id ?? 'new'} seller={seller} product={product} warehouses={d.warehouses} />;
      }}
    </Loaded>
  );
}
