import { createClient } from '@supabase/supabase-js';

const PROJECT_URL = 'https://ficihdnmncacruppwdfr.supabase.co';
// Public by design: the database's access rules decide what each user can read and write.
const PUBLISHABLE_KEY = 'sb_publishable_3ihnNhN86hox_y1X4se5DA_9ST5AQ6w';

// Extension storage keeps one session for the dashboard and the background.
const sessionStore = {
  getItem: async (key: string): Promise<string | null> => ((await browser.storage.local.get(key))[key] as string) ?? null,
  setItem: (key: string, value: string) => browser.storage.local.set({ [key]: value }),
  removeItem: (key: string) => browser.storage.local.remove(key),
};

export const supabase = createClient(PROJECT_URL, PUBLISHABLE_KEY, {
  auth: { storage: sessionStore, detectSessionInUrl: false, flowType: 'pkce' },
});

// Discord sends the user back through Supabase to this extension's chromiumapp.org
// address, with a code that is exchanged for the session. The flow id picks this
// attempt's code verifier, in case another sign-in was started since.
export async function signInWithDiscord(): Promise<void> {
  const signIn = await supabase.auth.signInWithOAuth({
    provider: 'discord',
    options: { redirectTo: browser.identity.getRedirectURL(), skipBrowserRedirect: true },
  });
  if (signIn.error) throw signIn.error;
  const redirect = new URL((await browser.identity.launchWebAuthFlow({ url: signIn.data.url, interactive: true }))!);
  const code = redirect.searchParams.get('code');
  if (!code) throw new Error(redirect.searchParams.get('error_description') ?? 'Discord sign-in was not completed.');
  const { error } = await supabase.auth.exchangeCodeForSession(code, { flowId: signIn.data.flowId ?? undefined });
  if (error) throw error;
}

// PostgREST returns at most this many rows a request.
const PAGE_SIZE = 1000;
// Gzipped replays are about 30 KB each, twice that written in hex.
export const REPLAYS_PER_REQUEST = 25;

export type Row = Record<string, unknown>;

// Every row these users uploaded to a table, read a page at a time in the order of orderBy.
export async function uploadedRows(table: string, columns: string[], uploaders: string[], orderBy: string[]): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    let query = supabase.from(table).select<string, Row>(columns.join(', ')).in('uploader', uploaders);
    for (const column of orderBy) query = query.order(column);
    const page = dataOf(await query.range(from, from + PAGE_SIZE - 1));
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

// Supabase reports a failed request in its result; this turns it into a rejection.
export function dataOf<Data>(result: { data: Data | null; error: { message: string } | null }): Data {
  if (result.error) throw new Error(result.error.message);
  return result.data as Data;
}
