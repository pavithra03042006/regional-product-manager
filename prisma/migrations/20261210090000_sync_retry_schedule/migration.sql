ALTER TABLE "sync_jobs" ADD COLUMN "next_attempt_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "sync_jobs_region_code_status_next_attempt_at_idx" ON "sync_jobs" ("region_code", "status", "next_attempt_at");
