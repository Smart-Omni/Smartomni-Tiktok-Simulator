/*
 * Delete this folder when the backend provides these fields.
 * GET /demo/identities has no city; these mirror backend/src/seed/seed-data.ts (buyer address city,
 * seller default warehouse city), keyed by normalized name.
 */
import { normalizeTitle } from './enrich';

const cityByName: Record<string, string> = {
  // buyers
  'tran van an': 'TP. Hồ Chí Minh',
  'le thu ha': 'Hà Nội',
  'pham quoc bao': 'Đà Nẵng',
  'vo thi mai': 'Hà Nội',
  'hoang duc long': 'Đà Nẵng',
  'nguyen minh khoi': 'TP. Hồ Chí Minh',
  'trinh bao ngoc': 'Hà Nội',
  'phan gia huy': 'Đà Nẵng',
  'do thanh huong': 'Cần Thơ',
  'bui quang vinh': 'Hải Phòng',
  'ly ngoc tram': 'Huế',
  // sellers
  'nguyen thi lan': 'Hà Nội',
  'dang minh quan': 'Hà Nội',
};

/** City shown next to a demo identity on the sign-in page, or undefined when unknown. */
export const identityCity = (name: string): string | undefined => cityByName[normalizeTitle(name)];

/** Buyer preselected on the sign-in page (seed buyer of "Cửa hàng Mộc Lan"). */
export const defaultBuyerName = 'Trần Văn An';

/** Seed shop that sells the mock catalog items without a `seedShop`. */
export const defaultMockShop = 'Cửa hàng Mộc Lan';
