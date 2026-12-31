import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getContent } from '@/lib/content';
import { getNotes } from '@/lib/substack';
import { fmtDate } from '@/lib/util';
import { Av, NoteArt } from '@/lib/ui';
import * as I from '@/lib/icons';
import NewsletterBox from '@/components/NewsletterBox';

type Params = { params: Promise<{ slug: string }> };

// Posts published after a deploy still work: unknown slugs are rendered on first visit.
// (Cache Components needs at least one param at build time, hence the placeholder if the feed is empty.)
export async function generateStaticParams() {
  const notes = await getNotes();
  return notes.length ? notes.map((n) => ({ slug: n.id })) : [{ slug: '_' }];
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const n = (await getNotes()).find((x) => x.id === slug);
  if (!n) return {};
  return {
    title: n.title,
    description: n.subtitle ?? undefined,
    // The Substack post is the original; tell search engines so the two copies don't compete.
    alternates: { canonical: n.url },
    openGraph: { type: 'article', title: n.title, description: n.subtitle ?? undefined, images: n.image ? [n.image] : undefined },
  };
}

export default async function NotePage({ params }: Params) {
  const { slug } = await params;
  const [notes, content] = await Promise.all([getNotes(), getContent()]);
  const n = notes.find((x) => x.id === slug);
  if (!n) notFound();
  const host = content.settings.host;
  const T = Object.fromEntries(content.themes.map((t) => [t.id, t]));
  const more = notes.filter((x) => x.id !== n.id).slice(0, 4);
  // Most posts open with their cover image; only show it separately when the body doesn't.
  const bodyHasImage = /<img\s/.test(n.html.slice(0, 1500));
  // Without a subtitle, Substack repeats the opening sentence as the description; don't show it twice.
  const plain = (h: string) => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const firstPara = plain(n.html.match(/<p[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '');
  const showDek = !!n.subtitle && !firstPara.startsWith(plain(n.subtitle));
  return (
    <div className="wrap">
      <div className="essay">
        <article>
          <div className="ekicker"><b>Dialoguers / Field Notes</b><span>{fmtDate(n.date)}</span></div>
          <h1>{n.title}</h1>
          {showDek && <p className="dek">{n.subtitle}</p>}
          <div className="byline"><Av p={{ name: host.name }} size={40} T={T} host /><span>By {host.name}</span><i className="sep" /><span>{fmtDate(n.date)}</span><i className="sep" /><span>{n.minutes} min read</span></div>
          {!bodyHasImage && n.image && <NoteArt n={n} />}
          <div className="prose" dangerouslySetInnerHTML={{ __html: n.html }} />
          <div className="ss-foot">
            <a className="btn" href={n.url} target="_blank" rel="noopener">Read and comment on Substack <I.Arrow /></a>
          </div>
        </article>
        <aside className="aside">
          <div className="box">
            <h4>On Substack</h4>
            <p className="ink2" style={{ fontSize: 14, marginBottom: 14 }}>Field Notes are first published on Kris’s Substack, where you can comment and share.</p>
            <a className="ul" href={n.url} target="_blank" rel="noopener">Open this post on Substack</a>
          </div>
          {more.length > 0 && <div className="box"><h4>More Field Notes</h4>
            {more.map((x) => <Link key={x.id} className="mnote" href={`/notes/${x.id}`}><b>{x.title}</b><small>{fmtDate(x.date)} · {x.minutes} min read</small></Link>)}</div>}
          <NewsletterBox />
        </aside>
      </div>
    </div>
  );
}
