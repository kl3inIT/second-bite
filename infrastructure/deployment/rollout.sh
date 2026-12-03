#!/usr/bin/env bash
# The Deploy workflow's side of a deployment (docs/runbooks/ci-cd.md), run on the runner from the workflow's own
# revision:
#
#   rollout.sh upload <release> <release checkout>   uploads the release and runs deploy.sh on the host
#   rollout.sh recover                                after a failed or cancelled job, has deploy.sh --recover bring
#                                                     back the release the host records (#271)
#
# <release> holds the Release run's artifact (images.env); <release checkout> is the release's commit, whose
# compositions describe its containers. deploy.sh comes from beside this script, so a release built before a fix to
# deploy.sh is still deployed, refused or recovered by the fixed script. The workflow provides DEPLOY_ENVIRONMENT,
# RELEASE, RUNNER_TEMP and GITHUB_STEP_SUMMARY, and for an upload REGISTRY_TOKEN, GITHUB_ACTOR and ALLOW_OLDER_RELEASE.
set -euo pipefail

here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
case "$DEPLOY_ENVIRONMENT" in
    staging) root=/apps/secondbite-staging url=https://preview.secondbite.vadan.app ;;
    production) root=/apps/secondbite-production url=https://secondbite.vadan.app ;;
    *) echo "unknown environment $DEPLOY_ENVIRONMENT" >&2; exit 1 ;;
esac
[[ "$RELEASE" =~ ^[0-9a-f]{40}-[1-9][0-9]*-[1-9][0-9]*$ ]] || { echo "malformed release $RELEASE" >&2; exit 1; }
ssh_config="$RUNNER_TEMP/deploy-ssh/config"
remote="$root/incoming/$RELEASE"
started="$RUNNER_TEMP/deploy-started"

case "${1:-}" in
    upload)
        [[ $# -eq 3 ]] || { echo "usage: rollout.sh upload <release> <release checkout>" >&2; exit 1; }
        bundle="$RUNNER_TEMP/bundle"
        rm -rf -- "$bundle"
        mkdir -- "$bundle"
        cp -- "$2"/* "$bundle/"
        cp -- "$3/infrastructure/deployment/compose.base.yaml" \
            "$3/infrastructure/deployment/compose.$DEPLOY_ENVIRONMENT.yaml" "$here/deploy.sh" "$bundle/"
        # The host keeps the bundles of its current and previous releases: deploying one of them again, or rolling
        # back to it, writes into the bundle that is there.
        ssh -F "$ssh_config" deploy-target "mkdir -p -m 0700 '$remote'"
        scp -F "$ssh_config" "$bundle"/* "deploy-target:$remote/"
        # deploy.sh refuses a release older than the one running unless the caller rolls back on purpose.
        rollback=''
        if [[ "${ALLOW_OLDER_RELEASE:-false}" == true ]]; then
            rollback=' --allow-older-release'
        fi
        # From here the host may stop the server; recover then has something to check.
        touch -- "$started"
        printf '%s' "$REGISTRY_TOKEN" | ssh -F "$ssh_config" deploy-target \
            "sudo -n bash '$remote/deploy.sh' '$DEPLOY_ENVIRONMENT' '$RELEASE' '$GITHUB_ACTOR'$rollback"
        echo "Release $RELEASE is running on $url." >>"$GITHUB_STEP_SUMMARY"
        ;;
    recover)
        if [[ ! -f "$started" ]]; then
            echo 'The deployment stopped before deploy.sh ran; nothing on the host changed.' >>"$GITHUB_STEP_SUMMARY"
            exit 0
        fi
        if ssh -F "$ssh_config" deploy-target "sudo -n bash '$remote/deploy.sh' '$DEPLOY_ENVIRONMENT' --recover"; then
            echo 'The deployment did not finish; the host runs the release deployments/current.env records.' \
                >>"$GITHUB_STEP_SUMMARY"
        else
            echo 'The deployment did not finish and no recorded release could be confirmed running; follow' \
                'docs/runbooks/ci-cd.md.' >>"$GITHUB_STEP_SUMMARY"
            exit 1
        fi
        ;;
    *) echo "usage: rollout.sh upload <release> <release checkout> | rollout.sh recover" >&2; exit 1 ;;
esac
