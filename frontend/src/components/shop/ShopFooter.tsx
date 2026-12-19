import { Link } from 'react-router-dom';

export function ShopFooter() {
  return (<footer className="buyer-home-footer">
        <div className="buyer-footer-main">
          <Link to="/" className="buyer-footer-brand"><strong>TikTok</strong><span>SHOP SIMULATOR</span></Link>
          <nav aria-label="Mua sắm"><h2>Shop</h2><Link to="/">Tất cả sản phẩm</Link><Link to="/cart">Giỏ hàng</Link><Link to="/account/orders">Đơn hàng</Link></nav>
          <nav aria-label="Tài khoản khách hàng"><h2>Tài khoản</h2><Link to="/login">Đăng nhập</Link><Link to="/account/messages">Tin nhắn</Link></nav>
          <nav aria-label="Công cụ simulator"><h2>Không gian làm việc</h2><Link to="/seller-center">Seller Center</Link><Link to="/console">Test Console</Link></nav>
        </div>
        <div className="buyer-footer-bottom"><span>© {new Date().getFullYear()} TikTok SHOP SIMULATOR</span></div>
      </footer>);
}
