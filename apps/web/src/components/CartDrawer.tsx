import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { pkr } from '../lib/format';
import { Icon } from './Icons';
import { WhatsAppLink } from './ui';

export function CartDrawer() {
  const cart = useCart();
  const location = useLocation();
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const { isOpen, closeCart } = cart;

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeCart();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
      if (previous?.isConnected) previous.focus();
    };
  }, [isOpen, closeCart]);

  useEffect(() => {
    if (isOpen) closeCart();
    // Close when the shopper navigates to the full bag or checkout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  if (!isOpen) return null;

  return (
    <div className="cart-drawer">
      <button
        type="button"
        className="cart-drawer__scrim"
        aria-hidden="true"
        tabIndex={-1}
        onClick={closeCart}
      />
      <aside
        ref={panelRef}
        id="cart-drawer"
        className="cart-drawer__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-drawer-title"
      >
        <header className="cart-drawer__head">
          <div>
            <span className="tiny">Your bag</span>
            <h2 id="cart-drawer-title">
              {cart.count === 0 ? 'Nothing reserved yet' : `${cart.count} ${cart.count === 1 ? 'piece' : 'pieces'} reserved`}
            </h2>
          </div>
          <button ref={closeRef} type="button" className="icon-btn cart-drawer__close" aria-label="Close bag" onClick={closeCart}>
            <Icon name="close" />
          </button>
        </header>

        {cart.lines.length === 0 ? (
          <div className="cart-drawer__empty">
            <Icon name="bag" size={28} />
            <p>Pieces with a listed price can be added here. Everything else is arranged with the atelier.</p>
            <div className="stack">
              <Link to="/shop" className="btn btn--gold btn--block" onClick={closeCart}>
                Browse the collection
              </Link>
              <WhatsAppLink
                className="btn btn--outline btn--block"
                label="Ask the atelier"
                message="Assalam-o-Alaikum, I would like to ask about a leather piece."
              />
            </div>
          </div>
        ) : (
          <>
            <ul className="cart-drawer__lines">
              {cart.lines.map((line) => (
                <li key={line.key} className="cart-drawer__line">
                  <Link to={`/product/${line.slug}`} className="cart-drawer__media" onClick={closeCart}>
                    {line.image ? <img src={line.image} alt="" /> : <span className="plate__empty">—</span>}
                  </Link>
                  <div className="cart-drawer__body">
                    <span className="tiny">{line.sku}</span>
                    <Link to={`/product/${line.slug}`} className="cart-drawer__title" onClick={closeCart}>
                      {line.title}
                    </Link>
                    <p className="small">
                      {[line.size && `Size ${line.size}`, line.colour].filter(Boolean).join(' · ') || 'Standard'}
                    </p>
                    <div className="cart-drawer__controls">
                      <div className="qty">
                        <button
                          type="button"
                          aria-label={`Decrease ${line.title} quantity`}
                          onClick={() => cart.setQuantity(line.key, line.quantity - 1)}
                        >
                          −
                        </button>
                        <span aria-live="polite">{line.quantity}</span>
                        <button
                          type="button"
                          aria-label={`Increase ${line.title} quantity`}
                          onClick={() => cart.setQuantity(line.key, line.quantity + 1)}
                        >
                          +
                        </button>
                      </div>
                      <button
                        type="button"
                        className="cart-drawer__remove"
                        aria-label={`Remove ${line.title} from bag`}
                        onClick={() => cart.remove(line.key)}
                      >
                        <Icon name="trash" size={13} /> Remove
                      </button>
                    </div>
                  </div>
                  <span className="cart-drawer__price mono">{pkr(line.pricePkr * line.quantity)}</span>
                </li>
              ))}
            </ul>

            <footer className="cart-drawer__foot">
              <div className="between">
                <span className="tiny">Subtotal</span>
                <strong className="mono">{pkr(cart.subtotalPkr)}</strong>
              </div>
              <p className="hint">Shipping is confirmed at checkout for your destination. Prices are in PKR.</p>
              <Link to="/cart" className="btn btn--outline btn--block" onClick={closeCart}>
                Review the full bag
              </Link>
              <Link to="/checkout" className="btn btn--gold btn--block" onClick={closeCart}>
                Continue to checkout <Icon name="arrow" size={15} />
              </Link>
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}