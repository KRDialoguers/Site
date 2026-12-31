import { defineField, defineType } from 'sanity';

// A saved copy of one of Kris's Substack posts. The site creates and updates these automatically
// (src/lib/substack.ts) so Field Notes keep every post, even after it drops out of Substack's feed.
// They are read-only in Studio: to change a post, edit it on Substack.
export const substackPost = defineType({
  name: 'substackPost',
  title: 'Field Note (from Substack)',
  type: 'document',
  readOnly: true,
  fields: [
    defineField({ name: 'title', type: 'string' }),
    defineField({ name: 'subtitle', type: 'string' }),
    defineField({ name: 'slug', type: 'string', description: 'The post’s address on Substack, also used on dialoguers.global/notes/…' }),
    defineField({ name: 'date', title: 'Published', type: 'datetime' }),
    defineField({ name: 'url', title: 'Substack link', type: 'url' }),
    defineField({ name: 'image', title: 'Cover image', type: 'url' }),
    defineField({ name: 'html', title: 'Post body (HTML from Substack)', type: 'text', rows: 8 }),
    defineField({ name: 'hash', type: 'string', hidden: true }),
  ],
  orderings: [{ title: 'Newest first', name: 'dateDesc', by: [{ field: 'date', direction: 'desc' }] }],
  preview: { select: { title: 'title', subtitle: 'date' } },
});
