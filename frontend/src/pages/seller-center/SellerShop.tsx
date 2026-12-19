import { MapPin, Store, Warehouse } from 'lucide-react';
import { Loaded, SellerCard } from '@/components/seller/SellerUi';
import { TestToolbar, TestToolsButton } from '@/components/seller/TestTools';
import { ShopScenarioPanel } from '@/pages/console/ShopsPanel';
import { labelOf } from '@/lib/labels';
import { useAuth } from '@/lib/auth';
import { getShop } from '@/lib/endpoints';
import { useAsync } from '@/lib/useAsync';

export function SellerShop() {
  const { seller } = useAuth();
  const shop = useAsync(() => seller ? getShop(seller) : Promise.reject(new Error('Chưa đăng nhập')), [seller?.sessionToken, seller?.shopId]);
  return <Loaded result={shop} what="thông tin shop">{(data) => <div className="flex flex-col gap-4">
    <TestToolbar>
      <TestToolsButton
        title="Công cụ test shop"
        description="Chọn kịch bản giả lập của shop này. Với token, webhook và lỗi, dùng Kiểm thử › Tích hợp."
        tabs={[{ label: 'Kịch bản', scope: 'shop', render: () => <ShopScenarioPanel shopId={data.id} /> }]}
      />
    </TestToolbar>
    <SellerCard label="Hồ sơ shop" className="p-5">
      <div className="mb-5 flex items-center gap-3"><Store size={22} /><div><h2>{data.name}</h2><span className="text-xs text-muted-foreground">{labelOf(data.status)}</span></div></div>
      <dl className="seller-shop-facts">{[['Mã shop', data.id], ['Khu vực', data.region], ['Tiền tệ', data.currency]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </SellerCard>
    <SellerCard label="Kho hàng" className="p-5"><h2 className="mb-4 flex items-center gap-2"><Warehouse size={16} />Kho hàng <span className="text-xs text-muted-foreground">{data.warehouses.length}</span></h2>
      {data.warehouses.length ? <ul className="seller-shop-warehouses">{data.warehouses.map((w) => <li key={w.id}><Warehouse size={18} /><div><strong>{w.name}</strong><span>{w.code}</span></div><span className="flex items-center gap-1"><MapPin size={12} />{w.city}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">Không có kho hàng.</p>}
    </SellerCard>
  </div>}</Loaded>;
}
