# React + Supabase Authentication with Google OAuth & Cloudflare Turnstile

A complete authentication system built with **React (Vite)** and **plain CSS** featuring **Email/Password Sign In & Sign Up**, **Google OAuth 2.0**, **Cloudflare Turnstile** human verification, and automatic user profile syncing into a **Supabase PostgreSQL** database protected by **Row Level Security (RLS)**.

---

## Features

- **Sign In & Sign Up Toggle:** Register new accounts or sign in with email and password.
- **Google OAuth 2.0:** One-click sign-in with Google account profile metadata (`full_name`, `avatar_url`, `email`).
- **Cloudflare Turnstile Protection:** Blocks form and OAuth submission until human verification succeeds, with automatic single-use token resets on errors or tab switches.
- **Automatic PostgreSQL Profile Sync:** A database trigger automatically inserts or updates user details in `public.profiles` upon registration and every subsequent login.
- **Row Level Security (RLS):** Ensures authenticated users can only view, insert, and update their own profile record.

---

## Project Structure

```text
react-supabase-turnstile-auth/
├── public/
├── src/
│   ├── App.css             # Responsive authentication & home page styles
│   ├── App.jsx             # Auth tabs, Turnstile widget, OAuth & RLS profile view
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
VITE_TURNSTILE_SITE_KEY=3x00000000000000000000FF
```

#### Where to Find Your Supabase Keys
1. Open your project in the [Supabase Dashboard](https://supabase.com/dashboard).
2. Go to **Project Settings** (gear icon) → **API**.
3. Copy **Project URL** into `VITE_SUPABASE_URL`.
4. Copy the **`anon` `public`** key into `VITE_SUPABASE_ANON_KEY`. *(Never use the `service_role` secret key in frontend code.)*

#### Cloudflare Turnstile Dummy Sitekeys (For Localhost Testing)
| Behavior | `VITE_TURNSTILE_SITE_KEY` |
| :--- | :--- |
| **Forces Interactive Checkbox** | `3x00000000000000000000FF` |
| **Always Passes (Auto)** | `1x00000000000000000000AA` |
| **Always Fails (Error Testing)** | `2x00000000000000000000AB` |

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
   - Toggle **Enable CAPTCHA protection** to **ON**, select **Cloudflare Turnstile**, and paste Cloudflare's dummy secret key:
     ```text
     1x0000000000000000000000000000000AA
     ```
   - Click **Save**.

---

## Step 5: Run the App Locally

```bash
npm run dev
```

Open `http://localhost:5173` in your browser:
1. Complete the **Verify you are human** Cloudflare checkbox.
2. Register via **Sign Up**, sign in with **Email**, or click **Continue with Google**.
3. Confirm the **Login Successfully!** Home screen renders your profile data from `public.profiles`.

---

## Step 6: Production Deployment (Vercel / Netlify / Cloudflare Pages)

1. Push your repository to GitHub (ensure `.env` is listed in `.gitignore`).
2. Import the repository into your hosting provider and add all three environment variables in the host's dashboard:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_TURNSTILE_SITE_KEY` (replace with a real Sitekey from the Cloudflare Turnstile dashboard)
3. After deployment, add your live domain (e.g., `https://your-app.vercel.app`) to:
   - **Supabase** → **Authentication** → **URL Configuration** (`https://your-app.vercel.app/**` under Redirect URLs) and update **Bot and Abuse Protection** with your real Cloudflare Secret Key.
   - **Google Cloud Console** → **Google Auth Platform** → **Clients** → **Authorized JavaScript origins** (`https://your-app.vercel.app`).
   - **Cloudflare Dashboard** → **Turnstile** → **Hostname Management** (`your-app.vercel.app` and `localhost`).

---

## Troubleshooting

| Error | Cause | Solution |
| :--- | :--- | :--- |
| `[Cloudflare Turnstile] Error: 400020` | Invalid or mistyped `VITE_TURNSTILE_SITE_KEY` in `.env` | Use an exact 24-character key (`3x00000000000000000000FF` or `1x00000000000000000000AA`) and restart `npm run dev`. |
| `Error 400: redirect_uri_mismatch` | Google Cloud redirect URI does not match Supabase | Set **Authorized redirect URIs** in Google Cloud to `https://<project-id>.supabase.co/auth/v1/callback`. |
| `Access blocked: App is in testing` | Gmail account is not allowlisted in Google Cloud | Add your Gmail address under **Google Auth Platform → Audience → Test users**. |
| `captcha verification process failed` | Mismatch between frontend sitekey and Supabase secret key | Ensure both use Cloudflare dummy test keys locally, or matching real keys in production. |
