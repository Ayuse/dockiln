#!/usr/bin/env bash
# Run each stage from the repository root, on the authenticated operator machine.
# With no argument this prints the plan and makes no requests.
set -euo pipefail
mode=${1:-plan}
case "$mode" in
  plan) echo 'London: prepare -> provision -> secrets + SQL migration -> images -> services -> Vercel -> verify. See docs/cloud-deployment.md.'; exit 0;;
  provision|images|services) ;;
  *) echo 'Usage: scripts/cloud-run.sh [plan|provision|images|services]' >&2; exit 2;;
esac
: "${PROJECT:?Select the dedicated, billing-approved Google project ID}"
: "${BUCKET:?Select a globally unique private output bucket name}"
region=${REGION:-europe-west2}
repo=dockiln
queue=dockiln-render
account(){ echo "dockiln-$1@$PROJECT.iam.gserviceaccount.com"; }
gc(){ gcloud "$@" --project="$PROJECT" --quiet; }
queue_path="projects/$PROJECT/locations/$region/queues/$queue"
image="$region-docker.pkg.dev/$PROJECT/$repo"
commit=$(git rev-parse HEAD)
if [[ "$mode" == provision ]]; then
  gc services enable run.googleapis.com cloudtasks.googleapis.com cloudscheduler.googleapis.com secretmanager.googleapis.com artifactregistry.googleapis.com iam.googleapis.com storage.googleapis.com
  gc artifacts repositories describe "$repo" --location="$region" >/dev/null 2>&1 || gc artifacts repositories create "$repo" --location="$region" --repository-format=docker
  if gc storage buckets describe "gs://$BUCKET" >/dev/null 2>&1; then
    number=$(gc projects describe "$PROJECT" --format='value(projectNumber)')
    [[ "$(gc storage buckets describe "gs://$BUCKET" --raw --format='value(projectNumber)')" == "$number" ]] || { echo 'Select a new bucket or verify its owning project.' >&2; exit 1; }
  else
    gc storage buckets create "gs://$BUCKET" --location="$region" --uniform-bucket-level-access --public-access-prevention
  fi
  gc storage buckets update "gs://$BUCKET" --uniform-bucket-level-access --public-access-prevention
  for role in api worker renderer invoker; do
    gc iam service-accounts describe "$(account "$role")" >/dev/null 2>&1 || gc iam service-accounts create "dockiln-$role"
  done
  if ! gc tasks queues describe "$queue" --location="$region" >/dev/null 2>&1; then
    gc tasks queues create "$queue" --location="$region" --max-dispatches-per-second=2 --max-concurrent-dispatches=2 --max-attempts=20 --min-backoff=5s --max-backoff=300s
  fi
  for service in api worker; do
    member="serviceAccount:$(account "$service")"
    gc tasks queues add-iam-policy-binding "$queue" --location="$region" --member="$member" --role=roles/cloudtasks.enqueuer >/dev/null
    gc iam service-accounts add-iam-policy-binding "$(account invoker)" --member="$member" --role=roles/iam.serviceAccountUser >/dev/null
  done
  gc storage buckets add-iam-policy-binding "gs://$BUCKET" --member="serviceAccount:$(account api)" --role=roles/storage.objectViewer >/dev/null
  gc storage buckets add-iam-policy-binding "gs://$BUCKET" --member="serviceAccount:$(account worker)" --role=roles/storage.objectUser >/dev/null
  for secret in dockiln-database-url dockiln-encryption dockiln-gateway; do
    gc secrets describe "$secret" >/dev/null 2>&1 || gc secrets create "$secret" --replication-policy=automatic
    for service in api worker; do
      [[ "$service" == worker && "$secret" == dockiln-gateway ]] && continue
      gc secrets add-iam-policy-binding "$secret" --member="serviceAccount:$(account "$service")" --role=roles/secretmanager.secretAccessor >/dev/null
    done
  done
  exit 0
fi
if [[ "$mode" == images ]]; then
  [[ -z "$(git status --porcelain)" ]] || { echo 'Build images from a clean checkout.' >&2; exit 1; }
  gcloud auth configure-docker "$region-docker.pkg.dev" --quiet
  for item in api:base worker:worker renderer:cloud-renderer; do
    docker buildx build --platform linux/amd64 --target "${item#*:}" -t "$image/${item%:*}:$commit" --push .
  done
  exit 0
fi
: "${APP_ORIGIN:?Set the full canonical HTTPS Vercel project origin}"
: "${DB_SECRET_VERSION:?Pin the Neon database secret version}"
: "${KEY_SECRET_VERSION:?Pin the encryption-key version}"
: "${GATE_SECRET_VERSION:?Pin the gateway secret version}"
[[ "$APP_ORIGIN" =~ ^https://[a-z0-9.-]+$ ]] || { echo 'Invalid public origin.' >&2; exit 1; }
base=(--region="$region" --execution-environment=gen2 --min=0 --max=2 --cpu=1 --cpu-throttling)
gc run deploy dockiln-renderer "${base[@]}" --no-allow-unauthenticated --image="$image/renderer:$commit" --memory=1Gi --concurrency=1 --timeout=30s --service-account="$(account renderer)"
render_url=$(gc run services describe dockiln-renderer --region="$region" --format='value(status.url)')
for service in api worker; do
  gc run services add-iam-policy-binding dockiln-renderer --region="$region" --member="serviceAccount:$(account "$service")" --role=roles/run.invoker >/dev/null
done
number=$(gc projects describe "$PROJECT" --format='value(projectNumber)')
worker_url="https://dockiln-worker-$number.$region.run.app"
common="GCS_BUCKET=$BUCKET,RENDER_SERVICE_URL=$render_url,TASK_QUEUE_PATH=$queue_path,TASK_INVOKER_EMAIL=$(account invoker),DB_AUTO_MIGRATE=false"
secrets="DATABASE_URL=dockiln-database-url:$DB_SECRET_VERSION,WEBHOOK_ENCRYPTION_KEY=dockiln-encryption:$KEY_SECRET_VERSION"
gc run deploy dockiln-worker "${base[@]}" --no-allow-unauthenticated --image="$image/worker:$commit" --command=node --args=cloud/task-worker.mjs --memory=768Mi --concurrency=1 --timeout=120s --service-account="$(account worker)" --set-env-vars="$common,TASK_WORKER_URL=$worker_url" --set-secrets="$secrets"
canonical=$(gc run services describe dockiln-worker --region="$region" --format='value(status.url)')
if [[ "$worker_url" != "$canonical" ]]; then
  worker_url="$canonical"
  gc run services update dockiln-worker --region="$region" --update-env-vars="TASK_WORKER_URL=$worker_url"
fi
gc run services add-iam-policy-binding dockiln-worker --region="$region" --member="serviceAccount:$(account invoker)" --role=roles/run.invoker >/dev/null
gc run deploy dockiln-api "${base[@]}" --allow-unauthenticated --image="$image/api:$commit" --memory=512Mi --concurrency=8 --timeout=60s --service-account="$(account api)" --set-secrets="$secrets,GATEWAY_SECRET=dockiln-gateway:$GATE_SECRET_VERSION" --set-env-vars="$common,TASK_WORKER_URL=$worker_url,APP_ORIGIN=$APP_ORIGIN,COOKIE_SECURE=true"
job=dockiln-recover
verb=create
if gc scheduler jobs describe "$job" --location="$region" >/dev/null 2>&1; then verb=update; fi
gc scheduler jobs "$verb" http "$job" --location="$region" --schedule='0 * * * *' --time-zone=Etc/UTC --uri="$worker_url/tasks/reconcile" --http-method=POST --oidc-service-account-email="$(account invoker)" --oidc-token-audience="$worker_url" --attempt-deadline=120s
gc run services describe dockiln-api --region="$region" --format='value(status.url)'
