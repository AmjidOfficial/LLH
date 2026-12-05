import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { pkr } from '../lib/format';
import { EmptyState, WhatsAppLink } from '../components/ui';
import { Icon } from '../components/Icons';

export function CartPage() {
  const cart = useCart();

  return (
    <>
      <section className="page-head grain">
        <div className="wrap page-head__inner">
          <span className="eyebrow">Your bag</span>
          <h1>Reserved for you</h1>
          <p>Pieces with a listed price enter the bag directly. Pieces priced on request are arranged on WhatsApp or as a bespoke commission.</p>
        </div>
      </section>

      <section className="section section--tight">
        <div className="wrap">
          {cart.lines.length === 0 ? (
            <EmptyState
              title="Your bag is empty."
              action={
                <div className="row">
                  <Link to="/shop" className="btn btn--gold">
                    Browse the collection
                  </Link>
                  <WhatsAppLink
                    className="btn btn--outline"
                    label="Ask about a piece"
                    message="Assalam-o-Alaikum, I would like to ask about a leather piece."
                  />
                </div>
              }
            >
              Catalogue pieces are currently priced on request, so most enquiries begin on WhatsApp or
              as a bespoke commission.
            </EmptyState>
          ) : (
            <div className="cart-layout">
              <div className="cart-lines">
                {cart.lines.map((line) => (
                  <div key={line.key} className="cart-line">
                    <Link to={`/product/${line.slug}`} className="cart-line__media">
                      {line.image ? <img src={line.image} alt="" /> : <span className="plate__empty">—</span>}
                    </Link>
                    <div className="cart-line__body">
                      <span className="tiny">{line.sku}</span>
                      <h3>
                        <Link to={`/product/${line.slug}`}>{line.title}</Link>
                      </h3>
                      <p className="small">
                        {[line.size && `Size ${line.size}`, line.colour].filter(Boolean).join(' · ') || 'Standard'}
                      </p>
                      <div className="cart-line__controls">
                        <div className="qty">
                          <button type="button" aria-label="Decrease quantity" onClick={() => cart.setQuantity(line.key, line.quantity - 1)}>
                            −
                          </button>
                          <span>{line.quantity}</span>
                          <button type="button" aria-label="Increase quantity" onClick={() => cart.setQuantity(line.key, line.quantity + 1)}>
                            +
                          </button>
                        </div>
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => cart.remove(line.key)}>
                          <Icon name="trash" size={14} /> Remove
                        </button>
                      </div>
                    </div>
                    <div className="cart-line__price">
                      <span>{pkr(line.pricePkr * line.quantity)}</span>
                      <small>{pkr(line.pricePkr)} each</small>
                    </div>
                  </div>
                ))}
              </div>

              <aside className="cart-summary panel panel--pad">
                <span className="eyebrow eyebrow--bare">Summary</span>
                <div className="summary-row">
                  <span>Subtotal</span>
                  <span>{pkr(cart.subtotalPkr)}</span>
                </div>
                <div className="summary-row">
                  <span>Delivery</span>
                  <span>Chosen at checkout</span>
                </div>
                <p className="hint">
                  Delivery charges are calculated from the delivery zone you select. No payment is taken
                  until the atelier confirms the order.
                </p>
                <Link to="/checkout" className="btn btn--gold btn--block">
                  Continue to checkout
                </Link>
                <Link to="/shop" className="btn btn--ghost btn--block">
                  Keep browsing
                </Link>
                <WhatsAppLink
                  className="btn btn--outline btn--block"
                  label="Questions? WhatsApp"
                  message="Assalam-o-Alaikum, I have a question about my bag."
                />
              </aside>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
