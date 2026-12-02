# React + Supabase Authentication with Google OAuth, Password Recovery & Cloudflare Turnstile

A complete authentication system built with **React (Vite)** and **plain CSS** featuring **Email/Password Sign In & Sign Up**, **Show/Hide Password Toggle**, **Forgot Password & Recovery**, **Google OAuth 2.0**, **Cloudflare Turnstile** human verification, **Custom Gmail SMTP**, and automatic user profile syncing into a **Supabase PostgreSQL** database protected by **Row Level Security (RLS)**.

---

## Features

- **Sign In & Sign Up Toggle:** Register new accounts or sign in with email and password.
- **Show / Hide Password Toggle:** Accessible eye-icon toggle on password inputs so users can inspect typed passwords.
- **Forgot Password & Recovery Flow:** Sends password reset links via `resetPasswordForEmail`, listens for Supabase's `PASSWORD_RECOVERY` auth event, and renders a **Set New Password** screen (`updateUser`).
- **Google OAuth 2.0 & Identity Linking:** One-click sign-in with Google profile metadata (`full_name`, `avatar_url`, `email`), plus support for linking a password to an existing Google account.
- **Cloudflare Turnstile Protection:** Blocks form, reset, and OAuth submissions until human verification succeeds, with automatic single-use token resets on errors or tab switches.
- **Automatic PostgreSQL Profile Sync:** A database trigger automatically inserts or updates user details in `public.profiles` upon registration and every subsequent login.
- **Row Level Security (RLS):** Ensures authenticated users can only view, insert, and update their own profile record.

---

## Project Structure

```text
react-supabase-turnstile-auth/
├── public/
├── src/
│   ├── App.css             # Responsive authentication, password toggle & home page styles
│   ├── App.jsx             # Auth tabs, password recovery, Turnstile, OAuth & RLS profile view
│   ├── main.jsx            # React entry point
│   └── supabaseClient.js   # Supabase client initialization
├── .env                    # Local environment variables (ignored by Git)
├── .env.example            # Template of required environment variables
├── .gitignore
├── index.html
└── package.json
```

---

## Step 1: Local Project Setup

### 1. Clone and Install Dependencies
```bash
git clone [https://github.com/danu-codes/react-supabase-turnstile-auth.git](https://github.com/danu-codes/react-supabase-turnstile-auth.git)
cd react-supabase-turnstile-auth
npm install
```

*(If starting from scratch, install the two required packages:)*
```bash
npm install @supabase/supabase-js @marsidev/react-turnstile
```

### 2. Configure Environment Variables
Create a `.env` file in the project root and add your keys:

```env
VITE_SUPABASE_URL=[https://your-project-id.supabase.co](https://your-project-id.supabase.co)
VITE_SUPABASE_ANON_KEY=your-supabase-anon-public-key
VITE_TURNSTILE_SITE_KEY=your-cloudflare-turnstile-sitekey
```

#### Where to Find Your Supabase Keys
1. Open your project in the [Supabase Dashboard](https://supabase.com/dashboard).
2. Go to **Project Settings** (gear icon) → **API**.
3. Copy **Project URL** into `VITE_SUPABASE_URL`.
4. Copy the **`anon` `public`** key into `VITE_SUPABASE_ANON_KEY`. *(Never use the `service_role` secret key in frontend code.)*

#### Cloudflare Turnstile Keys (Real vs. Dummy Testing)
- **Production / Clean UI (No testing banner):** Log into [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Turnstile** → **Add widget**, add `localhost` (and your live domain) under **Hostname Management**, select **Managed**, and copy your real **Sitekey** and **Secret Key**.
- **Automated Testing / Local Dummy Keys:** Using dummy keys displays a *"For testing only. If seen, report to site owner."* banner:

| Behavior | `VITE_TURNSTILE_SITE_KEY` | Dummy Secret Key (Supabase) |
| :--- | :--- | :--- |
| **Forces Interactive Checkbox** | `3x00000000000000000000FF` | `1x0000000000000000000000000000000AA` |
| **Always Passes (Auto)** | `1x00000000000000000000AA` | `1x0000000000000000000000000000000AA` |
| **Always Fails (Error Testing)** | `2x00000000000000000000AB` | `1x0000000000000000000000000000000AA` |

---

## Step 2: Supabase Database & RLS Setup

1. In your Supabase Dashboard, go to **SQL Editor** → **+ New query**.
2. Paste and run the following SQL script to create `public.profiles`, enable RLS policies, and attach the login trigger to `auth.users`:

```sql
-- 1. Create public.profiles table linked to auth.users
create table public.profiles (
  id uuid not null references auth.users (id) on delete cascade primary key,
  email text,
  full_name text,
  avatar_url text,
  provider text,
  last_login_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 2. Enable Row Level Security
alter table public.profiles enable row level security;

-- 3. RLS Policies (users can only access their own row)
create policy "Users can view own profile"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 4. Trigger function to sync user details on signup and every login
create or replace function public.handle_user_login()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (
    id, email, full_name, avatar_url, provider, last_login_at, updated_at
  )
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url',
    coalesce(new.raw_app_meta_data ->> 'provider', 'email'),
    now(),
    now()
  )
  on conflict (id) do update set
    email = excluded.email,
    full_name = coalesce(excluded.full_name, public.profiles.full_name),
    avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
    provider = excluded.provider,
    last_login_at = now(),
    updated_at = now();

  return new;
end;
$$;

-- 5. Attach trigger to auth.users
drop trigger if exists on_auth_user_login on auth.users;
create trigger on_auth_user_login
  after insert or update of last_sign_in_at on auth.users
  for each row
  execute function public.handle_user_login();
```

---

## Step 3: Google Cloud OAuth 2.0 Setup

1. In Supabase, go to **Authentication** → **Sign In / Providers** → **Google** and copy the **Callback URL**:
   ```text
   https://<your-project-id>.supabase.co/auth/v1/callback
   ```
2. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
3. Search for **Google Auth Platform** (or **OAuth consent screen**) and click **Get Started**:
   - Set **Audience** to **External** and enter your support/contact email.
   - Go to **Audience** → **Test users** → **+ Add users**, and add the Gmail address(es) you will use to test while the app is in **Testing** mode.
4. Go to **Clients** → **+ Create client** → select **Web application**:
   - **Authorized JavaScript origins:**
     ```text
     http://localhost:5173
     ```
   - **Authorized redirect URIs:**
     ```text
     https://<your-project-id>.supabase.co/auth/v1/callback
     ```
5. Click **Create** and copy the **Client ID** and **Client Secret**.

---

## Step 4: Supabase Auth & Turnstile Configuration

1. **Enable Google Login:**
   - Return to Supabase **Authentication** → **Sign In / Providers** → **Google**.
   - Toggle **Enable Sign in with Google** to **ON**, paste your **Client ID** and **Client Secret**, and click **Save**.
2. **Allow Localhost Redirects:**
   - Go to **Authentication** → **URL Configuration**.
   - Set **Site URL** to `http://localhost:5173`.
   - Add `http://localhost:5173/**` under **Redirect URLs** and click **Save**.
3. **Instant Email Sign-Up (Optional for Local Testing):**
   - Go to **Authentication** → **Sign In / Providers** → **User Signups** (at the top of the page).
   - Toggle **Confirm email** to **OFF** and click **Save** so newly registered accounts sign in immediately without email link verification.
4. **Enable Cloudflare Turnstile Protection:**
   - Go to **Authentication** → **Bot and Abuse Protection**.
   - Toggle **Enable CAPTCHA protection** to **ON**, select **Cloudflare Turnstile**, paste your Cloudflare **Secret Key**, and click **Save**.

---

## Step 5: Custom Gmail SMTP Setup (For Password Reset Emails)

Supabase's default built-in mailer is capped at **2 emails per hour**. Configure Gmail Custom SMTP so **Forgot Password** links send reliably:

1. **Generate a Google App Password:**
   - Open [myaccount.google.com/security](https://myaccount.google.com/security) and ensure **2-Step Verification** is turned **ON**.
   - Search for **App passwords** in your Google Account, create one named `Supabase`, and copy the 16-character password.
2. **Configure SMTP in Supabase:**
   - Go to **Project Settings** → **Authentication** → **SMTP Settings** and toggle **Enable Custom SMTP** to **ON**:
     - **Sender email address:** `yourname@gmail.com`
     - **Sender name:** `React Auth Practice`
     - **Host:** `smtp.gmail.com`
     - **Port number:** `465` *(use `587` if port `465` times out)*
     - **Username:** `yourname@gmail.com` *(must be your full Gmail address)*
     - **Password:** Your 16-character Google App Password *(with all spaces removed)*
   - Click **Save**.
3. **Increase Rate Limits:**
   - Go to **Authentication** → **Rate Limits**, raise **Rate limit for sending emails** from `2` to `30`, and click **Save**.

---

## Step 6: Run & Test Locally

```bash
npm run dev
```

Open `http://localhost:5173` in your browser:
1. Complete the **Verify you are human** Cloudflare Turnstile check.
2. Register via **Sign Up**, sign in with **Email**, use **Forgot password?** to test recovery emails, or click **Continue with Google**.
3. **Note on Google + Email Login:** Signing in with Google creates an OAuth-only account without a password. To sign in with that same Gmail address using the normal email/password fields, link a password by registering with that Gmail on the **Sign Up** tab or using **Forgot password?**.
4. Confirm the **Login Successfully!** Home screen renders your profile data from `public.profiles`.

---

## Step 7: Production Deployment (Vercel / Netlify / Cloudflare Pages)

1. Push your repository to GitHub (ensure `.env` is listed in `.gitignore`).
2. Import the repository into your hosting provider and add all three environment variables in the host's dashboard:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_TURNSTILE_SITE_KEY`
3. After deployment, add your live domain (e.g., `https://your-app.vercel.app`) to:
   - **Supabase** → **Authentication** → **URL Configuration** (`https://your-app.vercel.app/**` under Redirect URLs).
   - **Google Cloud Console** → **Google Auth Platform** → **Clients** → **Authorized JavaScript origins** (`https://your-app.vercel.app`).
   - **Cloudflare Dashboard** → **Turnstile** → **Hostname Management** (`your-app.vercel.app` and `localhost`).

---

## Troubleshooting

| Error / Warning | Cause | Solution |
| :--- | :--- | :--- |
| `[Cloudflare Turnstile] Error: 400020` | Invalid or mistyped `VITE_TURNSTILE_SITE_KEY` in `.env` | Paste an exact valid Sitekey (no extra characters or spaces) and restart `npm run dev`. |
| `"For testing only. If seen, report to site owner."` | Using Cloudflare's public dummy sitekey (`3x0000...` or `1x0000...`) | Generate a free real widget in the Cloudflare Turnstile dashboard and update `.env` and Supabase. |
| `Error 400: redirect_uri_mismatch` | Google Cloud redirect URI does not match Supabase | Set **Authorized redirect URIs** in Google Cloud to `https://<project-id>.supabase.co/auth/v1/callback`. |
| `Access blocked: App is in testing` | Gmail account is not allowlisted in Google Cloud | Add your Gmail address under **Google Auth Platform → Audience → Test users**. |
| `Invalid login credentials` on a Gmail account | Account was created via Google OAuth and has no password stored in Supabase | Link a password to that Gmail using the **Sign Up** tab or **Forgot password?** flow. |
| `email rate limit exceeded` | Exceeded Supabase's default 2 emails/hour limit | Configure Gmail Custom SMTP (Step 5) and raise **Rate limit for sending emails** in Supabase. |
| `Error sending recovery email` | Incorrect SMTP Username, Port, or App Password | Ensure **Username** is your full `@gmail.com` address, **Password** is a 16-char Google App Password without spaces, and try Port `587` if `465` fails. |
