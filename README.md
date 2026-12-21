# 2027 Ledger

A personal app for planning and tracking the year: a Wheel of life areas with goals, 1–10 Scales moved by milestones, a Calendar of projected milestones, Moments (photos of milestones hit) and a Sunday weekly review.

- Installs on iPhone from Safari (Share → Add to Home Screen). No App Store.
- Works offline; syncs when online.
- **No personal data lives in this repository.** Everything is stored in the owner's Google Drive, in a folder called `2027 Ledger`, through a small Google Apps Script (`apps-script/Code.gs`) that runs in the owner's own Google account and only answers requests that carry the owner's secret key.

## One-time setup (about 10 minutes)

### 1. Google Drive storage
1. Go to <https://script.google.com> and click **New project**. Rename it `2027 Ledger`.
2. Delete everything in `Code.gs` and paste in the contents of [`apps-script/Code.gs`](apps-script/Code.gs).
3. Optional, for starter data: click **+** next to Files → **Script**, name it `Seed`, and paste in your private `Seed.gs` file.
4. In the toolbar, pick the function **setup** and press **Run**. Google asks for permission: choose your account → **Advanced** → **Go to 2027 Ledger (unsafe)** → **Allow**. (It says "unsafe" only because you wrote the script yourself and Google hasn't reviewed it.)
5. Open **Execution log** at the bottom and copy the **secret key** it printed.
6. Click **Deploy → New deployment** → gear icon → **Web app**. Set **Execute as: Me** and **Who has access: Anyone**. Click **Deploy** and copy the **Web app URL** (ends in `/exec`).
   "Anyone" is needed so the phone can reach it without a Google sign-in; requests without your secret key are refused.

### 2. iPhone
1. Open <https://jbaparicio.github.io/ledger-2027/> in **Safari**.
2. Tap **Share → Add to Home Screen → Add**.
3. Open the app from the Home Screen, tap the **gear** on the Wheel screen, paste the **Web app URL** and **secret key**, tap **Connect and sync**.
4. In **Review**, tap **Add a Sunday 19:00 reminder** to put the weekly review in your calendar.

Do step 3 once on every device you use (iPhone, laptop).

## Updating the app
Edit the files and push to `main`; GitHub Pages republishes in about a minute. If you change `Code.gs`, use **Deploy → Manage deployments → Edit → New version** so the URL stays the same.
