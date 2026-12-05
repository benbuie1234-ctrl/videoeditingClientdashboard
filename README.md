# Damien May — Content Hub

A small website for making Damien's videos, with two pages:

- **Damien's page** (`/client`): approve videos or ask for changes, get the final video, copy the caption, mark it posted, drop ideas, and see the posting calendar.
- **Production Desk** (`/production`), for Ben and the videographer: a to-do list for each person, a board with one column per stage, deadlines, a calendar, and a card editor that saves as you type.

Each video moves through six stages. The app works out whose turn it is from the stage.

| Stage | Whose turn |
| --- | --- |
| 💡 Idea | Ben (plan it) |
| 🎥 To shoot | Videographer |
| ✂️ Editing | Ben |
| 👀 In review | Damien |
| ✅ Ready to post | Damien |
| 📤 Posted | — |

It runs on Cloudflare: a Worker plus a D1 database, with Cloudflare Access for sign-in. People sign in with their email address and a one-time code, so there are no passwords. Video files stay in Google Drive or Dropbox; the app only stores the links.

## Try it on your computer

```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run db:seed:local
npm run dev
```

Open http://127.0.0.1:8787. A yellow **Test mode** bar lets you switch between Ben, Videographer and Damien. Test mode only works on your own computer, never on the live site.

To run the checks, run `npm run dev` in one terminal, then `npm test` in another. The tests change the local data; run `npm run db:seed:local` afterwards to reset it.

## Put it online (one-time setup)

1. **Create the database.** In the Cloudflare dashboard, go to **Storage & Databases → D1 → Create** and name it `damien-content-hub`. Copy its **Database ID** into `database_id` in `wrangler.jsonc`, then commit and push.
2. **Connect this GitHub repo.** Go to **Workers & Pages → Create → Import a repository** and pick this repo. Set the deploy command to `npm run deploy`, which sets up the database tables and then publishes.
3. **Turn on sign-in.** Open the Worker's **Settings → Domains & Routes**, and on the `workers.dev` row choose **Enable Cloudflare Access**. Open the Access application it creates (Zero Trust → Access → Applications), edit its policy to allow only the three email addresses, and copy the **Application Audience (AUD) tag**. Your team domain is under Zero Trust → Settings (for example `yourteam.cloudflareaccess.com`).
4. **Say who is who.** In the Worker's **Settings → Variables and Secrets**, add these as **Secret** values:

   | Name | Value |
   | --- | --- |
   | `EDITOR_EMAILS` | Ben's email |
   | `VIDEOGRAPHER_EMAILS` | the videographer's email |
   | `CLIENT_EMAILS` | Damien's email |
   | `ACCESS_TEAM_DOMAIN` | e.g. `yourteam.cloudflareaccess.com` |
   | `ACCESS_AUD` | the AUD tag from step 3 |

   To allow more than one person per role, separate the emails with commas.
5. Send Damien `https://<your-worker>.workers.dev/client` and the videographer `https://<your-worker>.workers.dev/production`.

The site refuses to serve anything until steps 3 and 4 are done. Anyone signed in whose email isn't on a list sees a "not on the list" message.

## How it's built

- `src/worker.js`: sign-in check (verifies the Cloudflare Access token), the rules for who can do what, and the API.
- `public/`: the pages, in plain HTML, CSS and JavaScript with no build step.
- `migrations/`: database tables.
- `test/`: checks for the permission rules and sign-in.

Damien can only add or edit his own ideas, approve, ask for changes, and mark videos as posted; the server enforces this, not just the page. Only Ben can delete videos.
