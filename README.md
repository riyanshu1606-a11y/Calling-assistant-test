# Calling Assistant Test Portal

A mobile-friendly 30-minute assessment for assistants.

## Included test
- 20 questions, total 100 marks.
- Q1–5: single-choice questions (4 marks each).
- Q6–10: true/false questions (2 marks each).
- Q11–15: multiple-select questions (6 marks each).
- Q16–20: short written questions (8 marks each); each also supports optional microphone recording.
- Candidates enter only their name and invitation code.
- Admin manually reviews responses and publishes a total score. No automatic answer key or automatic grading is used.

The wording and options are transcribed from the four images supplied in the conversation. Question 11's listed reward components appear to add up differently from its stated ₹1,200 total; this has intentionally not been silently changed. Please verify that item before the test.

## Deploy
1. Create a Supabase project.
2. In Supabase SQL Editor, run `supabase-setup.sql`. It creates the tables, private audio bucket, policies, and inserts the 20 questions.
3. In Supabase Authentication, create an admin user (email/password).
4. Add that admin user's UUID to `public.admins`:
   `insert into public.admins(user_id) values ('YOUR_AUTH_USER_UUID');`
5. Copy `config.js.example` to `config.js`, then add your Supabase Project URL and anon/public key.
6. Upload the project folder to Netlify (manual deploy or connect a Git repository).
7. Open the site URL with `#admin` appended to sign in as admin.

## Data retention
The SQL includes a cleanup function to delete submissions older than 3 hours. Schedule it using Supabase Cron if enabled. Audio cleanup needs the included Edge Function configured with the service-role key stored only as a server-side secret, then scheduled. Do not put the service-role key in `config.js`.

## Notes
- Microphone recording requires HTTPS (Netlify provides HTTPS) and microphone permission.
- Audio is optional for written questions; typed answer, audio, or both can be submitted.
- This project is code only; it is not deployed until you configure Supabase and publish it to Netlify.
