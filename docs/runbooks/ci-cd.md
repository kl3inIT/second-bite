# Releases and delivery to staging and production

Second Bite deploys the way BeyondPilot already deploys to the same host (its `docs/runbooks/ci-cd.md`). The flow:

1. [Release](../../.github/workflows/release.yml) turns a `main` push into a release.
2. [Deploy staging](../../.github/workflows/deploy-staging.yml) and, by hand, [Deploy production](../../.github/workflows/deploy-production.yml) call the shared [Deploy](../../.github/workflows/deploy.yml) workflow.
3. Deploy runs [`deploy.sh`](../../infrastructure/deployment/deploy.sh) on the host over SSH.

The reasons, and the alternatives considered (Kamal, Docker contexts over SSH, Coolify), are in the [SEC-33 design](../increments/completed/sec-33-staging/design.md).

A green deployment means the release is running and healthy. It does not claim that the product works; the team checks that on the site.

## Releases

`main` receives only commits whose checks passed on their branch. A `main` push that changes `server/`, `web/`, `mobile/` or `infrastructure/deployment/` starts Release:

1. **Server image, Web image and Preview image** build side by side; the first two use the GitHub Actions layer cache, and the preview builds the Flutter app for the browser with the version `mobile/pubspec.yaml` pins, `--base-href /mobile/` and `SECONDBITE_API_ORIGIN=https://preview.secondbite.vadan.app/api`, so it runs at staging's `/mobile/` and calls staging's API on the same origin. Each pushes to GHCR as `ghcr.io/kl3init/second-bite-{server,web,preview}:sha-<sha>-<run>-<attempt>`. A tag names one attempt and is never moved; there is no `latest`.
2. **Start together and exercise the routes** pulls both images by digest and starts them with PostgreSQL behind the local proxy (`compose.local.yaml`, `--no-build`). It then checks:
   - `/vi` and `/robots.txt` answer 200;
   - `/api/readyz` answers 204;
   - `/api/offers` answers 200;
   - the preview answers `/` with the app, sends a screen's path such as `/offers/1` to `/mobile/#/offers/1`, and carries `X-Robots-Tag: noindex`;
   - each image's `revision` label is the commit.
3. **Publish release** runs only after the step above passes. It uploads the artifact `release-<sha>`, kept 30 days, holding `images.env`: the source SHA and both images by digest.

[Clean up images](../../.github/workflows/ghcr-cleanup.yml) keeps the ten newest versions of each image on GHCR, after every Release and weekly. Deploy accepts nothing else. An image that a failed run pushed is named by no `images.env`, so it is never deployed. A push that changes only documents makes no release and leaves staging as it is.

## Deployment

| Environment | Address | Deployed |
| --- | --- | --- |
| Production | `https://freb.tech`, the address sellers and buyers use (`https://secondbite.vadan.app` still serves the same production for app builds made before the move) | By hand only, with the approval of the GitHub environment `production`'s reviewer |
| Staging | `https://preview.secondbite.vadan.app`, and the Flutter app in a browser at `https://preview.secondbite.vadan.app/mobile/` | After every successful Release run when the repository variable `STAGING_AUTO_DEPLOY` is `true`, and by hand at any time |

Until 31 October 2026 the composition at `secondbite.vadan.app` was staging. That day it became production, with its data (SEC-185); staging was provisioned again, with an empty database, at `preview.secondbite.vadan.app`, the address that had served only the app's preview. On 17 December 2026 production's public address moved to `freb.tech` (with `www.freb.tech` redirecting to it); `secondbite.vadan.app` stays on the same production containers so app builds made before that day keep working.

Production takes a release that has already run on staging. To deploy by hand:

```text
gh workflow run deploy-staging.yml --ref main -f ci_run_id=<successful main Release run>
gh workflow run deploy-production.yml --ref main -f ci_run_id=<the same run, once checked on staging>
gh run watch <deployment run> --exit-status
```

The production run waits until its reviewer approves it in the run's page or with `gh run`.

A run may wait days for its reviewer, and a newer release may reach production meanwhile. `deploy.sh` therefore refuses a release older than the one the environment runs (a smaller Release run id than `SECONDBITE_RELEASE` in `deployments/current.env`), before it stops anything; the run fails and production keeps its release. Deploying the running release again is allowed. To roll back on purpose, dispatch the environment's workflow with `allow_older_release`:

```text
gh workflow run deploy-production.yml --ref main -f ci_run_id=<older Release run> -f allow_older_release=true
```

Deploy does the following:

1. **Checks the run.** The Release run must be a successful push to `main` of this repository, and its `Publish release` job must have passed. An automatic run stops there if a newer Release run of `main` exists, because that release deploys after its own run.
2. **Uploads the release.** Its shell is [`rollout.sh`](../../infrastructure/deployment/rollout.sh). It downloads the release's `images.env` and checks out `compose.base.yaml` and `compose.<environment>.yaml` at the release's commit, since they describe its containers. It takes `deploy.sh` from its own revision of `main`, so a release built before a fix to the script is still deployed, refused or recovered by the fixed one. It copies them to `/apps/secondbite-<environment>/incoming/<release>/` over SSH, into the bundle already there when the host keeps one (deploying the current release again, or rolling back to the previous one), with:
   - a pinned host key;
   - the environment's own deployment key and user, which exist only for the duration of the job, so staging's key cannot roll out production;
   - the runner's own `ssh`, not a third-party SSH action.
3. **Runs the script.** It runs `deploy.sh <environment> <release> <actor>` under the deployment user's one sudo rule, and passes the job's package-read token on standard input; `--allow-older-release` follows when the run was dispatched with `allow_older_release`.
4. **Brings the recorded release back when the job fails or is cancelled.** Once the script has started, a failed or cancelled job runs `deploy.sh <environment> --recover` through the same sudo rule (#271). It waits up to four minutes for a deployment still running on the host, then starts the release `deployments/current.env` records unless its containers run that release's images and pass their health checks; then it changes nothing. It fails, and the job says so, when no release has ever been accepted on the environment. GitHub gives a cancelled job's last steps five minutes.

`deploy.sh` does the following:

- **Refuses bad input:**
  - takes the environment's lock;
  - refuses a malformed release;
  - refuses an environment file that is not root's with mode `0600`;
  - refuses a missing secret file;
  - refuses a release older than the running one, unless `--allow-older-release` is given.
- **Checks the images:** pulls the server and web images, and on staging the preview's, and checks that their `revision` label is the release's SHA.
- **Saves the database:** when a database is running, stops the server and saves a `pg_dump` that `pg_restore --list` can read, to `backups/pre-deploy-<release>.dump`. The dump has three minutes, or the deployment fails and restores.
- **Starts the composition** with `up --wait`: PostgreSQL first, then the server, which migrates as it starts, then the web once the server is healthy.
- **Records the release:** checks the running revisions and writes the release to `deployments/current.env`, and the one before it to `previous.env`. Deploying the running release again keeps `previous.env`, the target of a rollback, and its bundle.
- **Removes old images:** removes every Second Bite image except those of the current and previous releases of every environment on the host, since staging and production share images. It writes its records and removes images under the host-wide lock `/apps/secondbite-images.lock`, so one environment's cleanup never works from the other's outdated records. It never prunes, which would remove BeyondPilot's and MemoryOS's images too.
- **Restores the recorded release when the new one is not accepted.** From the moment it stops the server or replaces a container until it records the release, a failure (a dump, an image, `up --wait`, a revision) or SIGHUP, SIGINT or SIGTERM makes it start the release `deployments/current.env` records again: `compose up` with that release's own compose files from `incoming/` and its images, which the cleanups keep, recreating the server and the web (Compose would keep a running container of the same image, even unhealthy). It holds the lock until that ends. Before it stops the server or replaces a container it writes `deployments/unaccepted`, removed once its release is recorded or the recorded one runs again: `--recover` then restores even when the old server still looks healthy. The Engine finishes a stop it received after the `docker` command that sent it is killed, so the restore first waits, up to 30 seconds, for such a stop to end. Only the script's own process holds the lock: the `docker` commands it starts get no copy of it and are killed with it, so a deployment killed outright leaves the lock free for `--recover` at once.
- **Keeps its output** in `deployments/deploy.log` (the previous megabyte in `deploy.log.1`), through a `tee` that outlives the SSH session. A cancelled job or a lost connection therefore no longer kills it halfway: it goes on to its end on the host, and either its release is accepted or the recorded one runs again.

The site is down for the few seconds the server takes to restart and migrate. There is no zero-downtime rollout.

## The host

Production and staging run on the host of BeyondPilot's staging, which also runs MemoryOS's production; `beyondpilot.vadan.app` resolves to it. Each Second Bite environment has its own:
- directory, `/apps/secondbite-<environment>`;
- Compose project, `secondbite-production` or `secondbite-staging`;
- containers, `secondbite-production-{postgres,server,web,map}` and `secondbite-staging-{postgres,server,web,preview,map}`;
- volume and internal network;
- deployment user, `secondbite-prod-ci` or `secondbite-ci`, whose one sudo rule runs only its own environment's `deploy.sh`.

Every service keeps at most three log files of 20 MB (`compose.base.yaml`), since the host sets no limit of its own.

It shares the host's Nginx Proxy Manager, which it reaches through the existing external network `proxy-network`. Never change a container, file or setting of BeyondPilot or MemoryOS from here.

Under `/apps/secondbite-<environment>`:

| Path | Owner, mode | Holds |
| --- | --- | --- |
| `incoming` | the environment's deployment user, `0700` | One directory per uploaded release; `deploy.sh` keeps the current and previous ones |
| `deployments` | root, `0700` | `lock`, `current.env`, `previous.env`, `deploy.log`, and `unaccepted` while a deployment has changed containers without its release being accepted |
| `backups` | root, `0700` | Pre-deployment dumps (the five newest) and nightly dumps (the 14 newest) |
| `secrets` | root, `0700` | `database-password`, `email-settings-key`, `sign-in-code-key` and `push-private-key`, each owned by uid 65532 (the server's distroless `nonroot` user) with mode `0400` |
| `map` | root, `0755`, files world-readable | The map the web draws a store's pin on (SEC-66): `hanoi.pmtiles`, `fonts/` and `sprites/`, written by [`infrastructure/map/fetch.sh`](../../infrastructure/map/fetch.sh) and served read-only by the environment's `map` container |
| `.env.<environment>` | root, `0600` | The non-secret values of [`staging.env.example`](../../infrastructure/deployment/staging.env.example) |

### Provision the host once

The commands below provision staging. Production is provisioned the same way under `/apps/secondbite-production`, with its own user `secondbite-prod-ci`, its own key and sudo rule, `.env.production` and `secondbite-production-*` containers.

**DNS.** In the `vadan.app` zone, which is managed at Hostinger:
- `A secondbite` points to the host, for production;
- `A preview.secondbite` points to the host too, for staging and the Flutter app in a browser (SEC-35, SEC-185).

**The host.** In a session as an administrator of the host, create the deployment user and the directories. The user has no password, is not in the `docker` group, and has one sudo rule. It needs a home directory: `--system` alone gives it `/nonexistent`, and SSH then finds no `authorized_keys`.

```sh
sudo adduser --system --group --home /home/secondbite-ci --shell /bin/bash secondbite-ci
sudo chmod 0750 /home/secondbite-ci
root=/apps/secondbite-staging
sudo install -d -o root -g root -m 0755 "$root"
sudo install -d -o secondbite-ci -g secondbite-ci -m 0700 "$root/incoming"
sudo install -d -o root -g root -m 0700 "$root/deployments" "$root/backups" "$root/secrets"
echo 'secondbite-ci ALL=(root) NOPASSWD: /usr/bin/bash /apps/secondbite-staging/incoming/*/deploy.sh *' |
  sudo tee /etc/sudoers.d/secondbite-ci >/dev/null
sudo chmod 0440 /etc/sudoers.d/secondbite-ci && sudo visudo -c
```

A deployment key can upload a script that sudo then runs, so it carries root on this host. Create a new key pair for staging; never reuse BeyondPilot's. Give its `authorized_keys` line `restrict`, so it opens no forwarding or terminal:

```sh
sudo install -d -o secondbite-ci -g secondbite-ci -m 0700 /home/secondbite-ci/.ssh
echo 'restrict <public key of the staging deployment key>' |
  sudo tee /home/secondbite-ci/.ssh/authorized_keys >/dev/null
sudo chown secondbite-ci:secondbite-ci /home/secondbite-ci/.ssh/authorized_keys
sudo chmod 0600 /home/secondbite-ci/.ssh/authorized_keys
```

**Secrets.** Generate them on the host and never print them:

```sh
cd /apps/secondbite-staging/secrets
sudo sh -c 'umask 077; openssl rand -hex 32 > database-password'
sudo sh -c 'umask 077; openssl rand -base64 32 > email-settings-key'
sudo sh -c 'umask 077; openssl rand -base64 32 > sign-in-code-key'
sudo chown 65532:65532 database-password email-settings-key sign-in-code-key
sudo chmod 0400 database-password email-settings-key sign-in-code-key
sudo install -m 0600 /dev/null /apps/secondbite-staging/.env.staging
```

What each secret does ([backend runbook](backend.md)):
- `database-password` sets the password only when PostgreSQL first creates its data directory. Changing the file later does not change the database.
- Replacing `email-settings-key` makes the stored email provider key unreadable until an admin enters it again.
- Replacing `sign-in-code-key` voids the codes sent in the last 15 minutes.

**Web Push** (SEC-25). The VAPID key pair is made by the server's own command, in the running image, with no network. It writes the private key to the secrets and prints only the public key, which goes into `.env.staging`. Production's pair was made on 22 October 2026, when it was still staging's, and staging's own on 31 October 2026; each environment's `SECONDBITE_SITE_URL` is its own origin, checked on the host on 5 November 2026. On 17 December 2026 production's `.env.production` was updated to `SECONDBITE_SITE_URL=https://freb.tech` (taking effect at the next production deploy).

```sh
root=/apps/secondbite-staging
image=$(sudo docker inspect --format '{{.Config.Image}}' secondbite-staging-server)
public=$(sudo docker run --rm --user 0 --network none -v $root/secrets:/out "$image" push keys -private-key-file /out/push-private-key)
sudo chown 65532:65532 $root/secrets/push-private-key && sudo chmod 0400 $root/secrets/push-private-key
printf 'SECONDBITE_PUSH_PUBLIC_KEY=%s\nSECONDBITE_SITE_URL=https://preview.secondbite.vadan.app\n' "$public" | sudo tee -a $root/.env.staging >/dev/null
```

Replacing the pair voids every browser's subscription: each one subscribes again at its next visit to the order page or the Đơn tab.

**Email.** Both environments send real email through Brevo's API from `noreply@vadan.app`: production as "Second Bite" (set on 31 October 2026), staging as "Second Bite (staging)", since 21 October 2026. Staging's `email-settings-key` is a copy of production's, so that its email settings could be copied from production's database with the Brevo key still sealed when staging was provisioned again; replacing either key later asks for the Brevo key on that environment only. There is no Mailpit on staging: a sign-in code goes to the inbox that was typed, so test with an address you can read. The Brevo API key is sealed in the database under `email-settings-key`, never in a file or the environment. An admin changes the provider, the sender or the key on the site at `/vi/admin/settings/email` (`PUT /admin/email-settings`); from the host, the same is a command reading the key from standard input:

```sh
docker exec -i secondbite-staging-server secondbite email configure -provider brevo   -sender-address noreply@vadan.app -sender-name "Second Bite (staging)" -secret-stdin
```

Paste the key and press Ctrl-D, so it stays out of the shell's history.

**The nightly backup.** Install it from a checkout of this repository:

```sh
sudo install -m 0755 infrastructure/backup/backup.sh /usr/local/sbin/secondbite-backup
sudo install -m 0644 infrastructure/backup/systemd/secondbite-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now secondbite-backup.timer
```

It dumps production's database, which also holds the stored files, then staging's when staging runs, at 01:55 UTC+7. That is between BeyondPilot's backup (01:40) and MemoryOS's (02:10). The dumps stay on this host until an off-host backup target is chosen.

**After the first deployment.** Make the first admin and choose who delivers email with the server's own commands ([backend runbook](backend.md)):

```sh
sudo docker exec -it secondbite-staging-server secondbite admin grant <address>
sudo docker exec -it secondbite-staging-server secondbite email configure ...
```

The grant is refused with `IDENTITY_ADDRESS_UNPROVEN` when someone has already signed in with Google to that address and Google does not speak for it (an address outside `gmail.com` and Google Workspace); the address's owner signs in once with the emailed code, which removes that link, and the grant then succeeds.

**Signing in with Google.** Put the client IDs in `.env.staging` as `SECONDBITE_GOOGLE_CLIENT_IDS=<web>,<iOS>,<Android>`, the web's first: `/auth/methods` offers the first, and the app's tokens name their own client (`sudoedit /apps/secondbite-staging/.env.staging`), then restart the server with the release that is running. Deploy staging refuses a release it has already uploaded, so recreate the server with the same files `deploy.sh` used:

```sh
root=/apps/secondbite-staging
release=$(sudo sed --quiet 's/^SECONDBITE_RELEASE=//p' "$root/deployments/current.env")
sudo docker compose --project-name secondbite-staging --env-file "$root/.env.staging"   --env-file "$root/incoming/$release/images.env" --file "$root/incoming/$release/compose.base.yaml"   --file "$root/incoming/$release/compose.staging.yaml" up --detach --wait server
```

Later deployments read the same `.env.staging`, so the value stays. The client is of type "Web application", with `https://freb.tech`, `https://www.freb.tech`, `https://secondbite.vadan.app` and `https://preview.secondbite.vadan.app` among its authorised JavaScript origins and no redirect URI: the web takes Google's ID token in a popup. Production and staging use the same client. Its consent screen is published, so anyone with a Google account can sign in (confirmed by the project's owner on 31 October 2026). Its client secret is not used anywhere; keep it out of the host. An empty value leaves Google off, and `GET /api/auth/methods` then answers `{}`.

**Signing in with Apple** (SEC-38), once the Apple Developer account exists:

1. **The key.** In Certificates, Identifiers & Profiles, enable "Sign in with Apple" on the App ID `tech.freb.app`, and create a key with Sign in with Apple for it. Its `.p8` file can be downloaded only once. Note its Key ID and the team ID.
2. **Email to private relay addresses.** Under Services › "Sign in with Apple for Email Communication", register the domain the email provider sends from, so that the codes reach private relay addresses. Mail from that domain must pass SPF or DKIM.
3. **The secrets.** On the host, write the two secrets as files owned by uid 65532, mode 0400:
   - the `.p8` file as `secrets/apple-private-key`;
   - the output of `openssl rand -base64 32` as `secrets/apple-token-key`. Never print it. A new key cannot read the tokens sealed under the old one.
4. **The compose overlay.** Add the two files to the environment's compose overlay as the secrets `SECONDBITE_APPLE_PRIVATE_KEY` and `SECONDBITE_APPLE_TOKEN_KEY`. Pass `SECONDBITE_APPLE_CLIENT_IDS=tech.freb.app`, `SECONDBITE_APPLE_TEAM_ID` and `SECONDBITE_APPLE_KEY_ID` from `.env.staging`, as Google's client IDs are. Then recreate the server as above.

All five values are needed, or none: a partial set stops the server at start. Once they are set, `GET /api/auth/methods` answers `apple: {}`, and the iOS app shows its button.

**The map** (SEC-66). Before the first release that has the `map` service, fill `/apps/secondbite-staging/map`; run it again to refresh the map after the build named in the script changes. It needs the go-pmtiles CLI, a single binary from its releases, kept out of the PATH of other products:

```sh
curl -fsSL https://github.com/protomaps/go-pmtiles/releases/download/v1.31.2/go-pmtiles_1.31.2_Linux_x86_64.tar.gz |
    sudo tar -xz -C /usr/local/lib --one-top-level=go-pmtiles pmtiles
sudo PMTILES=/usr/local/lib/go-pmtiles/pmtiles bash infrastructure/map/fetch.sh /apps/secondbite-staging/map
```

The script comes from this repository at the release being deployed. The archive is about 43 MB. Without it the site works, and the map in the store forms says it cannot load.

Then record the date of that first deployment in the [persistence guideline](../guidelines/persistence.md). From that date on, migrations are forward-only.

### The reverse proxy

Create a proxy host in Nginx Proxy Manager for each environment with these settings, shown for staging; production's names `freb.tech` (and `secondbite.vadan.app` for older app builds) and the `secondbite-production-*` containers:
- domain `preview.secondbite.vadan.app`;
- forwards to `http://secondbite-staging-web:3000`;
- a Let's Encrypt certificate, Force SSL, HTTP/2 and Block Common Exploits.

Then add the advanced configuration below.
- **Upstream as a variable.** The browser sees one origin, and `/api/` goes to the Go server without its prefix. The upstream is a variable, so nginx resolves it per request and the host keeps working while the container is being replaced, as on BeyondPilot.
- **Client address.** The proxy is the edge, so it sets `X-Forwarded-For` itself and drops `Forwarded`. A value the client wrote would otherwise be read as its address.

```nginx
client_max_body_size 12m;

location /api/ {
    set $secondbite_server secondbite-staging-server;
    rewrite ^/api/(.*)$ /$1 break;
    proxy_pass http://$secondbite_server:8080;
    # GET /live is a WebSocket: the upgrade needs HTTP/1.1 and its two headers, and the server pings every 25
    # seconds, well inside the read timeout.
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 75s;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header Forwarded "";
    proxy_set_header X-Real-IP $remote_addr;
}
```

The same advanced configuration serves the map (SEC-66) on the site's own origin, so MapLibre needs no CORS. The map is read by byte ranges, so the proxy must not compress it. The map's style, `/map-style.json` (SEC-206), is the web's and needs no location of its own: the host's default forwards it to the web with `Host` and `X-Forwarded-Proto`, from which the web writes the style's URLs on the origin it was asked on.

```nginx
location /map/ {
    set $secondbite_map secondbite-staging-map;
    proxy_pass http://$secondbite_map:8080;
    gzip off;
    proxy_set_header Host $host;
}
```

Production's public proxy host, `freb.tech`, is id 13, added on 17 December 2026: it forwards to `http://secondbite-production-web:3000` with the same advanced configuration as host 10 (`/api/` to `secondbite-production-server`, `/map/` to `secondbite-production-map`), Force SSL, HTTP/2, Block Common Exploits, HSTS without subdomains, and Let's Encrypt certificate id 14 (covering `freb.tech` and `www.freb.tech`). Redirection host id 1 redirects `www.freb.tech` to `https://freb.tech` with 301, preserving the path, Force SSL and certificate id 14. Proxy host id 10 (`secondbite.vadan.app`, certificate id 11, renewed by Nginx Proxy Manager) stays unchanged on the same production containers so app builds made before 17 December 2026 keep working. Production's `.env.production` sets `SECONDBITE_SITE_URL=https://freb.tech` (updated on 17 December 2026, taking effect at the next production deploy).

Staging's proxy host, `preview.secondbite.vadan.app`, is id 11, with certificate id 12; the address served only the app's preview until 31 October 2026, and then became staging's (SEC-185). It forwards to `http://secondbite-staging-web:3000` with the same certificate options, and its advanced configuration serves the API, the map and the app's preview at `/mobile/` on the same origin, so neither the web nor the app needs CORS, and keeps all of it out of search even while a container is down:

```nginx
client_max_body_size 12m;

# Staging and the app's preview are for the team: never indexed, even when a container is down.
add_header X-Robots-Tag "noindex, nofollow" always;

location /api/ {
    set $secondbite_server secondbite-staging-server;
    rewrite ^/api/(.*)$ /$1 break;
    proxy_pass http://$secondbite_server:8080;
    # GET /live is a WebSocket: the upgrade needs HTTP/1.1 and its two headers.
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 75s;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header Forwarded "";
    proxy_set_header X-Real-IP $remote_addr;
}

location /map/ {
    set $secondbite_map secondbite-staging-map;
    proxy_pass http://$secondbite_map:8080;
    gzip off;
    proxy_set_header Host $host;
}

# The Flutter app in a browser, built with --base-href /mobile/; its container serves it at / and puts the prefix
# back when it sends a screen's path to its route after "#".
location = /mobile {
    return 301 /mobile/;
}

location /mobile/ {
    set $secondbite_preview secondbite-staging-preview;
    rewrite ^/mobile/(.*)$ /$1 break;
    proxy_pass http://$secondbite_preview:8080;
    proxy_set_header Host $host;
}
```

It was written through the API on 31 October 2026, with a token signed inside the container as described below.

Nginx Proxy Manager 2.13 takes the Let's Encrypt address from its own settings. A certificate requested through its API carries only `{"dns_challenge": false}` in `meta`; it refuses `letsencrypt_agree` or `letsencrypt_email`.

The admin credentials kept at `/apps/proxy/admin-credentials.txt` were out of date on 18 October 2026. Staging's host was therefore created through the API, with an admin token valid ten minutes and signed inside the container with the proxy's own key (`/data/keys.json`). The token was never printed, and no password was changed.

Only production is indexed. Its composition sets `SECONDBITE_INDEXABLE=true`, and the web then answers `robots.txt` with `Allow: /`; everywhere else, staging included, it answers `Disallow: /` (`web/src/app/robots.ts`).

Production's proxy host is id 10, the one staging used until 31 October 2026: it forwards to `secondbite-production-web`, its advanced configuration names `secondbite-production-server` and `secondbite-production-map`, and HSTS is on (without subdomains, which belong to other products). The change was made through the API with a token signed inside the container, as described above.

### GitHub configuration

| Where | Name | Value |
| --- | --- | --- |
| Environment `staging`, deployment branches limited to `main` | variable `STAGING_HOST` | The host's address, the one `beyondpilot.vadan.app` resolves to |
| | variable `STAGING_USER` | `secondbite-ci` |
| | variable `STAGING_KNOWN_HOSTS` | The host's `ssh-ed25519` key, read over an SSH connection already trusted |
| | secret `STAGING_SSH_KEY` | The private half of the staging deployment key |
| Environment `production`, deployment branches limited to `main`, a required reviewer | variable `PRODUCTION_HOST` | The same host |
| | variable `PRODUCTION_USER` | `secondbite-prod-ci` |
| | variable `PRODUCTION_KNOWN_HOSTS` | The same host key |
| | secret `PRODUCTION_SSH_KEY` | The private half of the production deployment key, made on 31 October 2026 and kept nowhere else |
| Repository | variable `STAGING_AUTO_DEPLOY` | `true` to deploy after every successful Release run; unset for manual deployment only |

## Watching production

[Uptime](../../.github/workflows/uptime.yml) asks production every five minutes for `/vi`, `/api/readyz`, `/api/offers` and the first bytes of the map. A failed run is the alert: GitHub emails it to whoever last changed the schedule. GitHub may start a scheduled run some minutes late, so it finds an outage rather than a short blip.

## Failure and recovery

A failed or cancelled deployment leaves the environment running: the new release if it was accepted, else the release `deployments/current.env` records, which `deploy.sh` and then the workflow's recovery step start again. A migration the new server ran is not undone; the host keeps the pre-deployment dump and `deployments/previous.env`. The job summary says what happened. Read the state as root:

```sh
env=production   # or staging
cd /apps/secondbite-$env
cat deployments/current.env deployments/previous.env
tail -n 100 deployments/deploy.log
docker compose --project-name secondbite-$env ps
docker logs --tail 200 secondbite-$env-server
```

When the recorded release is not running, for instance after a deployment killed outright or a reboot, start it again as the workflow does. Every bundle uploaded since #271 holds a `deploy.sh` with `--recover`. A bundle uploaded before (the first deployment after #271 may still record one) answers with its usage line: run the `deploy.sh` of the bundle the latest deployment uploaded, which comes from `main`:

```sh
release=$(sed --quiet 's/^SECONDBITE_RELEASE=//p' deployments/current.env)
bash incoming/$release/deploy.sh $env --recover ||
  bash "$(ls -td incoming/*/ | head -n 1)deploy.sh" $env --recover
```

- **The release is bad, and its migrations changed nothing:** deploy the previous release again. Dispatch the environment's Deploy workflow with the Release run named in `previous.env` (`SECONDBITE_RELEASE` is `<sha>-<run>-<attempt>`) and `allow_older_release=true`.
- **The recorded release does not start again after a migration:** an older server may refuse a newer schema. Fix forward, or restore the dump as below.
- **A migration ran:** fix forward with a new release. Or restore the dump taken before the deployment, then deploy the previous release. Restoring discards every write made after the dump.

  ```sh
  docker compose --project-name secondbite-$env stop server web
  docker exec --interactive secondbite-$env-postgres pg_restore --username=secondbite --dbname=secondbite --clean --if-exists \
    < backups/pre-deploy-<release>.dump
  ```

Never run `docker system prune` or `docker volume prune` on this host: they act on BeyondPilot and MemoryOS as well.
