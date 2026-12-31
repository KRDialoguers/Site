import 'server-only';
import { createHash } from 'node:crypto';
import { cacheLife, cacheTag } from 'next/cache';
import { createClient } from 'next-sanity';
import { XMLParser } from 'fast-xml-parser';
import sanitizeHtml from 'sanitize-html';
import { apiVersion, dataset, projectId } from '@/sanity/env';
import { SUBSTACK_URL } from './substack-config';
import type { Note } from './types';

// Field Notes are written on Kris's Substack and shown on Dialoguers.
//
// How it works (when Sanity and a write token are configured):
//   1. About once an hour, the site reads Substack's RSS feed (`/feed`).
//   2. Any new or changed post is saved to Sanity as a `substackPost` document.
//   3. Field Notes always display the saved copies in Sanity.
// The feed only holds the newest ~20 posts, so saving them is what keeps older posts on the site.
// If Substack is unreachable, the site keeps showing what is already saved.
//
// Without Sanity (local development, or before setup), Field Notes read the feed directly.
//
// Free posts arrive in full; paid posts arrive as Substack's preview, and the page links to Substack for the rest.
// Posts are stored as Substack sent them and cleaned when shown, so changes to the cleaning never require re-saving.

// One post as it is stored in Sanity.
type Post = { slug: string; title: string; subtitle: string | null; date: string; url: string; image: string | null; html: string };

type Item = {
  title?: string; description?: string; link?: string; pubDate?: string;
  enclosure?: { '@_url'?: string }; 'content:encoded'?: string;
};

const parser = new XMLParser({ ignoreAttributes: false, cdataPropName: false, processEntities: true, htmlEntities: true });

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
// Titles and subtitles arrive with HTML entities (e.g. &#8217;) inside CDATA, which the XML parser leaves alone.
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : NAMED[e.toLowerCase()] ?? m);
const text = (v: unknown) => decode((typeof v === 'string' ? v : v == null ? '' : String(v)).trim());

function isoDate(d: string) {
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? '1970-01-01' : t.toISOString().slice(0, 10);
}

// Keep the writing, images, captions, quotes and embeds; drop Substack's buttons, icons and inline styles.
function clean(html: string) {
  return sanitizeHtml(html, {
    allowedTags: ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li', 'em', 'i', 'strong', 'b', 'u', 's', 'sup', 'sub',
      'a', 'br', 'hr', 'figure', 'figcaption', 'picture', 'source', 'img', 'div', 'span', 'pre', 'code', 'iframe', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
    allowedAttributes: {
      a: ['href', 'id', 'class'], img: ['src', 'srcset', 'sizes', 'alt', 'width', 'height', 'loading'], source: ['srcset', 'sizes', 'type'],
      div: ['class', 'id'], p: ['class'], blockquote: ['class'], span: ['class'], h2: ['id'], h3: ['id'], h4: ['id'],
      iframe: ['src', 'width', 'height', 'allow', 'allowfullscreen', 'frameborder', 'loading', 'title'], ol: ['start'],
    },
    allowedClasses: { div: ['pullquote', 'callout-block', 'captioned-image-container', 'footnote', 'footnote-content', 'youtube-wrap', 'youtube-inner'], p: ['button-wrapper'], a: ['button', 'footnote-anchor', 'footnote-number'], blockquote: ['pullquote'] },
    allowedIframeHostnames: ['www.youtube.com', 'www.youtube-nocookie.com', 'open.spotify.com', 'player.vimeo.com'],
    allowedSchemes: ['https', 'http', 'mailto'],
    exclusiveFilter: (f) => (f.tag === 'div' && /image-link-expand/.test(f.attribs.class || '')) || f.tag === 'button',
    transformTags: {
      img: (tag, attribs) => ({ tagName: tag, attribs: { ...attribs, loading: 'lazy' } }),
      a: (tag, attribs) => {
        const href = attribs.href || '';
        // Links to other posts in her publication stay on Dialoguers.
        const own = href.startsWith(`${SUBSTACK_URL}/p/`) ? `/notes/${href.slice(SUBSTACK_URL.length + 3).split(/[?#]/)[0]}` : null;
        if (own) return { tagName: tag, attribs: { ...attribs, href: own } };
        return href.startsWith('#') ? { tagName: tag, attribs } : { tagName: tag, attribs: { ...attribs, target: '_blank', rel: 'noopener' } };
      },
    },
  });
}

function fromItem(it: Item): Post | null {
  const url = text(it.link);
  const m = url.match(/\/p\/([^/?#]+)/);
  if (!m) return null;
  const d = new Date(text(it.pubDate));
  return {
    slug: m[1],
    title: text(it.title),
    subtitle: text(it.description) || null,
    date: Number.isNaN(d.getTime()) ? '1970-01-01T00:00:00.000Z' : d.toISOString(),
    url,
    image: it.enclosure?.['@_url'] || null,
    html: typeof it['content:encoded'] === 'string' ? it['content:encoded'] : '',
  };
}

function toNote(p: Post): Note {
  const words = sanitizeHtml(p.html, { allowedTags: [], allowedAttributes: {} }).split(/\s+/).filter(Boolean).length;
  return {
    id: p.slug,
    title: p.title,
    subtitle: p.subtitle,
    date: isoDate(p.date),
    minutes: Math.max(1, Math.round(words / 230)),
    url: p.url,
    image: p.image,
    html: clean(p.html),
  };
}

const byNewest = (a: Note, b: Note) => b.date.localeCompare(a.date);

async function readFeed(): Promise<Post[]> {
  const res = await fetch(`${SUBSTACK_URL}/feed`, { headers: { 'User-Agent': 'Dialoguers (+https://dialoguers.global)' }, cache: 'no-store' });
  if (!res.ok) throw new Error(`Substack feed returned ${res.status}`);
  const doc = parser.parse(await res.text());
  const items = doc?.rss?.channel?.item;
  const list: Item[] = Array.isArray(items) ? items : items ? [items] : [];
  return list.map(fromItem).filter((p): p is Post => !!p);
}

// Writes need a token with Editor rights (Sanity → API → Tokens), set as SANITY_API_WRITE_TOKEN.
const token = process.env.SANITY_API_WRITE_TOKEN;
const writer = projectId && token
  ? createClient({ projectId, dataset, apiVersion, token, useCdn: false, perspective: 'published' })
  : null;

const docId = (slug: string) => `substack.${slug.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
const hashOf = (p: Post) => createHash('sha1').update(JSON.stringify(p)).digest('hex');

/** Save new and changed posts from the feed to Sanity. Unchanged posts are not rewritten. */
export async function syncFromFeed(): Promise<{ saved: number; inFeed: number }> {
  if (!writer) throw new Error('Sanity is not configured for writing (NEXT_PUBLIC_SANITY_PROJECT_ID and SANITY_API_WRITE_TOKEN).');
  const posts = await readFeed();
  const existing: { _id: string; hash?: string }[] = await writer.fetch('*[_type == "substackPost"]{ _id, hash }');
  const known = new Map(existing.map((d) => [d._id, d.hash]));
  const tx = writer.transaction();
  let saved = 0;
  for (const p of posts) {
    const _id = docId(p.slug);
    const hash = hashOf(p);
    if (known.get(_id) === hash) continue;
    tx.createOrReplace({ _id, _type: 'substackPost', ...p, hash });
    saved++;
  }
  if (saved) await tx.commit({ visibility: 'sync' });
  return { saved, inFeed: posts.length };
}

async function readSaved(): Promise<Post[]> {
  return writer!.fetch('*[_type == "substackPost"] | order(date desc){ slug, title, subtitle, date, url, image, html }');
}

export async function getNotes(): Promise<Note[]> {
  'use cache';
  cacheTag('substack');

  // No Sanity: read the feed directly.
  if (!writer) {
    try {
      const notes = (await readFeed()).map(toNote).sort(byNewest);
      cacheLife('hours');
      return notes;
    } catch (err) {
      console.error('Field Notes: could not read the Substack feed.', err);
      cacheLife('minutes'); // try again soon
      return [];
    }
  }

  // With Sanity: save anything new, then show the saved copies.
  let synced = true;
  try {
    await syncFromFeed();
  } catch (err) {
    synced = false;
    console.error('Field Notes: could not save new Substack posts to Sanity; showing saved posts.', err);
  }
  try {
    const notes = (await readSaved()).map(toNote).sort(byNewest);
    if (synced) cacheLife('hours');
    else cacheLife('minutes'); // retry the save soon
    return notes;
  } catch (err) {
    console.error('Field Notes: could not read saved posts from Sanity.', err);
    cacheLife('minutes');
    return [];
  }
}
