import { revalidateTag } from 'next/cache';
import { type NextRequest, NextResponse } from 'next/server';
import { syncFromFeed } from '@/lib/substack';

// Saves new Substack posts to Sanity and refreshes Field Notes.
// The site also does this on its own about hourly while people visit; this daily run (vercel.json)
// makes sure posts are saved even when nobody does. Vercel sends CRON_SECRET as a bearer token.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new NextResponse('Unauthorized', { status: 401 });
  try {
    const result = await syncFromFeed();
    revalidateTag('substack', 'max');
    return NextResponse.json(result);
  } catch (err) {
    return new NextResponse((err as Error).message, { status: 500 });
  }
}
