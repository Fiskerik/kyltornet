terraform {
  required_version = ">= 1.6.0"
  required_providers {
    google = { source = "hashicorp/google", version = "~> 6.0" }
  }
}

variable "project_id" { type = string }
variable "region" {
  type    = string
  default = "europe-north1"
}
variable "image" { type = string }
variable "database_url" { type = string, sensitive = true }
variable "resend_api_key" { type = string, sensitive = true }
variable "alert_from_email" { type = string }

provider "google" {
  project = var.project_id
  region  = var.region
}

resource "google_artifact_registry_repository" "worker" {
  location      = var.region
  repository_id = "kyltornet"
  format        = "DOCKER"
}

resource "google_secret_manager_secret" "database_url" {
  secret_id = "kyltornet-database-url"
  replication { auto {} }
}

resource "google_secret_manager_secret_version" "database_url" {
  secret      = google_secret_manager_secret.database_url.id
  secret_data = var.database_url
}

resource "google_secret_manager_secret" "resend_api_key" {
  secret_id = "kyltornet-resend-api-key"
  replication { auto {} }
}

resource "google_secret_manager_secret_version" "resend_api_key" {
  secret      = google_secret_manager_secret.resend_api_key.id
  secret_data = var.resend_api_key
}

resource "google_service_account" "worker" {
  account_id   = "kyltornet-worker"
  display_name = "Kyltornet Cloud Run worker"
}

resource "google_secret_manager_secret_iam_member" "worker_database_access" {
  secret_id = google_secret_manager_secret.database_url.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.worker.email}"
}

resource "google_secret_manager_secret_iam_member" "worker_resend_access" {
  secret_id = google_secret_manager_secret.resend_api_key.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.worker.email}"
}

resource "google_cloud_run_v2_job" "worker" {
  name     = "kyltornet-worker"
  location = var.region
  template {
    template {
      service_account = google_service_account.worker.email
      timeout         = "2700s"
      max_retries     = 1
      containers {
        image = var.image
        resources { limits = { cpu = "1", memory = "2Gi" } }
        env { name = "ALERT_FROM_EMAIL", value = var.alert_from_email }
        env { name = "WORKER_LOOKBACK_DAYS", value = "14" }
        env { name = "DATABASE_URL", value_source { secret_key_ref { secret = google_secret_manager_secret.database_url.secret_id, version = "latest" } } }
        env { name = "RESEND_API_KEY", value_source { secret_key_ref { secret = google_secret_manager_secret.resend_api_key.secret_id, version = "latest" } } }
      }
    }
  }
}

resource "google_cloud_run_v2_job_iam_member" "scheduler_invoker" {
  name     = google_cloud_run_v2_job.worker.name
  location = google_cloud_run_v2_job.worker.location
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.scheduler.email}"
}

resource "google_service_account" "scheduler" {
  account_id   = "kyltornet-scheduler"
  display_name = "Kyltornet Cloud Scheduler"
}

resource "google_cloud_scheduler_job" "daily" {
  name      = "kyltornet-daily"
  schedule  = "15 6 * * *"
  time_zone = "Europe/Stockholm"
  region    = var.region
  http_target {
    http_method = "POST"
    uri         = "https://run.googleapis.com/v2/projects/${var.project_id}/locations/${var.region}/jobs/${google_cloud_run_v2_job.worker.name}:run"
    body        = base64encode("{}")
    headers     = { "Content-Type" = "application/json" }
    oauth_token { service_account_email = google_service_account.scheduler.email }
  }
  retry_config { retry_count = 2 }
}
