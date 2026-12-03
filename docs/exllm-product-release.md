# EXLLM product build and release

Pushing a commit to `exllm-dev` starts **EXLLM product build** in GitHub Actions. The job builds the embedded console with Bun and the Linux amd64 server with Go. It also packages the static site from the same commit. Download the `exllm-product-<commit>` artifact from the successful run.

| File | Contents |
| --- | --- |
| `new-api-linux-amd64.tar.gz` | Executable `new-api`, embedded console, and license files |
| `new-api-image-linux-amd64.tar.gz` | Docker image containing the same executable and the product site, labeled with the full Git commit and application version |
| `exllm-site.tar.gz` | The tracked `exllm-site/` directory, including the home page, public documentation, and branding assets |
| `BUILD-METADATA` | Git commit, application version, and target platform |
| `SHA256SUMS` | Archive checksums |

Verify the downloaded files with `sha256sum -c SHA256SUMS` on Linux. Check that the commit in `BUILD-METADATA` matches the intended Actions run. The build runs the binary's version command and checks its embedded commit.

## Release and rollback

The maintainer runs **EXLLM production release** from Actions on `exllm-dev`. Choose `deploy` to use the latest successful product build with an available `exllm-deploy-<commit>` image artifact. The run summary links to that build and shows its commit. If no eligible image is available, the workflow stops before connecting to production. Choose `rollback` to restore the previous image and static release together. Both operations use the same GitHub concurrency group and the host site's release lock.

Actions streams the selected image over restricted SSH. The receiver loads it and checks the revision and version labels. It copies `/exllm-site` from a temporary container without starting it, then carries forward existing docs and other independent assets. It switches the `new-api` image and static pointer, checks the version at `/api/status`, and compares the homepage response with the staged file.

After a healthy deploy, the former current release becomes the single rollback slot. If activation fails, the receiver restores the old image and static pointer and keeps the original rollback slot. For an interrupted release, dispatch `rollback` to finish restoring the last confirmed release. Old files and image tags can be cleaned up separately when needed.

Use this workflow for versions that can start and roll back against the existing database schema. PostgreSQL 16, Redis, payment bridge, Nginx and their volumes are managed independently. An image rollback does not undo application schema changes or customer writes. After a successful release, check the public domain from outside the host as well.

## One-time maintenance setup

1. In the repository's Actions environments, use `exllm-production` with a deployment branch rule for `exllm-dev` and no required reviewers. Set environment variable `EXAI_RELEASE_MAINTAINER` to the maintainer's GitHub login. Protect write access to the product branch and its workflows. [GitHub environment settings](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
2. As the host administrator, install [release-ssh-entry.sh](../deploy/postgres/release-ssh-entry.sh) in the root-owned `/usr/local/libexec/exai-release/` directory, with mode `0755`. The host needs Bash 4.4+, jq 1.6+, GNU coreutils, flock, curl, and current Docker Compose v2. Create a private root-owned state directory. Put that path and the **existing** production Compose and static settings in root-only `/etc/exai-release.json`. Use the following keys, replacing all sample values.

   ```json
   {
     "state_dir": "/var/lib/exai-release",
     "compose_project": "exai",
     "compose_file": "/srv/exai/compose.yml",
     "compose_env": "/srv/exai/vars.env",
     "site_root": "/srv/exai/site",
     "origin_host": "public.example.com"
   }
   ```

   The site root must already have `releases/` and a `current` symlink to a directory directly in `releases/`. Use the same site lock for all changes. The current private Compose env must have one `EXAI_IMAGE=` assignment. The checked-in [Compose template](../deploy/postgres/compose.yml) describes the topology. Point the receiver at the production configuration already running against the existing volumes.

3. Set up a dedicated SSH account named `exai-release` with no password or Docker-group access. Give it a shell for the forced command and a single dedicated public key with these authorized-key options.

   ```text
   restrict,command="/usr/local/libexec/exai-release/release-ssh-entry.sh" ssh-ed25519 <deployment public key>
   ```

   Install a root-owned, `visudo`-validated sudoers entry for the receiver's two deployment operations.

   ```sudoers
   exai-release ALL=(root) NOPASSWD: /usr/local/libexec/exai-release/release-ssh-entry.sh rollback, /usr/local/libexec/exai-release/release-ssh-entry.sh deploy *
   ```

4. For a new receiver, [record the existing healthy release](#record-the-initial-release) before enabling SSH deployments. Keep other release paths from switching `current` or the application image after this handoff.
5. Add the three secrets to the **environment**, using values supplied by the maintainer. Verify the host fingerprint on the host or through the provider console before supplying it. The runner connects to the standard SSH port.

   | Secret | Value |
   | --- | --- |
   | `EXAI_DEPLOY_TARGET` | Dedicated account and SSH hostname such as `exai-release@release.example.com` |
   | `EXAI_DEPLOY_SSH_KEY` | Private key for that account only |
   | `EXAI_DEPLOY_KNOWN_HOSTS` | Verified OpenSSH known-hosts line for the exact hostname |

   Check that a remote command other than `deploy <sha>` or `rollback` is rejected before the first production dispatch.

For an existing receiver, wait for any active release to finish. Switch the workflow and receiver together, then wait for a successful build to produce an `exllm-deploy-<commit>` image before dispatching deploy. The previous receiver expects the older package format. Install the new shell script at the same forced-command path and replace the sudoers rule with the rule above using `visudo`. Remove the old receiver's sudoers rule and command-specific PATH entry, then retire its executor. Keep the existing SSH key, configuration and `state.json`. The existing release record already provides the rollback baseline.

## Record the initial release

For a fresh setup, hold the site's release lock while recording the baseline. Get the running container with the configured project's `docker compose ps -q new-api`. Run `docker inspect --format '{{.Config.Image}} {{.Image}}' <container>` for the configured image reference and immutable image ID. Confirm the full build commit matches the image revision label or full local tag. Confirm `/api/status` succeeds and reports the recorded version, and that the origin homepage matches `landing/public.html` under `current`.

Create root-only `state.json` in the configured state directory with the following shape. Set `site` to the directory name that `current` points to directly under `releases/`. For an existing installation, preserve its record.

```json
{
  "current": {
    "commit": "<full commit>",
    "image": "<configured image reference>",
    "image_id": "<immutable sha256 image ID>",
    "version": "<healthy API version>",
    "site": "<release directory name>"
  },
  "previous": null
}
```

## Clean up retired releases

Hold the site's release lock and resolve any pending operation before cleanup. Protect the image references, IDs and directories in both `current` and `previous` and the target of the public `current` symlink. For a specific retired image and directory, confirm their release origin and inspect running and stopped containers for image or mount references. Check for static symlinks that point into the retired directory. Skip old baselines and anything with unresolved ownership or references. Remove only the verified retired tag with `docker image rm --no-prune <tag>` and its exact directory under `releases/`.

## Redirect legacy model market URLs

Before the first deploy without the old static model directory, install the receiver from the same product release. In the live site's Nginx server block, replace the two old model market locations with the following. The SVG location serves the same light wordmark for cached login CSS and for rollback to a release that still stores it under the old directory.

```nginx
location = /models { return 308 /pricing$is_args$args; }
location /models/ { return 308 /pricing$is_args$args; }
location ~ ^/(exai-wordmark-light|models/exai)[.]svg$ {
    root /opt/ai-public/current;
    try_files /exai-wordmark-light.svg /models/exai.svg =404;
}
```

Validate with `nginx -t` and reload before deploying. Check that `/models` and `/models/` redirect to `/pricing` with the query string intact. Check that the old SVG URL still serves the light wordmark.

## Enable compression for app assets

The product workflow updates the application image and static files. Apply the following through the host's Nginx configuration management. In the `http` context, add this map to pass the browser's compression preferences on app asset requests.

```nginx
map $uri $exai_upstream_accept_encoding {
    default    "";
    ~^/static/ $http_accept_encoding;
}
```

In the EXAI server's existing application proxy location, replace its `Accept-Encoding` override. Keep the existing proxy settings and HTML substitutions.

```nginx
proxy_set_header Accept-Encoding $exai_upstream_accept_encoding;
```

The application negotiates gzip for JS and CSS. The default empty header keeps upstream HTML readable by Nginx's `sub_filter`. Run `nginx -t` before reloading. Fetch a current JS and CSS URL with `Accept-Encoding: gzip` and confirm `Content-Encoding: gzip` and `Vary: Accept-Encoding`. With `Accept-Encoding: identity`, confirm the same asset is served uncompressed. Check the sign-in HTML still contains its injected brand styles. To roll back, restore the original empty header and remove the map, then validate and reload.
