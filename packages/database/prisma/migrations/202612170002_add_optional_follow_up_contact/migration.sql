ALTER TABLE "adaptive_form_responses"
  ADD COLUMN "follow_up_contact_method" VARCHAR(30),
  ADD COLUMN "follow_up_contact" VARCHAR(255),
  ADD COLUMN "follow_up_contact_consent" BOOLEAN NOT NULL DEFAULT false;
