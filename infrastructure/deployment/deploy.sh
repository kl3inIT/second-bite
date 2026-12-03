#!/usr/bin/env bash
# Rolls a verified release out to one environment of the shared host (docs/runbooks/ci-cd.md). The Deploy workflow
# (rollout.sh) uploads this script from its own revision, with the release's compositions and images.env, to
# <root>/incoming/<release>/ and runs it under a sudo rule of the deployment user:
#
#   sudo -n bash <root>/incoming/<release>/deploy.sh <environment> <release> <actor> [--allow-older-release]
#       (registry token on standard input)
#   sudo -n bash <root>/incoming/<release>/deploy.sh <environment> --recover
#
# <environment> is staging or production; it selects the directory, the Compose project, the containers, the
# environment file and the overlay, so environments never touch each other. Only staging runs the preview. <release> is
# <source SHA>-<Release run>-<attempt>. Adapted from BeyondPilot's deploy.sh, which runs on the same host.
#
# The environment ends with a release running, whatever happens to the deployment (#271):
# - a release older than the one running is refused before anything stops, unless --allow-older-release rolls back on
#   purpose;
# - once the server is stopped or a container replaced, a deployment that fails or receives SIGHUP, SIGINT or SIGTERM
#   before its release is accepted starts the release deployments/current.env records again, under the lock;
# - its output also goes to deployments/deploy.log through a tee that outlives the SSH session, so a cancelled job or a
#   lost connection does not kill it halfway: it goes on to its end;
# - --recover, which the workflow runs when its job fails or is cancelled, waits for the lock and starts the recorded
#   release when it is not what runs healthy, or when deployments/unaccepted says a deployment stopped or replaced a
#   container and ended without accepting its release, as a second layer for a deployment killed outright. A stop the
#   Engine received from a killed deployment is waited for before the server starts again. Only this script's
#   own process holds the lock: the commands it starts get no copy of it and die with it, so a killed deployment
#   frees the lock at once.
# A migration is never undone: the pre-deployment dump stays for an operator (docs/runbooks/ci-cd.md).
set -euo pipefail
umask 077

fail() {
    echo "deploy: $*" >&2
    exit 1
}

usage="usage: deploy.sh <environment> <release> <actor> [--allow-older-release] | deploy.sh <environment> --recover"
[[ $# -ge 2 ]] || fail "$usage"
environment=$1
case "$environment" in
    staging) project=secondbite-staging ;;
    production) project=secondbite-production ;;
    *) fail "environment must be staging or production" ;;
esac
readonly environment project
readonly root="/apps/$project"
readonly env_file="$root/.env.$environment"
readonly deployments="$root/deployments"
readonly backups="$root/backups"
readonly record="$deployments/current.env"
# Present from the moment a deployment stops or replaces a container until its release is accepted or the recorded one
# runs again: "<release> stop" or "<release> up". It outlives a deployment killed outright, for --recover.
readonly unaccepted="$deployments/unaccepted"
readonly release_pattern='^([0-9a-f]{40})-([1-9][0-9]*)-[1-9][0-9]*$'
# Staging and production share the host's images; this lock orders their records and image cleanups.
readonly images_lock=/apps/secondbite-images.lock
services=(server web)
if [[ "$environment" == staging ]]; then
    services+=(preview)
fi
readonly services

mode=deploy
allow_older=false
if [[ $# -eq 2 && "$2" == --recover ]]; then
    mode=recover
else
    if [[ $# -eq 4 && "$4" == --allow-older-release ]]; then
        allow_older=true
    elif [[ $# -ne 3 ]]; then
        fail "$usage"
    fi
    release=$2
    actor=$3
    [[ "$release" =~ $release_pattern ]] || fail "release must be <sha>-<run>-<attempt>"
    sha=${BASH_REMATCH[1]}
    run=${BASH_REMATCH[2]}
    [[ "$actor" =~ ^[A-Za-z0-9][A-Za-z0-9-]*(\[bot\])?$ ]] || fail "actor is not a GitHub login"
    incoming="$root/incoming/$release"
fi
readonly mode allow_older

install -d -m 0700 "$deployments" "$backups"

# Everything below is also kept in deployments/deploy.log. tee goes on writing the log when the SSH session that reads
# it closes, so a later write never kills this script with SIGPIPE, as the cancelled run of #271 was killed with the
# server stopped.
log="$deployments/deploy.log"
if [[ -f "$log" && "$(stat --format '%s' "$log")" -gt 1048576 ]]; then
    mv --force -- "$log" "$log.1"
fi
exec > >(trap '' HUP INT TERM PIPE; exec tee --append --output-error=warn-nopipe "$log") 2>&1
trap '' PIPE
echo "deploy: $(date --utc +%Y-%m-%dT%H:%M:%SZ) $mode $environment ${release:-}"

# One deployment at a time; a second one fails instead of waiting behind the first. Recovery waits for a deployment that
# still runs, since that one restores on its own if it fails, and within the five minutes GitHub gives a cancelled
# job's last steps.
exec 9>"$deployments/lock"
if [[ "$mode" == recover ]]; then
    flock --timeout 240 9 ||
        fail "deploy.sh still runs and holds the lock; it restores the recorded release itself if it fails"
else
    flock --nonblock 9 || fail "another deployment holds the lock"
fi

# The environment file is the only input the host adds, so it must be exactly what the runbook provisions.
[[ -f "$env_file" && ! -L "$env_file" ]] || fail "$env_file is missing or a symlink"
[[ "$(stat --format '%u %a' "$env_file")" == "0 600" ]] || fail "$env_file must be owned by root with mode 0600"

# Compose mounts these into the containers; a missing one would stop the rollout halfway.
for secret in database-password email-settings-key sign-in-code-key push-private-key; do
    [[ -s "$root/secrets/$secret" ]] || fail "secret file $root/secrets/$secret is missing or empty"
done

# Every docker command runs without the locks (descriptors 8 and 9) and is killed when this script dies: a pg_dump or
# an up left behind by a killed deployment would otherwise keep the lock and race the recovery.
docker() {
    setpriv --pdeathsig KILL -- docker "$@" 8>&- 9>&-
}

# Whether Release run id $1 is older than $2. Ids have no leading zero, so they compare by length, then as text:
# none is too long to compare.
older_run() {
    ((${#1} < ${#2})) || [[ ${#1} -eq ${#2} && "$1" < "$2" ]]
}

# A value of the accepted release, read as data from deployments/current.env; empty before the first deployment.
recorded() {
    local value
    value=$(grep --max-count=1 "^$1=" "$record" 2>/dev/null | cut --delimiter='=' --fields=2-) || true
    printf '%s' "$value"
}

# Whether every container of the environment runs the image of the accepted release and passes its health check.
recorded_release_running() {
    local service state expected
    for service in "${services[@]}"; do
        state=$(docker inspect --format \
            '{{.State.Running}} {{.Config.Image}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' \
            "$project-$service" 2>/dev/null) || return 1
        expected="true $(recorded "SECONDBITE_${service^^}_IMAGE")"
        [[ "$state" == "$expected healthy" || "$state" == "$expected none" ]] || return 1
    done
}

# Marks the environment as changing, before deploy.sh stops (stop) or replaces (up) a container.
mark_unaccepted() {
    printf '%s %s\n' "$release" "$1" >"$unaccepted.new"
    mv --force -- "$unaccepted.new" "$unaccepted"
}

# A stop the Engine has received goes on after the docker CLI that sent it is killed (Moby's Stop does not follow its
# client's cancel): the server still runs for up to its stop timeout, 10 seconds, and then stops. Before starting the
# server again, wait for such a stop to end; if none was sent, the server runs on and is recreated below.
wait_for_a_stop_in_flight() {
    local deadline=$((SECONDS + 30))
    [[ -f "$unaccepted" && "$(cut --delimiter=' ' --fields=2 "$unaccepted")" == stop ]] || return 0
    while ((SECONDS < deadline)) &&
        [[ "$(docker inspect --format '{{.State.Running}}' "$project-server" 2>/dev/null)" == true ]]; do
        sleep 1
    done
}

# Starts the accepted release again with the compositions it was deployed with, which the bundle cleanup keeps. Its
# images are on the host (the image cleanup keeps them), so nothing is pulled. The containers of the application are
# recreated: Compose would keep a running one of the same image, even unhealthy, and --wait would then fail.
restore_recorded_release() {
    local accepted bundle file
    accepted=$(recorded SECONDBITE_RELEASE)
    if [[ ! "$accepted" =~ $release_pattern ]]; then
        echo "deploy: no accepted release is recorded in $record; nothing to restore" >&2
        return 1
    fi
    bundle="$root/incoming/$accepted"
    for file in compose.base.yaml "compose.$environment.yaml"; do
        if [[ ! -f "$bundle/$file" || -L "$bundle/$file" ]]; then
            echo "deploy: $bundle/$file is missing; cannot restore $accepted" >&2
            return 1
        fi
    done
    echo "deploy: restoring $accepted on $environment" >&2
    wait_for_a_stop_in_flight
    local recorded_compose=(docker compose --project-name "$project" --env-file "$env_file" --env-file "$record"
        --file "$bundle/compose.base.yaml" --file "$bundle/compose.$environment.yaml")
    "${recorded_compose[@]}" up --detach --remove-orphans --pull never || return 1
    "${recorded_compose[@]}" up --detach --wait --wait-timeout 300 --pull never --force-recreate --no-deps \
        "${services[@]}" || return 1
    recorded_release_running || return 1
    rm -f -- "$unaccepted"
    echo "deploy: $accepted is running on $environment again" >&2
}

if [[ "$mode" == recover ]]; then
    trap '' HUP INT TERM
    if [[ ! -f "$record" ]]; then
        fail "no release has been accepted on $environment; there is nothing to bring back"
    elif [[ ! -f "$unaccepted" ]] && recorded_release_running; then
        echo "deploy: $(recorded SECONDBITE_RELEASE) is running on $environment; nothing to recover"
    else
        restore_recorded_release || fail "the accepted release did not start again; follow docs/runbooks/ci-cd.md"
    fi
    exit 0
fi

# Once a container is stopped or replaced, the release is either accepted or the recorded one runs again. The traps
# run between commands, so the lock is still held while the release is restored.
touched=false
accepted=false
finish() {
    local status=$?
    trap '' HUP INT TERM
    set +e
    if [[ "$touched" == true && "$accepted" == false ]]; then
        echo "deploy: $release was not accepted (exit status $status)" >&2
        restore_recorded_release || echo "deploy: $environment may be down; follow docs/runbooks/ci-cd.md" >&2
    fi
    [[ -z "${DOCKER_CONFIG:-}" ]] || rm -rf -- "$DOCKER_CONFIG"
    exit "$status"
}
trap finish EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

# A run that waited, as production's waits for its reviewer, must not take the environment back to an older release.
# Release run ids grow, so a smaller one is older; the same run deploys again.
running=$(recorded SECONDBITE_RELEASE)
if [[ "$allow_older" == false && "$running" =~ $release_pattern ]] && older_run "$run" "${BASH_REMATCH[2]}"; then
    fail "$release is older than $running, which runs on $environment; pass --allow-older-release to roll back"
fi

for file in images.env compose.base.yaml "compose.$environment.yaml"; do
    [[ -f "$incoming/$file" && ! -L "$incoming/$file" ]] || fail "$incoming/$file is missing"
done

# images.env is read as data, never sourced.
release_value() {
    local value
    value=$(grep --max-count=1 "^$1=" "$incoming/images.env" | cut --delimiter='=' --fields=2-) || true
    printf '%s' "$value"
}
server_image=$(release_value SECONDBITE_SERVER_IMAGE)
web_image=$(release_value SECONDBITE_WEB_IMAGE)
preview_image=$(release_value SECONDBITE_PREVIEW_IMAGE)
[[ "$(release_value SECONDBITE_SOURCE_SHA)" == "$sha" ]] || fail "images.env names another revision"
[[ "$server_image" =~ ^ghcr\.io/kl3init/second-bite-server@sha256:[0-9a-f]{64}$ ]] || fail "unexpected server image"
[[ "$web_image" =~ ^ghcr\.io/kl3init/second-bite-web@sha256:[0-9a-f]{64}$ ]] || fail "unexpected web image"
[[ "$preview_image" =~ ^ghcr\.io/kl3init/second-bite-preview@sha256:[0-9a-f]{64}$ ]] || fail "unexpected preview image"
images=("$server_image" "$web_image")
if [[ "$environment" == staging ]]; then
    images+=("$preview_image")
fi

# The workflow's short-lived token pulls the private images; its credential file goes when this script exits (finish).
registry_token=$(cat)
[[ -n "$registry_token" ]] || fail "no registry token on standard input"
DOCKER_CONFIG=$(mktemp --directory)
export DOCKER_CONFIG
printf '%s' "$registry_token" | docker login ghcr.io --username "$actor" --password-stdin >/dev/null
unset registry_token
for image in "${images[@]}"; do
    docker pull --quiet "$image" >/dev/null
    revision=$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")
    [[ "$revision" == "$sha" ]] || fail "$image was built from $revision, not $sha"
done
docker logout ghcr.io >/dev/null

compose=(docker compose --project-name "$project"
    --env-file "$env_file" --env-file "$incoming/images.env"
    --file "$incoming/compose.base.yaml" --file "$incoming/compose.$environment.yaml")
"${compose[@]}" config --quiet

# Before the server migrates a database that holds data, stop the writer and keep a dump that pg_restore can read.
if [[ "$(docker inspect --format '{{.State.Running}}' "$project-postgres" 2>/dev/null || true)" == true ]]; then
    touched=true
    mark_unaccepted stop
    "${compose[@]}" stop server
    dump="$backups/pre-deploy-$release.dump"
    # Bounded inside the container, where pg_dump runs: three minutes, then the deployment fails and restores.
    docker exec "$project-postgres" timeout 180 pg_dump --username=secondbite --dbname=secondbite --format=custom >"$dump"
    docker exec --interactive "$project-postgres" pg_restore --list <"$dump" >/dev/null
    echo "deploy: database saved to $dump"
fi

# PostgreSQL first, then the server (it migrates as it starts), then the web once the server is healthy.
touched=true
mark_unaccepted up
"${compose[@]}" up --detach --wait --wait-timeout 300 --remove-orphans

for service in "${services[@]}"; do
    revision=$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$project-$service")
    [[ "$revision" == "$sha" ]] || fail "$project-$service runs $revision, not $sha"
done

# The accepted release, and the one before it as the target of a manual rollback. current.env is replaced in one
# rename, so an interruption leaves either record whole, and restoring it starts what it names. The records change and
# the images are cleaned up under the host's image lock, so the other environment's cleanup never works from records
# older than these, and never removes an image a record names.
exec 8>"$images_lock"
flock --timeout 120 8 || fail "the other environment's image cleanup holds $images_lock"
{
    cat "$incoming/images.env"
    printf 'SECONDBITE_RELEASE=%s\nSECONDBITE_DEPLOYED_BY=%s\nSECONDBITE_DEPLOYED_AT=%s\n' \
        "$release" "$actor" "$(date --utc +%Y-%m-%dT%H:%M:%SZ)"
} >"$record.new"
# Deploying the running release again keeps the record of the one before it, the target of a rollback.
if [[ -f "$record" && "$(recorded SECONDBITE_RELEASE)" != "$release" ]]; then
    cp "$record" "$deployments/previous.env"
fi
mv --force -- "$record.new" "$record"
accepted=true
rm -f -- "$unaccepted"

# Keep the bundles of the current and previous releases and the five newest pre-deployment dumps.
# The first deployment has no previous.env, so only the records that exist are read.
keep=""
for kept in "$record" "$deployments/previous.env"; do
    if [[ -f "$kept" ]]; then
        keep+="$(sed --quiet 's/^SECONDBITE_RELEASE=//p' "$kept")"$'\n'
    fi
done
for directory in "$root"/incoming/*/; do
    name=$(basename "$directory")
    grep --quiet --fixed-strings --line-regexp "$name" <<<"$keep" || rm -rf -- "$directory"
done
find "$backups" -maxdepth 1 -name 'pre-deploy-*.dump' -printf '%T@ %p\n' | sort --numeric-sort --reverse |
    tail --lines=+6 | cut --delimiter=' ' --fields=2- | xargs --no-run-if-empty rm -f --

# Keep the images of the current and previous releases of every environment on the host, since staging and production
# share its images, and remove older Second Bite images. Only images of this repository are named: never prune,
# which would act on the other products of the host.
keep_images=$(sed --quiet 's/^SECONDBITE_\(SERVER\|WEB\|PREVIEW\)_IMAGE=//p' \
    /apps/secondbite-*/deployments/current.env /apps/secondbite-*/deployments/previous.env 2>/dev/null || true)
docker image ls --digests --format '{{.Repository}}@{{.Digest}} {{.ID}}' |
    grep --extended-regexp '^ghcr\.io/kl3init/second-bite-(server|web|preview)@sha256:' |
    while read -r reference id; do
        grep --quiet --fixed-strings --line-regexp "$reference" <<<"$keep_images" ||
            docker image rm "$id" >/dev/null 2>&1 || true
    done || true

echo "deploy: $release is running on $environment"
