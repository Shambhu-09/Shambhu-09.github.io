# How this website works

The site is built by `build.py` from the plain text files in this repository. GitHub rebuilds and
publishes it automatically every time you change something (about 2 minutes), and once a week by
itself (Mondays), which also refreshes the citation counts.

It uses the same engine as Naresh Khanal's site, with its own LiDAR design.

## First-time setup (once)
1. On GitHub (account `Shambhu-09`), create a **public** repository named **`Shambhu-09.github.io`** with a README.
2. Settings → Pages → Build and deployment → Source: **GitHub Actions**.
3. Add file → Upload files: drop in `website-1.zip` and `website-2.zip` **without unzipping them**. Commit.
4. Add file → Create new file, name it `.github/workflows/deploy.yml`, paste in `SETUP-deploy.yml`, commit.
5. Open the Actions tab and wait for the green tick. GitHub unpacks the zips and publishes the site at
   https://shambhu-09.github.io

**Later updates:** upload any zip whose name starts with `website-` (under 25 MB) the same way. Its files replace the old
ones with the same names. To delete a file, delete it on GitHub.

## Photos
- All photos are in `images/`, one folder per topic, already shrunk and with their GPS location removed.
- **Gallery page:** albums and captions are in `_data/gallery.yml`. To take a photo off the gallery,
  delete its line there. To remove it from the site completely, delete the file too.
- **Photos on a paper or talk:** in its `.md` file, `image:` is the large photo and `photos:` is the
  row of small ones underneath.
- **Profile photo:** `images/profile.jpg`. **CV PDF:** `files/Katel_CV.pdf`.
- **Timeline and moving strip on the home page:** `journey:` and `strip:` in `_data/site.yml`.
- **People photos:** put them in `images/people/` with the names listed in `images/people/README.txt`.

## 3D forest, advisor portraits and share picture
- The 3D forest on the home page is simulated (`site/static/lidar3d.js`). Nothing needs updating.
- UMaine portraits are shown straight from the university website (the `photo:` lines in `_data/people.yml`).
  To use your own copy, delete that line and put a file such as `daniel-hayes.jpg` in `images/people/`.
- `images/share-home.jpg` is the picture people see when you share the home page on LinkedIn or WhatsApp.

## LinkedIn page and LiDAR pictures
- Posts are listed in `_data/linkedin.yml`. Each card shows a picture from `images/` and links to the post.
- The four pictures in `images/lidar/` are drawn and simulated. To use your own, replace a file with the
  same name, then change its caption in `site/templates/home.html` and `note:` in `_data/linkedin.yml`.

## Bluesky page and visitor globe (same as Naresh's site)
- **Bluesky:** put your handle in `bluesky:` in `_data/site.yml`, e.g. `bluesky: "shambhu.bsky.social"`.
  The page and its menu item appear by themselves. Add the profile link to `links:` too.
- **Visitors globe:** follow `visitors-counter/README.md`, then paste the counter's address into `visitors_api:`.

## Moving to your own Nepal domain (for example shambhukatel.com.np)
1. Get the site working at https://shambhu-09.github.io first.
2. Apply at https://register.com.np. The name must match your ID (citizenship, passport or licence).
   You need a scan of the ID under 800 KB (jpg or png).
3. On GitHub first: Settings → Pages → Custom domain → type the domain → Save.
4. Then in the domain's DNS add four `A` records for the bare name: 185.199.108.153, 185.199.109.153,
   185.199.110.153 and 185.199.111.153, and a `CNAME` record for `www` pointing to shambhu-09.github.io.
   It can take up to 24 hours. When the check on GitHub passes, tick "Enforce HTTPS".
5. In `_data/site.yml` change `url:` to `https://<your domain>`. Old links redirect by themselves.

## Adding things
- **New paper or chapter:** add a `.md` file to `_publications/` (copy an existing one).
  Use `type: "Journal Article"`, `"Book Chapter"`, `"Preprint"` or `"Thesis"`.
  Add `first_author: true` if you are the first author. `paperurl:` should be the DOI link.
- **New talk or poster:** add a `.md` file to `_talks/` (see `_talks/README.txt`).
- **Teaching:** add a `.md` file to `_teaching/` (see `_teaching/README.txt`).
- **CV text:** edit `_pages/cv.md`. The Awards page is made from its "AWARDS & GRANTS" list.
- **News that isn't a paper or talk** (a defense, a new job, an award): one line in `_data/news.yml`.
- **People page:** `_data/people.yml`.
- **Map pins and the moving path:** `_data/places.yml`.

## Changing the home page
Edit `_data/site.yml`: tagline, links, research themes (and which papers go under each), the
"road so far" timeline, and the menu. The words on the home page itself are in
`site/templates/home.html`.

## Design files
`site/templates/` (page layouts), `site/static/style.css` (colors, fonts, spacing),
`site/static/hero.js` (the airplane laser scan), `site/static/game.js` (the biomass game).

## The biomass game
"Can you beat the Random Forest?" simulates 25 m × 25 m plots: trees with diameters, heights and
crowns, biomass from the Jenkins et al. (2003) equations, and a LiDAR point cloud. A small Random
Forest is trained in the visitor's browser on 400 simulated plots and predicts biomass from
height metrics (p95, p75, p50, mean, standard deviation, canopy cover).

## Visitor globe
The globe on the home page and the `/visitors/` page get their numbers from a small free counter
named `visitors` in your Cloudflare account (see `visitors-counter/README.md`). To switch the globe
off, set `visitors_api: ""` in `_data/site.yml`. If the site moves to a new domain, add the new
address to `ALLOWED_ORIGINS` at the top of the counter's code in Cloudflare.

## Citation counts and link previews
- "Cited by N" comes from OpenAlex (free) each time the site is rebuilt, for papers whose link is a DOI.
- Every page gets its own preview picture for LinkedIn, Bluesky and email, drawn automatically.

## Preview on your own computer (optional)
    pip install -r requirements.txt
    python build.py
    python -m http.server 8000 --directory _site      (then open http://localhost:8000)
