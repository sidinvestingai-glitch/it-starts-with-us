# Put It Starts With Us online

Right now It Starts With Us runs only on your computer at `http://127.0.0.1:5080`.
To play with your partner from another city, the app must run on a server with a public address.

The files in this folder are ready for that:

- `requirements.txt` installs Flask and gunicorn (the web server for hosting).
- `Procfile` tells the host how to start the app.
- The app reads `PORT` from the host, and stores its database and photos in the folder set by `BETWEEN_US_DATA_DIR` (default: `./data`).

## Option C: a quick temporary link (no account)

The file `start_online.bat` starts the app and opens a free Cloudflare Tunnel.
A public address like `https://something.trycloudflare.com` appears in the window.
Send it to your partner.

- It works only while this computer is on and the window stays open.
- The link changes every time you start it.
- Data stays on this computer in `data/`.
- `tools/cloudflared.exe` is the Cloudflare Tunnel program (version 2026.12.2).

For a link that stays up all day without your computer, use Option A or B.

## Option A: Render (easiest permanent option)

1. Put the app files in a GitHub repository, with `app.py` at the top level of the repo (or keep them in the `between-us` folder and set **Root Directory** to `between-us`). Do not upload `data/`, `tools/cloudflared.exe`, or `__pycache__/`.
2. Create a free account at https://render.com and click **New > Web Service**.
3. Connect the repository. Set:
   - **Name**: `it-starts-with-us` (the link becomes `https://it-starts-with-us.onrender.com` if free)
   - **Branch**: `main`
   - **Root Directory**: leave empty (or `between-us` if the repo holds the folder)
   - **Language**: Python 3
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `gunicorn app:app --bind 0.0.0.0:$PORT --workers 1 --threads 4`
   - **Instance Type**: Free, or Starter ($7/month) for a server that never sleeps
   - **Environment variable**: `BETWEEN_US_DATA_DIR` = `/var/data`
   - **Health Check Path** (under Advanced): `/api/health`
   - **Disk** (paid instances only): name `data`, mount path `/var/data`, size 1 GB
   The `.python-version` file makes Render use Python 3.13, the version tested here.
4. Click **Deploy Web Service** and wait for the status to say Live.
5. Open the `https://...onrender.com` link, make your room, and join from the other phone with the room code.

On the free plan, rooms, streaks, notes and photos are lost when the service sleeps or restarts. To keep them, switch the instance type to Starter and add the disk before you make your real room.

## Option B: Any server with Python 3.11+

On the server, in the `between-us` folder:

```bash
pip install -r requirements.txt
PORT=8000 BETWEEN_US_DATA_DIR=/srv/between-us/data gunicorn app:app --bind 0.0.0.0:8000 --workers 1 --threads 4
```

Use one worker only: rooms live in a local SQLite database, and the app expects one process.
Put a reverse proxy (for example Caddy or Nginx) in front for HTTPS, and keep the `data` folder on a persistent disk.

## Notes

- Keep the room code and invite link private. Anyone with the code can join an open seat.
- Uploaded photos are stored in `<data folder>/uploads` and served from random, hard-to-guess links (no sign-in).
- `start_between_us.bat` starts the app for local play on your own computer.
