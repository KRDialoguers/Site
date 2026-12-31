import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { XMLParser } from 'fast-xml-parser';
import sanitizeHtml from 'sanitize-html';
import { SUBSTACK_URL } from './substack-config';
import type { Note } from './types';

// Field Notes come straight from Kris's Substack RSS feed (`/feed`).
// - Free posts arrive in full; paid posts arrive as a preview, and the page links to Substack for the rest.
// - The feed only holds the most recent posts (about 20), so older posts drop off the site once she passes that.
// - The result is cached and refreshed about once an hour, so a new post appears within the hour.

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

function toNote(it: Item): Note | null {
  const url = text(it.link);
  const m = url.match(/\/p\/([^/?#]+)/);
  if (!m) return null;
  const raw = typeof it['content:encoded'] === 'string' ? it['content:encoded'] : '';
  const html = clean(raw);
  const words = sanitizeHtml(raw, { allowedTags: [], allowedAttributes: {} }).split(/\s+/).filter(Boolean).length;
  return {
    id: m[1],
    title: text(it.title),
    subtitle: text(it.description) || null,
    date: isoDate(text(it.pubDate)),
    minutes: Math.max(1, Math.round(words / 230)),
    url,
    image: it.enclosure?.['@_url'] || null,
    html,
  };
}

async function load(): Promise<Note[]> {
  const res = await fetch(`${SUBSTACK_URL}/feed`, { headers: { 'User-Agent': 'Dialoguers (+https://dialoguers.global)' } });
  if (!res.ok) throw new Error(`Substack feed returned ${res.status}`);
  const doc = parser.parse(await res.text());
  const items = doc?.rss?.channel?.item;
  const list: Item[] = Array.isArray(items) ? items : items ? [items] : [];
  return list.map(toNote).filter((n): n is Note => !!n).sort((a, b) => b.date.localeCompare(a.date));
}

export async function getNotes(): Promise<Note[]> {
  'use cache';
  cacheTag('substack');
  try {
    const notes = await load();
    cacheLife('hours');
    return notes;
  } catch (err) {
    // If Substack is unreachable, show an empty list briefly and try again in a few minutes.
    console.error('Field Notes: could not read the Substack feed.', err);
    cacheLife('minutes');
    return [];
  }
}
