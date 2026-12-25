import type { Session, User } from '@supabase/supabase-js';
import { useEffect, useState, type FormEvent } from 'react';
import { UPLOAD_CHANGES, type UploadChangesMessage } from '@/src/shell/messages';
import { createGroup, displayNames, joinGroup, myGroups, saveDisplayName, type GroupWithInvite } from '@/src/shell/sharing/groups';
import { signInWithDiscord, supabase } from '@/src/shell/sharing/supabase';

// Supabase keeps the Discord username of a Discord sign-in as full_name.
const discordUsername = (user: User): string | undefined => user.user_metadata.full_name;

// Undefined until the stored session is read.
function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null>();
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}

// A tab on the page's edge opens the account, and the groups whose members share
// their games. onChange runs on signing in and when the user's groups change.
export function FriendsDrawer({ onChange }: { onChange: () => void }) {
  const session = useSession();
  const [open, setOpen] = useState(false);
  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    const message: UploadChangesMessage = { type: UPLOAD_CHANGES };
    browser.runtime.sendMessage(message);
  }, [userId]);
  if (session === undefined) return null;
  return (
    <>
      <button type="button" className="friends-tab" aria-expanded={open} onClick={() => setOpen(!open)}>
        Friends
      </button>
      {open && (
        <aside className="friends-drawer">
          <header>
            <h2>Friends</h2>
            <span className="muted">{session ? `Signed in as ${discordUsername(session.user) ?? session.user.email}` : 'Signed out'}</span>
            <button type="button" className="icon-button" aria-label="Close" onClick={() => setOpen(false)}>
              ×
            </button>
          </header>
          {session ? <Account user={session.user} onChange={onChange} /> : <SignIn onSignIn={onChange} />}
        </aside>
      )}
    </>
  );
}

function SignIn({ onSignIn }: { onSignIn: () => void }) {
  const [message, setMessage] = useState<string | null>(null);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage(null);
    signInWithDiscord().then(onSignIn, (error: Error) => setMessage(error.message));
  };
  return (
    <form className="friends-form" onSubmit={submit}>
      <button type="submit">Sign in with Discord</button>
      {message && <span className="muted">{message}</span>}
    </form>
  );
}

interface Sharing {
  groups: GroupWithInvite[];
  names: Map<string, string>;
}

function Account({ user, onChange }: { user: User; onChange: () => void }) {
  const [sharing, setSharing] = useState<Sharing | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const reload = () =>
    Promise.all([myGroups(), displayNames()]).then(
      ([groups, names]) => setSharing({ groups, names }),
      (error: Error) => setMessage(error.message),
    );
  // Groups show each member by Discord username. Accounts made by email, before
  // sign-in moved to Discord, keep the name they set.
  useEffect(() => {
    const username = discordUsername(user);
    (username ? saveDisplayName(user.id, username) : Promise.resolve()).then(reload, (error: Error) => setMessage(error.message));
  }, []);

  const run = (action: Promise<void>) => {
    setMessage(null);
    action.then(
      () => {
        reload();
        onChange();
      },
      (error: Error) => setMessage(error.message),
    );
  };
  if (!sharing) return <p className="muted">{message ?? 'Reading your groups...'}</p>;
  const nameOf = (id: string) => sharing.names.get(id) ?? 'Unnamed';

  return (
    <>
      {sharing.groups.length > 0 && (
        <ul className="groups">
          {sharing.groups.map((group) => (
            <li key={group.id}>
              <strong>{group.name}</strong>
              <span className="muted">Invite code</span>
              <code>{group.inviteCode}</code>
              <span className="muted">{group.memberIds.map(nameOf).join(', ')}</span>
            </li>
          ))}
        </ul>
      )}
      <TextForm label="New group" action="Create" onSubmit={(name) => run(createGroup(name))} />
      <TextForm label="Invite code" action="Join" onSubmit={(code) => run(joinGroup(code))} />
      {message && <p className="muted">{message}</p>}
      <button type="button" className="link" onClick={() => supabase.auth.signOut()}>
        Sign out
      </button>
    </>
  );
}

function TextForm({ label, action, onSubmit }: { label: string; action: string; onSubmit: (value: string) => void }) {
  const [value, setValue] = useState('');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(value.trim());
    setValue('');
  };
  return (
    <form className="friends-form" onSubmit={submit}>
      <label className="filter">
        <span className="muted">{label}</span>
        <input value={value} required onChange={(event) => setValue(event.target.value)} />
      </label>
      <button type="submit">{action}</button>
    </form>
  );
}
