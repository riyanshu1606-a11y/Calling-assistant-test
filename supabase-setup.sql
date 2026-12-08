create extension if not exists pgcrypto;

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.admins where user_id = auth.uid()); $$;

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  position integer not null,
  type text not null check (type in ('mcq','written','voice','tf','multi')),
  question text not null,
  options jsonb not null default '[]'::jsonb,
  active boolean not null default true
);

-- Upgrade an earlier installation to the 20-question mixed-format test.
alter table public.questions drop constraint if exists questions_type_check;
alter table public.questions add constraint questions_type_check check (type in ('mcq','written','voice','tf','multi'));
alter table public.questions add column if not exists max_marks integer not null default 0;

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  candidate_name text not null,
  invitation_code text not null,
  submitted_at timestamptz not null default now(),
  auto_submitted boolean not null default false,
  marks numeric,
  result_published boolean not null default false
);
create table if not exists public.answers (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  question_id uuid not null references public.questions(id),
  answer_text text not null default '',
  audio_path text
);

alter table public.admins enable row level security;
alter table public.questions enable row level security;
alter table public.submissions enable row level security;
alter table public.answers enable row level security;

drop policy if exists "admins can view admins" on public.admins;
create policy "admins can view admins" on public.admins for select to authenticated using (public.is_admin());
drop policy if exists "anyone can read active questions" on public.questions;
create policy "anyone can read active questions" on public.questions for select to anon, authenticated using (active or public.is_admin());
drop policy if exists "admins manage questions" on public.questions;
create policy "admins manage questions" on public.questions for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "anyone can submit test" on public.submissions;
create policy "anyone can submit test" on public.submissions for insert to anon, authenticated with check (length(candidate_name) between 1 and 120 and length(invitation_code) between 1 and 120);
drop policy if exists "admins read submissions" on public.submissions;
create policy "admins read submissions" on public.submissions for select to authenticated using (public.is_admin());
drop policy if exists "admins update submissions" on public.submissions;
create policy "admins update submissions" on public.submissions for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "anyone insert answers" on public.answers;
create policy "anyone insert answers" on public.answers for insert to anon, authenticated with check (exists(select 1 from public.submissions s where s.id=submission_id));
drop policy if exists "admins read answers" on public.answers;
create policy "admins read answers" on public.answers for select to authenticated using (public.is_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('test-audio','test-audio',false,15000000,array['audio/webm','audio/mp4','audio/ogg','audio/mpeg','audio/wav'])
on conflict (id) do nothing;
drop policy if exists "assistants upload test audio" on storage.objects;
create policy "assistants upload test audio" on storage.objects for insert to anon, authenticated with check (bucket_id='test-audio');
drop policy if exists "admins read test audio" on storage.objects;
create policy "admins read test audio" on storage.objects for select to authenticated using (bucket_id='test-audio' and public.is_admin());
drop policy if exists "admins delete test audio" on storage.objects;
create policy "admins delete test audio" on storage.objects for delete to authenticated using (bucket_id='test-audio' and public.is_admin());

-- Delete expired submission records after 3 hours. Audio objects are cleaned by the optional scheduled job below.
create or replace function public.cleanup_expired_submissions()
returns void language sql security definer set search_path = public
as $$ delete from public.submissions where submitted_at < now() - interval '3 hours'; $$;

-- OPTIONAL: Enable pg_cron and pg_net in Supabase Database → Extensions before running this block.
-- Configure a Supabase Edge Function named cleanup-test-audio that uses the service-role key
-- to list/remove objects older than 3 hours from bucket `test-audio`, then call it on a schedule.
-- Do not put the service-role key in this public website.


-- Calling Assistant Test: 20 source questions (100 marks total).
-- Run this after the schema section below.


-- Calling Assistant Test: 20 questions, 100 marks.
insert into public.questions (id, position, type, question, options, max_marks, active)
values
('00000000-0000-4000-8000-000000000001', 1, 'mcq', 'App का रेफरल इनाम कितना है?', '["₹100", "₹200", "₹500", "₹1,000"]'::jsonb, 4, true),
('00000000-0000-4000-8000-000000000002', 2, 'mcq', 'टेलर टीम में 2 नए उपयोगकर्ताओं को आमंत्रित करने पर अतिरिक्त रेफरल बोनस कितना है?', '["₹300", "₹100", "₹200", "₹400"]'::jsonb, 4, true),
('00000000-0000-4000-8000-000000000003', 3, 'mcq', 'पहली बार 1 नए उपयोगकर्ता को आमंत्रित करने पर, App रेफरल, पहले रेफरल और एक रेफरल के अतिरिक्त बोनस की शर्तें पूरी होने के बाद, पहले चरण में कुल कितनी राशि के लिए आवेदन किया जा सकता है?', '["₹500", "₹600", "₹800", "₹1,400"]'::jsonb, 4, true),
('00000000-0000-4000-8000-000000000004', 4, 'mcq', 'नए उपयोगकर्ता के स्वयं 10 दिन सक्रिय रहने पर टेलर टीम कितनी अतिरिक्त राशि देती है?', '["₹100", "₹400", "₹1,000", "₹200"]'::jsonb, 4, true),
('00000000-0000-4000-8000-000000000005', 5, 'mcq', 'नए उपयोगकर्ताओं के ग्रुप में जुड़ने के बाद, नया उपयोगकर्ता ₹50 का जॉइनिंग इनाम पाने के लिए क्या करे?', '["बिना कोई कार्रवाई किए अपने-आप इनाम आने की प्रतीक्षा करे", "अपना इनवाइट कोड भेजे और सहायक की मदद से आवेदन करे", "पहले 5 नए उपयोगकर्ताओं को आमंत्रित करना अनिवार्य है", "अगले महीने तक प्रतीक्षा करे"]'::jsonb, 4, true),
('00000000-0000-4000-8000-000000000006', 6, 'tf', 'App के ₹500 रेफरल इनाम की समय-सीमा 3 दिन है। ग्राहक सहायता कर्मी को वास्तविक अंतिम समय की पुष्टि करके उपयोगकर्ता को बताना चाहिए।', '["सही", "गलत"]'::jsonb, 2, true),
('00000000-0000-4000-8000-000000000007', 7, 'tf', 'सामान्य रूप से 1 नए उपयोगकर्ता को आमंत्रित करने पर मिलने वाले कुल ₹1,200 के बारे में कहा जा सकता है कि पूरी राशि आमंत्रण वाले दिन ही बिना किसी शर्त के मिल जाएगी।', '["सही", "गलत"]'::jsonb, 2, true),
('00000000-0000-4000-8000-000000000008', 8, 'tf', 'नए उपयोगकर्ता को स्वयं 10 दिन सक्रिय रहने पर टीम की ओर से अतिरिक्त ₹200 मिलते हैं; उस नए उपयोगकर्ता के 10 दिन के टास्क पूरे करने पर आमंत्रणकर्ता को ₹400 मिलते हैं।', '["सही", "गलत"]'::jsonb, 2, true),
('00000000-0000-4000-8000-000000000009', 9, 'tf', 'यदि आमंत्रित नया उपयोगकर्ता अभी तक एक्टिवेट नहीं हुआ है, तो ग्राहक सहायता कर्मी टास्क जाँचे बिना सभी रेफरल इनाम की शर्तें पूरी मान सकता है।', '["सही", "गलत"]'::jsonb, 2, true),
('00000000-0000-4000-8000-000000000010', 10, 'tf', 'SMS सफलतापूर्वक भेजे जाने की पुष्टि न होने पर भी ग्राहक सहायता कर्मी कह सकता है: “ग्रुप का लिंक आपके SMS में भेज दिया गया है।”', '["सही", "गलत"]'::jsonb, 2, true),
('00000000-0000-4000-8000-000000000011', 11, 'multi', 'सामान्य रूप से 1 नए उपयोगकर्ता को आमंत्रित करके सभी संबंधित शर्तें पूरी करने पर मिलने वाले कुल ₹1,200 में कौन-कौन से इनाम शामिल हैं? (सभी सही विकल्प चुनें)', '["App का रेफरल इनाम ₹500", "एक रेफरल पर अतिरिक्त बोनस ₹100", "नए उपयोगकर्ता के 3 दिन के टास्क पूरे होने पर आमंत्रणकर्ता को ₹200", "पहले रेफरल पर अतिरिक्त बोनस ₹200", "नए उपयोगकर्ता के 10 दिन के टास्क पूरे होने पर आमंत्रणकर्ता को ₹400"]'::jsonb, 6, true),
('00000000-0000-4000-8000-000000000012', 12, 'multi', 'नए उपयोगकर्ता का स्वागत करते समय, उसके स्वयं के किन इनामों की जानकारी इस प्रशिक्षण के नियमों के अनुसार सही है? (सभी सही विकल्प चुनें)', '["नए उपयोगकर्ताओं के ग्रुप में जुड़कर निर्देशानुसार इनवाइट कोड भेजने पर ₹50 के लिए आवेदन कर सकता है", "7 दिन के टास्क पूरे करने पर ₹1,000 मिल सकते हैं", "10 दिन सक्रिय रहने पर टेलर टीम से अतिरिक्त ₹200 मिल सकते हैं", "केवल रजिस्टर करके, बिना टास्क किए सभी इनाम मिल सकते हैं", "₹50 का जॉइनिंग इनाम पाने के लिए 10 लोगों को आमंत्रित करना आवश्यक है"]'::jsonb, 6, true),
('00000000-0000-4000-8000-000000000013', 13, 'multi', 'उस उपयोगकर्ता से बात करते समय, जिसने नए उपयोगकर्ता को आमंत्रित किया है लेकिन नया उपयोगकर्ता एक्टिवेट नहीं हुआ है, ग्राहक सहायता कर्मी को क्या करना चाहिए? (सभी सही विकल्प चुनें)', '["पूछना कि नए उपयोगकर्ता को App चलाने या टास्क करने में कोई समस्या है या नहीं", "App रेफरल इनाम की 3 दिन की समय-सीमा याद दिलाना और वास्तविक अंतिम समय बताना", "कहना कि वह अनिश्चित समय तक प्रतीक्षा कर सकता है और इनाम पर कोई असर नहीं पड़ेगा", "ग्रुप में जुड़ने के लिए कहना, ताकि सहायक नए उपयोगकर्ता को प्रक्रिया समझा सके", "समस्या दर्ज करना और आगे संपर्क करने का समय तय करना"]'::jsonb, 6, true),
('00000000-0000-4000-8000-000000000014', 14, 'multi', 'जिस आमंत्रणकर्ता का नया उपयोगकर्ता 1 दिन सक्रिय रहा है, उसे इनामों के बारे में कौन-सी सही जानकारी देनी चाहिए? (सभी सही विकल्प चुनें)', '["1 व्यक्ति को आमंत्रित करने पर अतिरिक्त ₹100 और 2 व्यक्तियों पर अतिरिक्त ₹300", "नए उपयोगकर्ता के 3 दिन के टास्क पूरे होने पर आमंत्रणकर्ता को ₹200", "नए उपयोगकर्ता के 10 दिन के टास्क पूरे होने पर आमंत्रणकर्ता को ₹400", "हर सामान्य रेफरल पर भी पहले रेफरल वाला अतिरिक्त ₹200 बोनस मिलता है", "SMS के लिंक से ग्रुप में जुड़ने के लिए कहना, ताकि सहायक टास्क और इनामों की जाँच कर सके"]'::jsonb, 6, true),
('00000000-0000-4000-8000-000000000015', 15, 'multi', 'SMS, ग्रुप में जुड़ने और इनाम के लिए आवेदन करने के बारे में कौन-से तरीके सही हैं? (सभी सही विकल्प चुनें)', '["SMS सफलतापूर्वक भेजे जाने की पुष्टि के बाद ही कहना कि लिंक भेज दिया गया है", "SMS न मिलने पर रजिस्टर्ड मोबाइल नंबर जाँचना और दोबारा भेजने में मदद करना", "ग्रुप में जुड़ने के बाद अपना इनवाइट कोड भेजकर सहायक से टास्क की जाँच करवाना", "बाद के चरणों के ऐसे इनाम, जिनकी शर्तें अभी पूरी नहीं हुई हैं, आज ही मिल चुके बताना", "स्थिति जाने बिना यह मान लेना कि समस्या निश्चित रूप से उपयोगकर्ता की गलती से हुई है"]'::jsonb, 6, true),
('00000000-0000-4000-8000-000000000016', 16, 'written', 'सभी संबंधित शर्तें पूरी होने पर, 1 नए उपयोगकर्ता के सामान्य रेफरल और पहले रेफरल से मिलने वाले कुल इनाम अलग-अलग निकालें। पहले रेफरल के पहले चरण की राशि भी लिखें। गणना दिखाएँ।', '[]'::jsonb, 8, true),
('00000000-0000-4000-8000-000000000017', 17, 'written', 'आप एक आमंत्रणकर्ता को फोन करते हैं और पाते हैं कि उसका आमंत्रित नया उपयोगकर्ता अभी एक्टिवेट नहीं हुआ है। बातचीत का छोटा नमूना लिखें, जिसमें समस्या पूछना, इनाम की समय-सीमा याद दिलाना, अतिरिक्त रेफरल बोनस और ग्रुप में जुड़ने का निर्देश शामिल हो।', '[]'::jsonb, 8, true),
('00000000-0000-4000-8000-000000000018', 18, 'written', 'किसी आमंत्रणकर्ता का नया उपयोगकर्ता अब तक 1 दिन सक्रिय रहा है। ग्राहक सहायता कर्मी के रूप में आप उसे 3 और 10 दिन के टास्क के इनाम, सामान्य रूप से 1 नए उपयोगकर्ता को आमंत्रित करने पर मिलने वाले कुल इनाम और उन्हें पाने का तरीका कैसे समझाएँगे?', '[]'::jsonb, 8, true),
('00000000-0000-4000-8000-000000000019', 19, 'written', 'नए उपयोगकर्ता का स्वागत करते समय उसके स्वयं के कौन-से 3 इनाम बताए जाने चाहिए? प्रत्येक की शर्त और राशि लिखें। यह भी बताएँ कि ग्रुप में जुड़ने के बाद उसे मदद कैसे मिलेगी।', '[]'::jsonb, 8, true),
('00000000-0000-4000-8000-000000000020', 20, 'written', 'उपयोगकर्ता कहता है: “मुझे ग्रुप का SMS नहीं मिला है और मैंने जिस नए उपयोगकर्ता को आमंत्रित किया है, उसे टास्क करना भी नहीं आता।” आप क्या-क्या करेंगे? कौन-सी जानकारी दर्ज करेंगे और आगे संपर्क की योजना कैसे बनाएँगे?', '[]'::jsonb, 8, true)
on conflict (id) do update set
 position=excluded.position, type=excluded.type, question=excluded.question,
 options=excluded.options, max_marks=excluded.max_marks, active=excluded.active;
