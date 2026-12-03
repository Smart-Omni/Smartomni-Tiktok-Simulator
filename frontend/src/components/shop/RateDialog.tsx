import { useRef, useState } from 'react';
import { ImagePlus, Star, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { createReviews, editReview, inShop, uploadProductImage } from '@/lib/endpoints';
import type { DemoSession, PendingReviewOrder, Review, ReviewInput, ReviewMedia } from '@/lib/types';
import { cn } from '@/lib/utils';

export const MAX_REVIEW_TEXT = 1000;
export const MAX_REVIEW_PHOTOS = 5;
const RATING_WORDS = ['', 'Terrible', 'Poor', 'Fair', 'Good', 'Amazing'];

/** Five star buttons as a radio group. `value` 0 = nothing picked yet. */
export function StarPicker({ label, value, onChange, size = 'lg' }: { label: string; value: number; onChange: (v: number) => void; size?: 'lg' | 'sm' }) {
  return (
    <div className="flex items-center gap-2">
      <div role="radiogroup" aria-label={label} className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            onClick={() => onChange(value === n && size === 'sm' ? 0 : n)}
            className="cursor-pointer p-0.5"
          >
            <Star className={cn(size === 'lg' ? 'size-7' : 'size-4', n <= value ? 'fill-star text-star' : 'text-line')} aria-hidden />
          </button>
        ))}
      </div>
      {size === 'lg' && value ? <span className="text-sm font-semibold text-star">{RATING_WORDS[value]}</span> : null}
    </div>
  );
}

interface Draft {
  rating: number;
  productQuality: number;
  sellerService: number;
  deliverySpeed: number;
  text: string;
  media: ReviewMedia[];
  anonymous: boolean;
}
const emptyDraft = (): Draft => ({ rating: 5, productQuality: 0, sellerService: 0, deliverySpeed: 0, text: '', media: [], anonymous: false });
const draftOf = (r: Review): Draft => ({
  rating: r.rating,
  productQuality: r.productQuality ?? 0,
  sellerService: r.sellerService ?? 0,
  deliverySpeed: r.deliverySpeed ?? 0,
  text: r.text,
  media: r.media.filter((m) => m.uri.startsWith('sim-media/')),
  anonymous: r.anonymous,
});
/** Request fields from a draft; sub-ratings left at 0 are sent as null. */
export const inputOf = (d: Draft): ReviewInput => ({
  rating: d.rating,
  productQuality: d.productQuality || null,
  sellerService: d.sellerService || null,
  deliverySpeed: d.deliverySpeed || null,
  text: d.text.trim(),
  mediaUris: d.media.map((m) => m.uri),
  anonymous: d.anonymous,
});

function ItemForm({ title, variant, draft, onChange, session, idPrefix }: { title: string; variant: string; draft: Draft; onChange: (d: Draft) => void; session: DemoSession; idPrefix: string }) {
  const file = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string>();
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(undefined);
    setUploading(true);
    const room = MAX_REVIEW_PHOTOS - draft.media.length;
    const added: ReviewMedia[] = [];
    try {
      for (const f of Array.from(files).slice(0, room)) {
        const img = await uploadProductImage(session, f);
        added.push({ uri: img.uri, url: img.url });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
      if (added.length) onChange({ ...draft, media: [...draft.media, ...added] });
      if (file.current) file.current.value = '';
    }
  };
  return (
    <fieldset className="flex flex-col gap-3 rounded-card border border-line-soft p-4" aria-label={`Rate ${title}`}>
      <legend className="sr-only">{title}</legend>
      <div className="flex flex-col">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-xs text-muted-foreground">Variation: {variant}</span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm">Product rating</span>
        <StarPicker label={`Rating for ${title}`} value={draft.rating} onChange={(v) => set({ rating: v || 1 })} />
      </div>
      <div className="grid gap-1.5 sm:grid-cols-3">
        {(
          [
            ['productQuality', 'Product quality'],
            ['sellerService', 'Seller service'],
            ['deliverySpeed', 'Delivery speed'],
          ] as const
        ).map(([k, label]) => (
          <div key={k} className="flex flex-col gap-0.5 text-xs text-muted-foreground">
            {label}
            <StarPicker size="sm" label={`${label} for ${title}`} value={draft[k]} onChange={(v) => set({ [k]: v } as Partial<Draft>)} />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${idPrefix}-text`} className="text-sm">
          Share more about the product
        </Label>
        <Textarea id={`${idPrefix}-text`} value={draft.text} maxLength={MAX_REVIEW_TEXT} rows={3} placeholder="What did you like about it? How does it fit?" onChange={(e) => set({ text: e.target.value })} />
        <span className="self-end text-[11px] text-muted-foreground">
          {draft.text.length}/{MAX_REVIEW_TEXT}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Photos for ${title}`}>
        {draft.media.map((m, i) => (
          <span key={m.uri} className="relative size-16 overflow-hidden rounded-md border border-line-soft">
            <img src={m.url} alt={`Photo ${i + 1}`} className="size-full object-cover" />
            <button type="button" aria-label={`Remove photo ${i + 1}`} className="absolute right-0.5 top-0.5 cursor-pointer rounded-full bg-black/60 p-0.5 text-white" onClick={() => set({ media: draft.media.filter((x) => x.uri !== m.uri) })}>
              <X className="size-3" aria-hidden />
            </button>
          </span>
        ))}
        {draft.media.length < MAX_REVIEW_PHOTOS ? (
          <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => file.current?.click()}>
            <ImagePlus className="size-4" aria-hidden /> {uploading ? 'Uploading…' : `Add photo (${draft.media.length}/${MAX_REVIEW_PHOTOS})`}
          </Button>
        ) : null}
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden aria-label={`Choose photos for ${title}`} onChange={(e) => void upload(e.target.files)} />
      </div>
      {error ? <p className="text-xs text-destructive" role="alert">{error}</p> : null}
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={draft.anonymous} onCheckedChange={(v) => set({ anonymous: v === true })} aria-label={`Rate ${title} anonymously`} />
        Rate anonymously (your name is shown as e.g. A***n)
      </label>
    </fieldset>
  );
}

type Props =
  | { mode: 'create'; buyer: DemoSession; order: PendingReviewOrder; onClose: () => void; onDone: (reviews: Review[]) => void }
  | { mode: 'edit'; buyer: DemoSession; shopId: string; review: Review; onClose: () => void; onDone: (reviews: Review[]) => void };

/** "Rate products" (all items of one completed order) or "Edit review" (one review, once). */
export function RateDialog(props: Props) {
  const shopId = props.mode === 'create' ? props.order.shop.id : props.shopId;
  const session = inShop(props.buyer, shopId);
  const items = props.mode === 'create' ? props.order.items.map((i) => ({ key: i.skuId, title: i.productName, variant: i.variant })) : [{ key: props.review.skuId, title: props.review.productTitle, variant: props.review.variant }];
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(items.map((i) => [i.key, props.mode === 'edit' ? draftOf(props.review) : emptyDraft()])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      if (props.mode === 'create') {
        const r = await createReviews(session, props.order.orderId, items.map((i) => ({ skuId: i.key, ...inputOf(drafts[i.key]) })));
        props.onDone(r.items);
      } else {
        const r = await editReview(props.buyer, props.review.id, inputOf(drafts[props.review.skuId]));
        props.onDone([r.review]);
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto font-sans sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{props.mode === 'create' ? 'Rate products' : 'Edit review'}</DialogTitle>
          <DialogDescription>
            {props.mode === 'create'
              ? `Order #${props.order.orderId} from ${props.order.shop.name}. You can edit a review once afterwards.`
              : 'A review can be edited only once.'}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {items.map((i, n) => (
            <ItemForm key={i.key} idPrefix={`rate-${n}`} title={i.title} variant={i.variant} session={session} draft={drafts[i.key]} onChange={(d) => setDrafts((prev) => ({ ...prev, [i.key]: d }))} />
          ))}
        </div>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={props.onClose}>
            Cancel
          </Button>
          <Button className="!rounded-lg !bg-[#171717] text-white hover:!bg-[#333333]" disabled={busy} onClick={() => void submit()}>
            {props.mode === 'create' ? 'Submit' : 'Save changes'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
