CREATE TABLE "adaptive_forms" (
  "id" TEXT NOT NULL,
  "form_code" VARCHAR(40) NOT NULL,
  "stage" VARCHAR(20) NOT NULL,
  "service_domain" VARCHAR(120) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'draft',
  "current_version" INTEGER NOT NULL DEFAULT 1,
  "created_by" INTEGER,
  "metadata" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "adaptive_forms_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "adaptive_form_versions" (
  "id" TEXT NOT NULL,
  "form_id" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "schema_version" VARCHAR(20) NOT NULL,
  "prompt_version" VARCHAR(60),
  "provider" VARCHAR(40),
  "model_id" VARCHAR(120),
  "status" VARCHAR(20) NOT NULL DEFAULT 'draft',
  "payload" JSONB NOT NULL,
  "approved_at" TIMESTAMP(3),
  "published_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "adaptive_form_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "adaptive_form_reviews" (
  "id" SERIAL NOT NULL,
  "version_id" TEXT NOT NULL,
  "reviewer_id" INTEGER,
  "action" VARCHAR(20) NOT NULL,
  "note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "adaptive_form_reviews_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "adaptive_form_distributions" (
  "id" TEXT NOT NULL,
  "version_id" TEXT NOT NULL,
  "token_hash" VARCHAR(64) NOT NULL,
  "token_suffix" VARCHAR(8) NOT NULL,
  "target_group" VARCHAR(50),
  "status" VARCHAR(20) NOT NULL DEFAULT 'active',
  "expires_at" TIMESTAMP(3),
  "feedback_batch_id" INTEGER NOT NULL,
  "response_count" INTEGER NOT NULL DEFAULT 0,
  "created_by" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closed_at" TIMESTAMP(3),
  CONSTRAINT "adaptive_form_distributions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "adaptive_form_responses" (
  "id" TEXT NOT NULL,
  "distribution_id" TEXT NOT NULL,
  "version_id" TEXT NOT NULL,
  "respondent_group" VARCHAR(50),
  "feedback_record_id" INTEGER,
  "answers" JSONB NOT NULL,
  "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "adaptive_form_responses_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "adaptive_form_answers" (
  "id" SERIAL NOT NULL,
  "response_id" TEXT NOT NULL,
  "question_id" VARCHAR(80) NOT NULL,
  "value" JSONB NOT NULL,
  CONSTRAINT "adaptive_form_answers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "adaptive_forms_form_code_key" ON "adaptive_forms"("form_code");
CREATE INDEX "adaptive_forms_stage_status_idx" ON "adaptive_forms"("stage", "status");
CREATE INDEX "adaptive_forms_created_by_idx" ON "adaptive_forms"("created_by");
CREATE UNIQUE INDEX "adaptive_form_versions_form_id_version_key" ON "adaptive_form_versions"("form_id", "version");
CREATE INDEX "adaptive_form_versions_status_idx" ON "adaptive_form_versions"("status");
CREATE INDEX "adaptive_form_reviews_version_id_created_at_idx" ON "adaptive_form_reviews"("version_id", "created_at");
CREATE INDEX "adaptive_form_reviews_reviewer_id_idx" ON "adaptive_form_reviews"("reviewer_id");
CREATE UNIQUE INDEX "adaptive_form_distributions_token_hash_key" ON "adaptive_form_distributions"("token_hash");
CREATE INDEX "adaptive_form_distributions_version_id_status_idx" ON "adaptive_form_distributions"("version_id", "status");
CREATE INDEX "adaptive_form_distributions_feedback_batch_id_idx" ON "adaptive_form_distributions"("feedback_batch_id");
CREATE UNIQUE INDEX "adaptive_form_responses_feedback_record_id_key" ON "adaptive_form_responses"("feedback_record_id");
CREATE INDEX "adaptive_form_responses_version_id_submitted_at_idx" ON "adaptive_form_responses"("version_id", "submitted_at");
CREATE INDEX "adaptive_form_responses_distribution_id_submitted_at_idx" ON "adaptive_form_responses"("distribution_id", "submitted_at");
CREATE INDEX "adaptive_form_answers_response_id_idx" ON "adaptive_form_answers"("response_id");

ALTER TABLE "adaptive_form_versions" ADD CONSTRAINT "adaptive_form_versions_form_id_fkey"
FOREIGN KEY ("form_id") REFERENCES "adaptive_forms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "adaptive_form_reviews" ADD CONSTRAINT "adaptive_form_reviews_version_id_fkey"
FOREIGN KEY ("version_id") REFERENCES "adaptive_form_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "adaptive_form_distributions" ADD CONSTRAINT "adaptive_form_distributions_version_id_fkey"
FOREIGN KEY ("version_id") REFERENCES "adaptive_form_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "adaptive_form_responses" ADD CONSTRAINT "adaptive_form_responses_distribution_id_fkey"
FOREIGN KEY ("distribution_id") REFERENCES "adaptive_form_distributions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "adaptive_form_responses" ADD CONSTRAINT "adaptive_form_responses_version_id_fkey"
FOREIGN KEY ("version_id") REFERENCES "adaptive_form_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "adaptive_form_answers" ADD CONSTRAINT "adaptive_form_answers_response_id_fkey"
FOREIGN KEY ("response_id") REFERENCES "adaptive_form_responses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
