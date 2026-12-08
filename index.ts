import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
Deno.serve(async (req) => {
  const auth = req.headers.get('Authorization');
  const expected = `Bearer ${Deno.env.get('CLEANUP_SECRET')}`;
  if (!auth || auth !== expected) return new Response('Unauthorized', { status: 401 });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const cutoff = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
  // Read Storage object metadata using the storage schema, then remove through Storage API.
  const { data: objects, error } = await supabase.schema('storage').from('objects').select('name').eq('bucket_id', 'test-audio').lt('created_at', cutoff).limit(1000);
  if (error) return new Response(error.message, { status: 500 });
  const names = (objects || []).map((x: {name:string}) => x.name);
  if (names.length) {
    const { error: removeError } = await supabase.storage.from('test-audio').remove(names);
    if (removeError) return new Response(removeError.message, { status: 500 });
  }
  const { error: cleanupError } = await supabase.rpc('cleanup_expired_submissions');
  if (cleanupError) return new Response(cleanupError.message, { status: 500 });
  return Response.json({ removedAudioFiles: names.length, cutoff });
});
