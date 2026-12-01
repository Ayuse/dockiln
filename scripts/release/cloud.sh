#!/usr/bin/env bash
# Runs on the protected main / production job, with existing service-scoped WIF.
set -euo pipefail
project=dockiln-ayuse-20261201
region=europe-west2
registry="$region-docker.pkg.dev/$project/dockiln"
run=(gcloud run services --project="$project" --region="$region" --quiet)
short=${GITHUB_SHA:0:9}
suffix="r$short-$CANDIDATE_RUN"
hold="dockiln-api-h$short-$CANDIDATE_RUN"
components=(renderer worker api)
traffic() {
  "${run[@]}" describe "dockiln-$1" --format=json |
    jq -ce '[.status.traffic[] | select(.percent > 0) | {revisionName,percent}] | sort_by(.revisionName)'
}
only_revision() {
  local actual expected
  actual=$(traffic "$1")
  expected=$(jq -cn --arg r "$2" '[{revisionName:$r,percent:100}]')
  [[ "$actual" == "$expected" ]] || { echo "Unexpected serving revision for $1" >&2; return 1; }
}
verify_baseline() {
  for role in "${components[@]}"; do
    if [[ "$1" == held && "$role" == api ]]; then only_revision api "$hold"
    else [[ "$(traffic "$role")" == "$(jq -c --arg k "$role" '.traffic[$k]' "$RECEIPT")" ]] || { echo "Serving traffic changed for $role" >&2; return 1; }
    fi
  done
}
image() {
  local ref
  ref=$(jq -er --arg k "$1" '.images[$k]' "$RECEIPT")
  [[ "$ref" == "$registry/$1@sha256:"* && "${ref##*:}" =~ ^[a-f0-9]{64}$ ]] || return 1
  printf '%s\n' "$ref"
}
case "$1" in
  publish)
    gcloud auth configure-docker "$region-docker.pkg.dev" --quiet
    images='{}'; serving='{}'
    for role in "${components[@]}"; do
      tag="$registry/$role:$GITHUB_SHA-$CANDIDATE_RUN-$GITHUB_RUN_ATTEMPT"
      docker tag "dockiln-$role:tested" "$tag"
      docker push "$tag"
      ref=$(docker inspect "$tag" --format '{{json .RepoDigests}}' | jq -er --arg prefix "$registry/$role@" 'map(select(startswith($prefix))) | unique | select(length==1) | .[0]')
      images=$(jq -c --arg k "$role" --arg v "$ref" '.[$k]=$v' <<<"$images")
      serving=$(jq -c --arg k "$role" --argjson v "$(traffic "$role")" '.[$k]=$v' <<<"$serving")
    done
    jq -n --arg sha "$GITHUB_SHA" --arg run "$CANDIDATE_RUN" --arg preview "$PREVIEW_ID" --arg ui "$BASELINE_UI" \
      --argjson images "$images" --argjson traffic "$serving" '{sha:$sha,run:$run,preview:$preview,baselineUI:$ui,images:$images,traffic:$traffic}' > "$RECEIPT"
    ;;
  hold)
    if only_revision api "$hold" 2>/dev/null; then verify_baseline held; exit 0; fi
    verify_baseline original
    "${run[@]}" update dockiln-api --image="$(image api)" --command=node --args=scripts/maintenance-api.mjs --revision-suffix="${hold#dockiln-api-}" --no-traffic
    "${run[@]}" update-traffic dockiln-api --to-revisions="$hold=100"
    only_revision api "$hold"
    ;;
  stage)
    verify_baseline held
    [[ "$NEON_AUTH_PROVIDERS" == "google,github" || "$NEON_AUTH_PROVIDERS" == "github,google" ]]
    [[ "$COOKIE_VERSION" =~ ^[1-9][0-9]*$ ]]
    [[ "$NEON_AUTH_BASE_URL" =~ ^https://[a-z0-9.-]+/[a-zA-Z0-9_/-]+/auth$ ]]
    for role in "${components[@]}"; do
      args=(--image="$(image "$role")" --revision-suffix="$suffix" --no-traffic)
      case "$role" in
        worker) args+=(--command=node --args=cloud/task-worker.mjs --update-env-vars=DB_AUTO_MIGRATE=false);;
        api) args+=(--command=node --args=server.mjs
          "--update-env-vars=^|^DB_AUTO_MIGRATE=false|NEON_AUTH_BASE_URL=$NEON_AUTH_BASE_URL|NEON_AUTH_PROVIDERS=$NEON_AUTH_PROVIDERS"
          "--update-secrets=NEON_AUTH_COOKIE_SECRET=dockiln-neon-auth-cookie:$COOKIE_VERSION");;
      esac
      "${run[@]}" update "dockiln-$role" "${args[@]}"
      [[ "$("${run[@]}" describe "dockiln-$role" --format='value(status.latestReadyRevisionName)')" == "dockiln-$role-$suffix" ]]
    done
    verify_baseline held
    ;;
  check-stage|promote)
    for role in "${components[@]}"; do
      if only_revision "$role" "dockiln-$role-$suffix" 2>/dev/null; then continue; fi
      if [[ "$role" == api ]]; then only_revision api "$hold"
      else [[ "$(traffic "$role")" == "$(jq -c --arg k "$role" '.traffic[$k]' "$RECEIPT")" ]] || exit 1
      fi
    done
    # Require the staged revisions to be ready and match the immutable receipts.
    for role in "${components[@]}"; do
      "${run[@]}" describe "dockiln-$role" --format=json | jq -e --arg rev "dockiln-$role-$suffix" --arg img "$(image "$role")" \
        '.status.latestReadyRevisionName==$rev and .spec.template.spec.containers[0].image==$img' >/dev/null
    done
    [[ "$1" == check-stage ]] && exit 0
    for role in renderer worker api; do
      "${run[@]}" update-traffic "dockiln-$role" --to-revisions="dockiln-$role-$suffix=100"
      only_revision "$role" "dockiln-$role-$suffix"
    done
    ;;
  check-hold) only_revision api "$hold";;
  restore)
    only_revision api "$hold"
    for role in "${components[@]}"; do
      routing=$(jq -er --arg role "$role" '.traffic[$role] | select(length>0 and (map(.percent)|add)==100) | map("\(.revisionName)=\(.percent)") | join(",")' "$RECEIPT")
      "${run[@]}" update-traffic "dockiln-$role" --to-revisions="$routing"
    done
    verify_baseline original
    ;;
  *) exit 2;;
esac
