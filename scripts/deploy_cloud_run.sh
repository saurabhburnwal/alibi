#!/usr/bin/env bash
set -euo pipefail

# Deploy Alibi to Google Cloud Run (uses .env locally without echoing secrets).
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ENV_FILE="$REPO_DIR/.env"

if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi

: "${GOOGLE_CLOUD_PROJECT:?Set GOOGLE_CLOUD_PROJECT in .env or environment}"
: "${GEMINI_API_KEY:?Set GEMINI_API_KEY in .env or environment}"

REGION="${REGION:-us-central1}"
SERVICE_NAME="${SERVICE_NAME:-alibi}"

echo "Deploying $SERVICE_NAME to Cloud Run in project=$GOOGLE_CLOUD_PROJECT region=$REGION..."
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com --project "$GOOGLE_CLOUD_PROJECT"

ENV_VARS="GOOGLE_CLOUD_PROJECT=$GOOGLE_CLOUD_PROJECT,GEMINI_API_KEY=$GEMINI_API_KEY"
if [[ -n "${ALIBI_CASE_MODEL:-}" ]]; then
  ENV_VARS="$ENV_VARS,ALIBI_CASE_MODEL=$ALIBI_CASE_MODEL"
fi
if [[ -n "${ALIBI_CHIEF_MODEL:-}" ]]; then
  ENV_VARS="$ENV_VARS,ALIBI_CHIEF_MODEL=$ALIBI_CHIEF_MODEL"
fi
if [[ -n "${FIRESTORE_DATABASE_ID:-}" ]]; then
  ENV_VARS="$ENV_VARS,FIRESTORE_DATABASE_ID=$FIRESTORE_DATABASE_ID"
fi

gcloud run deploy "$SERVICE_NAME" \
  --source "$REPO_DIR" \
  --project "$GOOGLE_CLOUD_PROJECT" \
  --region "$REGION" \
  --memory 1Gi \
  --timeout 300 \
  --allow-unauthenticated \
  --quiet \
  --set-env-vars "$ENV_VARS"

echo "Deployment complete. Ensure the Cloud Run runtime service account has roles/datastore.user for Firestore."
