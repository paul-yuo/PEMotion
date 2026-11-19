-- Migration: Add Facial Identity Verification fields for 1:1 biometric matching
-- Manuscript reference: Chapter 1 (Objective 1b), Chapter 2 (FaceNet / MobileFaceNets), Chapter 3 (System Architecture & Figure 2 Flowchart)

-- 1. Extend profiles with numerical facial feature vector embeddings
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS face_embedding jsonb DEFAULT NULL,
ADD COLUMN IF NOT EXISTS face_enrolled_at timestamptz DEFAULT NULL;

-- 2. Extend submissions with biometric verification status and match confidence
ALTER TABLE public.submissions
ADD COLUMN IF NOT EXISTS facial_verification_status text DEFAULT 'verified',
ADD COLUMN IF NOT EXISTS facial_match_confidence numeric DEFAULT NULL;

-- 3. Document table columns for compliance with thesis privacy specs (never store plain face images)
COMMENT ON COLUMN public.profiles.face_embedding IS 'Normalized 128-d numerical biometric feature vector embedding for 1:1 facial identity matching. Never stores raw biometric images.';
COMMENT ON COLUMN public.profiles.face_enrolled_at IS 'Timestamp of baseline multi-sample facial biometric enrollment.';
COMMENT ON COLUMN public.submissions.facial_verification_status IS 'Identity verification outcome: verified, failed, or bypassed_review.';
COMMENT ON COLUMN public.submissions.facial_match_confidence IS 'Biometric match confidence percentage (0-100%) against enrolled profile embedding.';
