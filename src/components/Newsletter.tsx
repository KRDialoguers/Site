import { SUBSTACK_URL } from '@/lib/substack-config';

// Sign-up goes to Kris's Substack: the email is passed along and Substack confirms the subscription in a new tab.
export default function Newsletter({ title = 'Get the next conversation in your inbox.', id }: { title?: string; id?: string }) {
  return (
    <div className="band" id={id}>
      <div>
        <span className="eyebrow">Field Notes</span>
        <h2 style={{ marginTop: 10 }}>{title}</h2>
        <p className="ink2" style={{ marginTop: 12 }}>New conversations, short essays and what to watch next. Roughly twice a month.</p>
      </div>
      <div>
        <form className="nl" action={`${SUBSTACK_URL}/subscribe`} method="get" target="_blank">
          <input type="email" name="email" required placeholder="you@example.com" aria-label="Email address" />
          <button className="btn" type="submit">Subscribe</button>
        </form>
        <p className="ok">Free. Delivered by Substack.</p>
      </div>
    </div>
  );
}
