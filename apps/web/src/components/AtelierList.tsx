import { useState, type FormEvent } from 'react';
import { waLink } from '../data/catalogue';
import { Icon } from './Icons';

export function AtelierList() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

  function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = email.trim();
    if (!clean) return;
    const message = `Assalam-o-Alaikum, please add me to the Legacy Leather House atelier list. My email: ${clean}`;
    window.open(waLink(message), '_blank', 'noopener,noreferrer');
    setSent(true);
  }

  return (
    <section className="llh-section llh-list" id="atelier-list" aria-labelledby="list-title">
      <div className="wrap llh-list__inner">
        <div className="llh-list__copy">
          <span className="llh-kicker">The atelier list</span>
          <h2 id="list-title">
            First look, <em>before the catalogue.</em>
          </h2>
          <p>
            New pieces, leathers and private notes from the bench. Joining opens a WhatsApp message the
            atelier confirms by hand — no automated blasts, no resale of your details.
          </p>
        </div>
        <form className="llh-list__form" onSubmit={subscribe}>
          <label htmlFor="atelier-list-email" className="sr-only">
            Your email address
          </label>
          <input
            id="atelier-list-email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <button type="submit" className="llh-btn llh-btn--gold">
            <Icon name="whatsapp" size={16} />
            Join by WhatsApp
          </button>
          <p className={`llh-list__hint${sent ? ' is-on' : ''}`} role="status">
            {sent
              ? 'WhatsApp is opening — send the message and the atelier will add you.'
              : 'We reply from the atelier to confirm. Leave any time with one message.'}
          </p>
        </form>
      </div>
    </section>
  );
}
