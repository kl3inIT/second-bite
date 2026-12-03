#!/usr/bin/env bash
# Runs infrastructure/deployment/deploy.sh against fake-docker, directly and through rollout.sh, the Deploy workflow's own
# shell, with stand-ins for ssh, scp and sudo, and checks what the host is left running after a deployment that
# succeeds, fails, is interrupted, is killed or is refused (#271):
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
# The runner's ssh and scp reach the host as the test's own shell; sudo -n runs the command as it is.
cat >"$work/bin/ssh" <<'EOF_SSH'
#!/usr/bin/env bash
echo "ssh ${*: -1}" >>"$FAKE_DOCKER_STATE/remote-calls"
exec bash -c "${*: -1}"
EOF_SSH
cat >"$work/bin/scp" <<'EOF_SCP'
#!/usr/bin/env bash
echo "scp $*" >>"$FAKE_DOCKER_STATE/remote-calls"
shift 2
destination=${*: -1}
cp -- "${@:1:$#-1}" "${destination#deploy-target:}"
EOF_SCP
cat >"$work/bin/sudo" <<'EOF_SUDO'
#!/usr/bin/env bash
[[ "$1" == -n ]] && shift
exec "$@"
EOF_SUDO
chmod 0755 "$work/bin/ssh" "$work/bin/scp" "$work/bin/sudo"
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
    : >"$FAKE_DOCKER_STATE/remote-calls"
    rm -rf -- "$work/runner"
}

# deploy <environment> <release> [argument]: runs deploy.sh as the workflow does; sets $status and $output.
deploy() {
    local environment=$1 release=$2
    shift 2
    status=0
    output=$(env --default-signal bash "/apps/secondbite-$environment/incoming/$release/deploy.sh" "$environment" \
        "$release" tester "$@" <<<"registry-token" 2>&1) || status=$?
}

# recover <environment>: runs the recovery the workflow runs after a failed or cancelled job.
recover() {
    local environment=$1
    status=0
    output=$(env --default-signal bash "/apps/secondbite-$environment/incoming/$new/deploy.sh" "$environment" --recover \
        </dev/null 2>&1) || status=$?
}

# The Deploy workflow's checkout of a release made before #271: its own deploy.sh (here one that only says it ran),
# its compositions and its images.env.
release_checkout() {
    local environment=$1 release=$2
    rm -rf -- "$work/release" "$work/release-source"
    mkdir -p "$work/release" "$work/release-source/infrastructure/deployment"
    cp "/apps/secondbite-$environment/incoming/$release/images.env" "$work/release/"
    cp "$here/../deployment/compose.base.yaml" "$here/../deployment/compose.$environment.yaml" \
        "$work/release-source/infrastructure/deployment/"
    printf '#!/usr/bin/env bash\necho "deploy: the release'"'"'s own deploy.sh ran" >&2\nexit 97\n' \
        >"$work/release-source/infrastructure/deployment/deploy.sh"
}

# workflow <upload|recover> <environment> <release> [allow older]: the steps of the Deploy workflow; sets $status, $output.
workflow() {
    local step=$1 environment=$2 release=$3 allow=${4:-false} arguments=("$1")
    if [[ "$step" == upload ]]; then
        arguments+=(release release-source)
    fi
    mkdir -p "$work/runner/deploy-ssh"
    touch "$work/runner/deploy-ssh/config" "$work/summary"
    status=0
    output=$(cd "$work" && DEPLOY_ENVIRONMENT=$environment RELEASE=$release ALLOW_OLDER_RELEASE=$allow \
        REGISTRY_TOKEN=registry-token GITHUB_ACTOR=tester RUNNER_TEMP="$work/runner" GITHUB_STEP_SUMMARY="$work/summary" \
        env --default-signal bash "$here/../deployment/rollout.sh" "${arguments[@]}" 2>&1) || status=$?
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
expect_no_output() { ! grep --quiet --fixed-strings -- "$1" <<<"$output" || problem "the output says '$1'"; }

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
    { env --default-signal bash "/apps/secondbite-production/incoming/$new/deploy.sh" production "$new" tester \
        <<<"registry-token" 2>&1 ||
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

# Before the first accepted deployment there is nothing to bring back, and recovery must not claim otherwise.
test_recover_fails_before_the_first_deployment() {
    provision production
    rm /apps/secondbite-production/deployments/current.env
    recover production
    expect_status 1
    expect_output "no release has been accepted on production"
    expect_calls "compose" 0
}

# Compose keeps a running container whose image is unchanged, so recovery recreates the containers it starts.
test_recover_restarts_the_recorded_release_when_it_is_unhealthy() {
    provision production
    echo "$(image_of server "$sha_old") running unhealthy" >"$FAKE_DOCKER_STATE/containers/secondbite-production-server"
    recover production
    expect_status 0
    expect_running production server "$old"
    [[ "$(cat "$FAKE_DOCKER_STATE/containers/secondbite-production-server")" != *unhealthy ]] ||
        problem "the unhealthy server was kept"
}

# The Engine goes on with a stop it received after the docker CLI is killed with deploy.sh: the server still runs when
# recovery starts, and stops a moment later. Recovery must bring it back after that stop.
test_recover_restarts_a_server_whose_stop_was_in_flight() {
    provision production
    touch "$FAKE_DOCKER_STATE/kill-during-stop"
    deploy production "$new"
    expect_status 137
    recover production
    expect_status 0
    sleep 3
    expect_running production server "$old"
    expect_running production web "$old"
}

# Deploying the running release again keeps the record of the one before it, the target of a rollback.
test_redeploying_the_running_release_keeps_the_previous_one() {
    provision production
    cp /apps/secondbite-production/deployments/current.env /apps/secondbite-production/deployments/previous.env
    sed --in-place "s/^SECONDBITE_RELEASE=.*/SECONDBITE_RELEASE=$older/" \
        /apps/secondbite-production/deployments/previous.env
    deploy production "$old"
    expect_status 0
    expect_recorded production current "$old"
    expect_recorded production previous "$older"
    [[ -d "/apps/secondbite-production/incoming/$older" ]] || problem "the bundle of the previous release was removed"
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

# A deployment killed outright leaves its children: none may keep the lock and hold recovery back (pg_dump and up stand
# here 30 seconds after the kill).
test_recover_starts_at_once_after_a_kill_during_the_dump() {
    provision production
    touch "$FAKE_DOCKER_STATE/kill-during-dump"
    local start=$SECONDS
    deploy production "$new"
    expect_status 137
    recover production
    expect_status 0
    expect_running production server "$old"
    ((SECONDS - start < 15)) || problem "recovery ended $((SECONDS - start)) seconds after the kill"
}

test_recover_starts_at_once_after_a_kill_during_up() {
    provision production
    touch "$FAKE_DOCKER_STATE/kill-during-up"
    local start=$SECONDS
    deploy production "$new"
    expect_status 137
    recover production
    expect_status 0
    expect_running production server "$old"
    expect_running production web "$old"
    ((SECONDS - start < 15)) || problem "recovery ended $((SECONDS - start)) seconds after the kill"
}

# Release run ids are compared as digits, so one past the 64-bit integers of Bash is still newer.
test_an_oversized_running_run_id_still_refuses_an_older_release() {
    provision production
    sed --in-place "s/^SECONDBITE_RELEASE=.*/SECONDBITE_RELEASE=$sha_old-9223372036854775808-1/" \
        /apps/secondbite-production/deployments/current.env
    deploy production "$new"
    expect_status 1
    expect_output "older than $sha_old-9223372036854775808-1"
    expect_calls "stop server" 0
}

# Staging and production share the host's images: a cleanup keeps those any environment records.
test_image_cleanup_keeps_what_every_environment_records() {
    provision production
    install -d -m 0700 /apps/secondbite-staging/deployments
    printf 'SECONDBITE_SERVER_IMAGE=%s\nSECONDBITE_RELEASE=%s\n' "$(image_of server "$sha_older")" "$older" \
        >/apps/secondbite-staging/deployments/current.env
    local sha stray
    stray=$(printf 'd%.0s' {1..40})
    for sha in "$sha_old" "$sha_new" "$sha_older" "$stray"; do
        echo "$(image_of server "$sha") id-$sha" >>"$FAKE_DOCKER_STATE/images"
    done
    deploy production "$new"
    expect_status 0
    for sha in "$sha_old" "$sha_new" "$sha_older"; do
        grep --quiet "id-$sha" "$FAKE_DOCKER_STATE/images" || problem "the image of $sha was removed"
    done
    ! grep --quiet "id-$stray" "$FAKE_DOCKER_STATE/images" || problem "an image no record names was kept"
}

# The workflow uploads deploy.sh from its own revision, not from the release: a release built before #271 (whose own
# script refused nothing and restored nothing) is still refused when older, and rolls back only on purpose.
test_workflow_refuses_an_older_release_built_before_the_fix() {
    provision production
    release_checkout production "$older"
    workflow upload production "$older"
    expect_status 1
    expect_output "older than $old"
    expect_no_output "the release's own deploy.sh ran"
    expect_calls "stop server" 0
    expect_running production server "$old"
    workflow recover production "$older"
    expect_status 0
    expect_output "nothing to recover"
    expect_calls " up " 0
}

test_workflow_rolls_back_on_purpose_into_a_kept_bundle() {
    provision production
    release_checkout production "$older"
    cp "$work/release-source/infrastructure/deployment/deploy.sh" "/apps/secondbite-production/incoming/$older/"
    workflow upload production "$older" true
    expect_status 0
    expect_no_output "the release's own deploy.sh ran"
    expect_running production server "$older"
    expect_recorded production current "$older"
    cmp --quiet "$here/../deployment/deploy.sh" "/apps/secondbite-production/incoming/$older/deploy.sh" ||
        problem "the kept bundle still holds the release's own deploy.sh"
}

test_workflow_deploys_the_running_release_again() {
    provision production
    release_checkout production "$old"
    workflow upload production "$old"
    expect_status 0
    expect_running production server "$old"
    expect_recorded production current "$old"
}

test_workflow_recovers_after_a_killed_deployment() {
    provision production
    release_checkout production "$new"
    touch "$FAKE_DOCKER_STATE/kill-during-dump"
    workflow upload production "$new"
    expect_status 137
    workflow recover production "$new"
    expect_status 0
    expect_running production server "$old"
    grep --quiet --fixed-strings "the host runs the release" "$work/summary" || problem "the summary does not say so"
}

test_workflow_recover_does_nothing_when_deploy_sh_never_ran() {
    provision production
    workflow recover production "$new"
    expect_status 0
    [[ ! -s "$FAKE_DOCKER_STATE/remote-calls" ]] || problem "recovery reached the host"
}

test_recover_takes_no_other_argument() {
    provision production
    status=0
    output=$(env --default-signal bash "/apps/secondbite-production/incoming/$new/deploy.sh" production --recover now \
        </dev/null 2>&1) ||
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
