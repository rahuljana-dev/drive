# Drive

A small Google Drive–style app for one person. Files are stored in your own
[Backblaze B2](https://www.backblaze.com/cloud-storage) bucket, file names and folders
live in a free [Neon](https://neon.tech) Postgres database, and one admin password
keeps everyone else out.

You get folders, drag and drop upload, preview, share links, zip download, trash, stars and search.

Built with Next.js 16, React 19, Tailwind and shadcn/ui.

## Before you start

You need three things, all free to start:

1. **Node.js 20 or newer** – check with `node -v`. Get it at [nodejs.org](https://nodejs.org).
2. **A Backblaze B2 account** – [sign up](https://www.backblaze.com/sign-up/cloud-storage).
3. **A Neon account** – [sign up](https://neon.tech).

## Set it up (about 10 minutes)

### 1. Download the code

```bash
git clone https://github.com/rahuljana-dev/drive.git
cd drive
npm install
```

### 2. Make a B2 bucket

1. In B2, go to **Buckets → Create a Bucket**. Name it anything. Keep it **Private**.
2. Open the bucket and note its **Endpoint**, like `s3.us-west-004.backblazeb2.com`.
   The `us-west-004` part is your region.
3. Go to **Application Keys → Add a New Application Key**. Allow access to your bucket
   only, with **Read and Write**. Copy the **keyID** and **applicationKey** now,
   B2 shows the key only once.

### 3. Make a Neon database

1. In Neon, create a project.
2. On the project page click **Connect** and copy the connection string.
   It starts with `postgresql://`.

The app creates its own tables the first time it runs. You do not need to run any SQL.

### 4. Fill in your settings

```bash
cp .env.example .env.local
```

Open `.env.local` and fill in each line:

| Name | What to put |
|---|---|
| `B2_KEY_ID` | the keyID from step 2 |
| `B2_APP_KEY` | the applicationKey from step 2 |
| `B2_BUCKET` | your bucket name |
| `B2_ENDPOINT` | `https://` + the endpoint, e.g. `https://s3.us-west-004.backblazeb2.com` |
| `B2_REGION` | the region, e.g. `us-west-004` |
| `DATABASE_URL` | the Neon connection string from step 3 |
| `ADMIN_PASSWORD` | a long password you make up |

`.env.local` is private. It is ignored by git, so it never gets uploaded to GitHub.

### 5. Allow uploads from your browser

Files go from your browser straight to B2 (so big files work). B2 needs to be told
that your site is allowed to do that. Run this once:

```bash
npm run setup:b2
```

If it says you are not allowed to change bucket settings, make a new key with
that permission, or add a CORS rule by hand in the B2 website (allow `PUT`
from `http://localhost:3000` and from your live address, with all headers).

### 6. Run it

```bash
npm run dev
```

Open <http://localhost:3000> and sign in with your `ADMIN_PASSWORD`.

## Change the password

Edit `ADMIN_PASSWORD` in `.env.local` and restart the server. Everyone who was
signed in is signed out. On a live site, change the variable in your host's
settings and redeploy.

## Put it on the internet (Vercel)

1. Put the code in your own GitHub repo (use **Fork** on [github.com/rahuljana-dev/drive](https://github.com/rahuljana-dev/drive), or push your clone to a new repo).
2. On [vercel.com](https://vercel.com), click **Add New → Project** and pick the repo.
3. Under **Environment Variables**, add the same seven names and values from `.env.local`.
4. Click **Deploy**.
5. Tell B2 about your live address (from your computer, with your `.env.local` in place):

   ```bash
   npm run setup:b2 -- https://your-app.vercel.app
   ```

   If you use your own domain, run it again with that address too, for example
   `npm run setup:b2 -- https://drive.example.com https://your-app.vercel.app`.
   Each run replaces the list, so put every address in one command.

Use the production address. Vercel's long preview addresses can be locked behind a Vercel login.

## Good to know

- **One user.** Anyone without the password sees only the sign-in page. There is no sign-up.
- **Deleting is real.** "Delete forever" removes the file from B2 including all old versions.
- **Share links** are signed B2 links that stop working after 7 days. Anyone who has the link can open the file.
- **Bucket history.** B2 keeps old versions of overwritten files unless you set the
  bucket's lifecycle to "Keep only the last version". The app deletes the old
  versions when it replaces or deletes a file.
- **Guessing the password** is slowed down (one second per wrong try) but not blocked.
  Use a long password.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | start the app on your computer |
| `npm run build` then `npm start` | run the production version |
| `npm run setup:b2 -- <address>` | allow uploads from a site address |
| `npm run lint` | check the code |

## Something wrong?

- **"Wrong password"** – check `ADMIN_PASSWORD` in `.env.local`, then restart `npm run dev`.
- **"ADMIN_PASSWORD is not set"** – the variable is missing where the app runs (add it on Vercel too).
- **Upload fails right away in the browser** – step 5 (CORS) was skipped or the address is not in the list.
- **Upload fails with a 403** – the B2 key does not have write access to that bucket.
- **Pages show database errors** – check `DATABASE_URL`; it must be a Neon connection string.
