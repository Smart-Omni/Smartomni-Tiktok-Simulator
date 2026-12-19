/*
 * Delete this folder when the backend provides these fields.
 * Product categories for the Home "Categories" row: the /demo API has no categories, so products get one
 * through catalog.ts (mock catalog and seeded titles).
 */

export interface MockCategory {
  slug: string;
  name: string;
  /** Background of the round tile. */
  bg: string;
  /** Optional picture (e.g. /categories/shoes.png in frontend/public); an icon is shown while it is empty. */
  image?: string;
}

export const mockCategories: MockCategory[] = [
  { slug: 'mall', name: 'MALL', bg: '#eee' },
  { slug: 'womenswear', name: "Thời trang nữ", bg: '#F4EFEA' },
  { slug: 'beauty', name: 'Làm đẹp', bg: '#F7EEF0' },
  { slug: 'menswear', name: "Thời trang nam", bg: '#EFF0F2' },
  { slug: 'personal-care', name: 'Chăm sóc cá nhân', bg: '#eee' },
  { slug: 'phones-electronics', name: 'Điện tử', bg: '#EEF1F5' },
  { slug: 'baby', name: 'Mẹ & bé', bg: '#eee' },
  { slug: 'groceries', name: 'Bách hóa', bg: '#eee' },
  { slug: 'shoes', name: 'Giày dép', bg: '#F1F1F2' },
  { slug: 'sports-outdoor', name: 'Thể thao', bg: '#EAF3EE' },
  { slug: 'health', name: 'Sức khỏe', bg: '#eee' },
  { slug: 'fashion-accessories', name: 'Phụ kiện', bg: '#F5EFE6' },
  { slug: 'home-supplies', name: 'Gia dụng', bg: '#EAF2F8' },
  { slug: 'vehicle', name: 'Xe cộ', bg: '#eee' },
  { slug: 'luggage-bags', name: 'Túi xách', bg: '#F1F0EE' },
  { slug: 'appliances', name: 'Điện gia dụng', bg: '#eee' },
  { slug: 'textiles', name: 'Vải & dệt may', bg: '#eee' },
  { slug: 'kid-wears', name: 'Thời trang trẻ em', bg: '#eee' },
  { slug: 'kitchenware', name: 'Nhà bếp', bg: '#F6F1E7' },
  { slug: 'toys', name: 'Đồ chơi', bg: '#eee' },
  { slug: 'pets-and-toys', name: 'Thú cưng', bg: '#eee' },
];

export const categoryBySlug = (slug: string | null | undefined) => mockCategories.find((c) => c.slug === slug);
