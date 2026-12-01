-- =============================================================================
-- Migration 004: Multi-Semester Class Groups
-- Replaces single-group-per-course uniqueness with (course_id, semester, academic_year)
-- so courses can host separate class groups across semesters/years.
-- =============================================================================

ALTER TABLE class_group DROP CONSTRAINT IF EXISTS class_group_course_id_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'uq_class_group_course_term'
      AND conrelid = 'class_group'::regclass
  ) THEN
    ALTER TABLE class_group
      ADD CONSTRAINT uq_class_group_course_term
      UNIQUE (course_id, semester, academic_year);
  END IF;
END
$$;
