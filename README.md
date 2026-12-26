# Homebase: setup guide

Homebase is a shared notes, to-do and reminders app for the two of you. It installs on your Android home screens like a normal app, updates live on both phones, and sends reminder notifications even when the app is closed.

**Cost: $0.** It uses three free services:

| Piece | What it does | Service |
|---|---|---|
| Database and login | Stores your notes and keeps them private to you two | Supabase (free plan) |
| Website hosting | Serves the app to your phones | Netlify (free) |
| Notifications | Delivers reminders to your phones | ntfy (free app) |

Setup takes about 20 minutes, and you only do it once.

---

## 1. Create the database (Supabase)

1. Go to **supabase.com**, sign up (free, no card) and click **New project**. Pick any name (for example "homebase"), set a database password (save it somewhere), and choose the region nearest you (for example *Central US*).
2. When the project is ready, open **SQL Editor** in the left sidebar and click **New query**.
3. Open `setup.sql` from this folder, copy all of it, paste it in and click **Run**. You should see "Success. No rows returned."

## 2. Create your two accounts

1. In Supabase go to **Authentication → Users → Add user → Create new user**.
2. Enter your email and a password and tick **Auto Confirm User**. Then do the same for your wife.
3. Lock the door: go to **Authentication → Sign In / Providers** (on some dashboards it's under **Settings**) and turn **off** "Allow new users to sign up". Now nobody else can create an account.

## 3. Put the app online (Netlify Drop)

1. Go to **app.netlify.com/drop** and sign up for a free account.
2. Drag this whole **homebase** folder onto the page.
3. Netlify gives you an address like `https://cheerful-otter-123.netlify.app`. You can rename it under **Site configuration → Change site name** (for example `smith-homebase.netlify.app`).

*Alternatives:* GitHub Pages or Cloudflare Pages work the same way. Any host works as long as the address starts with **https**.

## 4. Set up your phone

1. Open your Netlify address in **Chrome** on your phone.
2. The app asks for two values. Find them in Supabase under **Project Settings → API** (on newer dashboards, **API Keys**):
   - **Project URL**, like `https://abcd1234.supabase.co`
   - **anon public** key (newer projects call it the **publishable** key). Either one works. Do **not** use the `service_role` or secret key.
3. Sign in with the account you created, then type your first name.
4. **Turn on notifications:** the app shows a code. Install **ntfy** from the Play Store, open it, tap **+**, paste the code as the topic and tap **Subscribe**. Back in Homebase, tap **Send test**. You should get a notification within a few seconds.
5. **Install it:** in Chrome tap **⋮ → Add to Home screen** (or **Install app**). From now on, open it from your home screen.

## 5. Set up your wife's phone

1. In Homebase tap your initial (top right) → **Copy setup link**, and text it to her.
2. She opens the link in Chrome. It fills in the project details automatically, so she just signs in, enters her name and does the ntfy step (4.4 above).
3. She adds it to her home screen (step 4.5).

Once she has signed in, the reminder options show **Me / (her name) / Both**.

---

## Using it

- **Quick add:** type in the box at the top of Home and hit the arrow. Switch between **Note** and **To-do** under the box.
- **With a reminder:** type, then tap the **bell** instead of the arrow. Pick a time (or a quick chip like *Tomorrow 9 AM*), who to remind, and whether it repeats.
- **+ button:** makes a full note. On the Reminders tab it makes a standalone reminder (for example "Take trash cans to curb", weekly, for both of you).
- **Dashboard:** shows reminders coming up this week, open to-dos (tap the box to check one off), pinned notes and recent notes. Your notes have your initial and hers have hers.
- **Notes tab:** search, plus filters for notes, to-dos and #tags.
- Tap anything to edit or delete it. Changes show up on the other phone right away.
- **Home-screen shortcuts:** long-press the app icon for *New note* and *New reminder*.

## Good to know

- **Reminder timing:** reminders are checked every minute, so they arrive within about a minute of the time you set.
- **Free plan pause:** Supabase pauses free projects after **7 days with no activity**. Daily use keeps it awake. If you both stop using it for a week (a vacation, say), log in to supabase.com and click **Restore project**. Your data is kept.
- **Private code:** your ntfy code works like a private mailbox address, so don't share it. If it ever leaks, ask Claude (or edit the `profiles` table in Supabase) to give you a new one, then re-subscribe in ntfy.
- **Notifications late or missing?** In ntfy, open your subscription's settings and turn on **Instant delivery**. In Android settings, set ntfy's battery use to **Unrestricted**.
- **Updating the app:** drag the folder onto your Netlify site's **Deploys** page again.

## Troubleshooting reminders

In Supabase → SQL Editor, run:

```sql
-- Is the every-minute job running?
select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;

-- Did ntfy accept the last notifications? (status 200 = yes)
select status_code, content, created from net._http_response order by created desc limit 5;
```

## Files

| File | Purpose |
|---|---|
| `index.html`, `app.js`, `styles.css` | The app |
| `config.js` | Optional place to hard-code your Supabase URL and key |
| `manifest.webmanifest`, `sw.js`, `icons/` | Make it installable and quick to open |
| `setup.sql` | One-time database setup, including the reminder sender |
