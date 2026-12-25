import type { Session } from '@supabase/supabase-js';
import { useEffect, useState, type FormEvent } from 'react';
import { UPLOAD_CHANGES, type UploadChangesMessage } from '@/src/shell/messages';
import { createGroup, displayNames, joinGroup, myGroups, saveDisplayName, type GroupWithInvite } from '@/src/shell/sharing/groups';
import { signInWithDiscord, supabase } from '@/src/shell/sharing/supabase';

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
            <span className="muted">{session ? `Signed in as ${session.user.email}` : 'Signed out'}</span>
            <button type="button" className="icon-button" aria-label="Close" onClick={() => setOpen(false)}>
              ×
            </button>
          </header>
          {session ? <Account userId={session.user.id} onChange={onChange} /> : <SignIn onSignIn={onChange} />}
        </aside>
      )}
    </>
  );
}

function SignIn({ onSignIn }: { onSignIn: () => void }) {
  const [message, setMessage] = useState<string | null>(null);
  const submitDiscord = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage(null);
    signInWithDiscord().then(onSignIn, (error: Error) => setMessage(error.message));
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const credentials = { email: String(form.get('email')), password: String(form.get('password')) };
    const creatingAccount = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('name') === 'create';
    const { data, error } = creatingAccount
      ? await supabase.auth.signUp(credentials)
      : await supabase.auth.signInWithPassword(credentials);
    if (error) setMessage(error.message);
    else if (data.session) onSignIn();
    else setMessage('Confirm the address from the email Supabase sent, then sign in.');
  };
  return (
    <>
      <form className="friends-form" onSubmit={submitDiscord}>
        <button type="submit">Sign in with Discord</button>
      </form>
      <form className="friends-form" onSubmit={submit}>
        <label className="filter">
          <span className="muted">Email</span>
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label className="filter">
          <span className="muted">Password</span>
          <input name="password" type="password" autoComplete="current-password" minLength={6} required />
        </label>
        <button type="submit" name="sign-in">
          Sign in
        </button>
        <button type="submit" name="create">
          Create account
        </button>
        {message && <span className="muted">{message}</span>}
      </form>
    </>
  );
}

interface Sharing {
  groups: GroupWithInvite[];
  names: Map<string, string>;
}

function Account({ userId, onChange }: { userId: string; onChange: () => void }) {
  const [sharing, setSharing] = useState<Sharing | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const reload = () =>
    Promise.all([myGroups(), displayNames()]).then(
      ([groups, names]) => setSharing({ groups, names }),
      (error: Error) => setMessage(error.message),
    );
  useEffect(() => {
    reload();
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
      {sharing.names.has(userId) ? (
        <p>
          <span className="muted">Your name in groups:</span> {nameOf(userId)}
        </p>
      ) : (
        <TextForm label="Your name in groups" action="Save" onSubmit={(name) => run(saveDisplayName(userId, name))} />
      )}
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
