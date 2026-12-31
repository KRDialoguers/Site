import type { Metadata } from 'next';
import { getNotes } from '@/lib/substack';
import { SUBSTACK_URL } from '@/lib/substack-config';
import { NoteRow } from '@/lib/ui';
import Newsletter from '@/components/Newsletter';

export const metadata: Metadata = { title: 'Field Notes' };

export default async function NotesPage() {
  const notes = await getNotes();
  return (
    <>
      <div className="wrap">
        <div className="phead"><h1>Field Notes</h1><p className="lead">Short essays, global context and what to watch next — notes from the conversations, and toward the book.</p></div>
        {notes.length > 0
          ? <div className="rows nlist" style={{ marginTop: 28 }}>{notes.map((n) => <NoteRow key={n.id} n={n} />)}</div>
          : <p className="ink2" style={{ marginTop: 28 }}>Field Notes are published on <a className="ul" href={SUBSTACK_URL}>Substack</a>.</p>}
      </div>
      <section><div className="wrap"><Newsletter title="Field Notes, in your inbox." /></div></section>
    </>
  );
}
