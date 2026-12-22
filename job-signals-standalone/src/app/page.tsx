import { redirect } from 'next/navigation';
import { getAuthedProfile } from '@/lib/supabase/server';

export default async function HomePage() {
  const auth = await getAuthedProfile();
  redirect(auth ? '/dashboard' : '/login');
}
