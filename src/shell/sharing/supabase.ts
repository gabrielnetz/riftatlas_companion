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
  auth: { storage: sessionStore, detectSessionInUrl: false },
});

// Supabase reports a failed request in its result; this turns it into a rejection.
export function dataOf<Data>(result: { data: Data | null; error: { message: string } | null }): Data {
  if (result.error) throw new Error(result.error.message);
  return result.data as Data;
}
