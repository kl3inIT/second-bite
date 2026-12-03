#!/usr/bin/env bash
# Runs infrastructure/deployment/deploy.sh as the Deploy workflow does, against fake-docker, and checks what the host is
# left running after a deployment that succeeds, fails, is interrupted or is refused (#271):
#
#   bash infrastructure/test/deploy-test.sh          as a user allowed to create user namespaces
#   sudo bash infrastructure/test/deploy-test.sh     elsewhere, as CI does
#
# deploy.sh works in /apps/secondbite-<environment>, so the test mounts an empty tmpfs on /apps in a mount namespace of
# its own; /apps must exist (sudo install -d /apps) and is left untouched.
set -euo pipefail

here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
if [[ "${DEPLOY_TEST_NAMESPACE:-}" != 1 ]]; then
    [[ -d /apps ]] || { echo "deploy-test: /apps must exist; create it with sudo install -d /apps" >&2; exit 1; }
    if [[ "$(id -u)" -eq 0 ]]; then
        exec env DEPLOY_TEST_NAMESPACE=1 unshare --mount --fork bash "${BASH_SOURCE[0]}" "$@"
    fi
    exec env DEPLOY_TEST_NAMESPACE=1 unshare --user --map-root-user --mount --fork bash "${BASH_SOURCE[0]}" "$@"
fi

mount -t tmpfs -o mode=0755 tmpfs /apps
work=$(mktemp --directory)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/bin"
install -m 0755 "$here/fake-docker" "$work/bin/docker"
export PATH="$work/bin:$PATH" FAKE_DOCKER_STATE="$work/state"

sha_old=$(printf 'a%.0s' {1..40})
sha_new=$(printf 'b%.0s' {1..40})
sha_older=$(printf 'c%.0s' {1..40})
old="$sha_old-100-1"     # running before each test
new="$sha_new-200-1"     # the release being deployed
older="$sha_older-50-1"  # a release older than the running one

sha_of() { printf '%s' "${1%%-*}"; }
image_of() { printf 'ghcr.io/kl3init/second-bite-%s@sha256:%s%s' "$1" "$2" "${2:0:24}"; }

# The files the Deploy workflow uploads for a release.
upload() {
    local environment=$1 release=$2 sha directory
    sha=$(sha_of "$release")
    directory="/apps/secondbite-$environment/incoming/$release"
    install -d -m 0700 "$directory"
    printf 'SECONDBITE_SOURCE_SHA=%s\nSECONDBITE_SERVER_IMAGE=%s\nSECONDBITE_WEB_IMAGE=%s\nSECONDBITE_PREVIEW_IMAGE=%s\n' \
        "$sha" "$(image_of server "$sha")" "$(image_of web "$sha")" "$(image_of preview "$sha")" >"$directory/images.env"
    cp "$here/../deployment/deploy.sh" "$here/../deployment/compose.base.yaml" \
        "$here/../deployment/compose.$environment.yaml" "$directory/"
    local service
    for service in server web preview; do
        printf '%s %s\n' "$(image_of "$service" "$sha")" "$sha" >>"$FAKE_DOCKER_STATE/revisions"
    done
}

# A provisioned environment that runs $old, as deploy.sh recorded it, with its database up.
provision() {
    local environment=$1 project="secondbite-$1" service
    local root="/apps/$project"
    rm -rf -- "$FAKE_DOCKER_STATE" /apps/secondbite-*
    mkdir -p "$FAKE_DOCKER_STATE/containers"
    touch "$FAKE_DOCKER_STATE/revisions"
    install -d -m 0755 "$root"
    install -d -m 0700 "$root/incoming" "$root/deployments" "$root/backups" "$root/secrets"
    install -m 0600 /dev/null "$root/.env.$environment"
    for secret in database-password email-settings-key sign-in-code-key push-private-key; do
        echo secret >"$root/secrets/$secret"
    done
    upload "$environment" "$old"
    upload "$environment" "$new"
    upload "$environment" "$older"
    {
        cat "$root/incoming/$old/images.env"
        printf 'SECONDBITE_RELEASE=%s\nSECONDBITE_DEPLOYED_BY=tester\nSECONDBITE_DEPLOYED_AT=2026-12-01T00:00:00Z\n' "$old"
    } >"$root/deployments/current.env"
    echo "postgis running" >"$FAKE_DOCKER_STATE/containers/$project-postgres"
    for service in server web preview; do
        if [[ "$service" != preview || "$environment" == staging ]]; then
            echo "$(image_of "$service" "$sha_old") running" >"$FAKE_DOCKER_STATE/containers/$project-$service"
        fi
    done
    : >"$FAKE_DOCKER_STATE/calls"
}

# deploy <environment> <release> [argument]: runs deploy.sh as the workflow does; sets $status and $output.
deploy() {
    local environment=$1 release=$2
    shift 2
    status=0
    output=$(bash "/apps/secondbite-$environment/incoming/$release/deploy.sh" "$environment" "$release" tester "$@" \
        <<<"registry-token" 2>&1) || status=$?
}

# recover <environment>: runs the recovery the workflow runs after a failed or cancelled job.
recover() {
    local environment=$1
    status=0
    output=$(bash "/apps/secondbite-$environment/incoming/$new/deploy.sh" "$environment" --recover </dev/null 2>&1) ||
        status=$?
}

problem() {
    echo "    $*"
    printf '%s\n' "$output" | sed 's/^/    | /'
    exit 1
}
expect_status() { [[ "$status" == "$1" ]] || problem "exit status $status, expected $1"; }
expect_running() {
    local environment=$1 service=$2 release=$3 actual
    actual=$(cat "$FAKE_DOCKER_STATE/containers/secondbite-$environment-$service")
    [[ "$actual" == "$(image_of "$service" "$(sha_of "$release")") running" ]] ||
        problem "secondbite-$environment-$service is '$actual', expected $release running"
}
expect_recorded() {
    local environment=$1 record=$2 release=$3 actual
    actual=$(sed --quiet 's/^SECONDBITE_RELEASE=//p' "/apps/secondbite-$environment/deployments/$record.env" 2>/dev/null || true)
    [[ "$actual" == "$release" ]] || problem "$record.env records '$actual', expected $release"
}
expect_calls() {
    local count
    count=$(grep --count --fixed-strings -- "$1" "$FAKE_DOCKER_STATE/calls" || true)
    [[ "$count" == "$2" ]] || problem "docker was called $count times with '$1', expected $2"
}
expect_output() { grep --quiet --fixed-strings -- "$1" <<<"$output" || problem "the output does not say '$1'"; }

test_success_records_the_release_and_restores_nothing() {
    provision production
    deploy production "$new"
    expect_status 0
    expect_running production server "$new"
    expect_running production web "$new"
    expect_recorded production current "$new"
    expect_recorded production previous "$old"
    expect_calls "stop server" 1
    expect_calls " up " 1
    [[ -s "/apps/secondbite-production/backups/pre-deploy-$new.dump" ]] || problem "no pre-deployment dump"
    [[ -d "/apps/secondbite-production/incoming/$old" && ! -e "/apps/secondbite-production/incoming/$older" ]] ||
        problem "the bundles of the current and previous releases are not the only ones kept"
    grep --quiet --fixed-strings "$new is running on production" /apps/secondbite-production/deployments/deploy.log 2>/dev/null ||
        problem "deployments/deploy.log does not hold the deployment's output"
}

test_staging_runs_the_preview() {
    provision staging
    deploy staging "$new"
    expect_status 0
    expect_running staging preview "$new"
    expect_recorded staging current "$new"
}

test_pg_dump_failing_restarts_the_previous_server() {
    provision production
    touch "$FAKE_DOCKER_STATE/fail-pg_dump"
    deploy production "$new"
    expect_status 1
    expect_running production server "$old"
    expect_running production web "$old"
    expect_recorded production current "$old"
}

test_up_failing_restores_the_previous_release() {
    provision production
    image_of server "$sha_new" >"$FAKE_DOCKER_STATE/broken-images"
    deploy production "$new"
    expect_status 1
    expect_running production server "$old"
    expect_running production web "$old"
    expect_recorded production current "$old"
    expect_output "restoring $old"
}

test_sighup_after_stop_restarts_the_previous_server() {
    provision production
    echo HUP >"$FAKE_DOCKER_STATE/signal-after-stop"
    deploy production "$new"
    expect_status 129
    expect_running production server "$old"
    expect_recorded production current "$old"
}

test_sigterm_after_stop_restarts_the_previous_server() {
    provision production
    echo TERM >"$FAKE_DOCKER_STATE/signal-after-stop"
    deploy production "$new"
    expect_status 143
    expect_running production server "$old"
    expect_running production web "$old"
}

# The cancelled run of #271: the runner killed ssh, and the next write to the closed session killed deploy.sh with the
# server stopped. Without the session the deployment now goes on to its end, into deployments/deploy.log.
test_a_lost_session_does_not_stop_the_deployment_halfway() {
    provision production
    status=0
    { bash "/apps/secondbite-production/incoming/$new/deploy.sh" production "$new" tester <<<"registry-token" 2>&1 ||
        echo "$?" >"$work/status"; } | head --lines=1 >/dev/null
    [[ ! -f "$work/status" ]] || { status=$(cat "$work/status"); rm -f -- "$work/status"; }
    output=$(cat /apps/secondbite-production/deployments/deploy.log 2>/dev/null || true)
    expect_status 0
    expect_running production server "$new"
    expect_recorded production current "$new"
}

test_an_older_release_is_refused_before_anything_stops() {
    provision production
    deploy production "$older"
    expect_status 1
    expect_output "older than $old"
    expect_calls "stop server" 0
    expect_calls " up " 0
    expect_running production server "$old"
    expect_recorded production current "$old"
}

test_the_running_release_deploys_again() {
    provision production
    deploy production "$old"
    expect_status 0
    expect_running production server "$old"
    expect_recorded production current "$old"
}

test_an_explicit_rollback_deploys_an_older_release() {
    provision production
    deploy production "$older" --allow-older-release
    expect_status 0
    expect_running production server "$older"
    expect_recorded production current "$older"
    expect_recorded production previous "$old"
}

test_recover_does_nothing_when_the_recorded_release_runs() {
    provision staging
    recover staging
    expect_status 0
    expect_output "nothing to recover"
    expect_calls "compose" 0
}

test_recover_does_nothing_before_the_first_deployment() {
    provision production
    rm /apps/secondbite-production/deployments/current.env
    recover production
    expect_status 0
    expect_calls "compose" 0
}

# A deployment killed outright (SIGKILL, a reboot) runs no trap: the workflow's recovery brings the server back.
test_recover_starts_the_recorded_release_after_a_killed_deployment() {
    provision production
    echo "$(image_of server "$sha_new") exited" >"$FAKE_DOCKER_STATE/containers/secondbite-production-server"
    recover production
    expect_status 0
    expect_running production server "$old"
    expect_running production web "$old"
}

test_recover_waits_for_a_deployment_that_holds_the_lock() {
    provision production
    echo "$(image_of server "$sha_old") exited" >"$FAKE_DOCKER_STATE/containers/secondbite-production-server"
    flock /apps/secondbite-production/deployments/lock sleep 2 &
    sleep 0.5
    recover production
    wait
    expect_status 0
    expect_running production server "$old"
}

test_recover_takes_no_other_argument() {
    provision production
    status=0
    output=$(bash "/apps/secondbite-production/incoming/$new/deploy.sh" production --recover now </dev/null 2>&1) ||
        status=$?
    expect_status 1
    expect_output "release must be"
    expect_calls "compose" 0
}

failed=0
for test in $(declare -F | awk '$3 ~ /^test_/ { print $3 }'); do
    if ("$test"); then
        echo "ok - ${test#test_}"
    else
        echo "not ok - ${test#test_}"
        failed=$((failed + 1))
    fi
done
[[ "$failed" -eq 0 ]] || { echo "$failed deploy.sh test(s) failed" >&2; exit 1; }
