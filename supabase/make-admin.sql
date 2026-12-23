-- Makes one existing user an admin. Run it in the Supabase SQL Editor.
-- Change the email first. The result must show one row; no rows means nobody
-- has signed up with that email.
update public.profiles
set role = 'admin'
where lower(email) = lower('name@example.com')
returning full_name, email, role;
