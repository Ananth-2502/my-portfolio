# Anantharaj Shanmugam – Portfolio

Personal profile site, hosted on GitHub Pages. Plain HTML + CSS, no build step.

## Run locally

Open `index.html` in a browser, or:

```sh
python3 -m http.server 8000   # then visit http://localhost:8000
```

## Deploy to GitHub Pages

1. Create a new public repo on GitHub named **`<your-username>.github.io`**
   (this gives the URL `https://<your-username>.github.io`).
2. Push this folder:
   ```sh
   git remote add origin https://github.com/<your-username>/<your-username>.github.io.git
   git push -u origin main
   ```
3. On GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**,
   branch `main`, folder `/ (root)`. The site goes live in a minute or two.

Replace `YOUR_GITHUB_USERNAME` in `index.html` with your GitHub username.
