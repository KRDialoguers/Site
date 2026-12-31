// Kris's Substack publication. Field Notes are read from its RSS feed, and the Subscribe forms send readers there.
// Override with NEXT_PUBLIC_SUBSTACK_URL (e.g. if the publication moves to a custom domain).
export const SUBSTACK_URL = (process.env.NEXT_PUBLIC_SUBSTACK_URL || 'https://krisreyes.substack.com').replace(/\/$/, '');
