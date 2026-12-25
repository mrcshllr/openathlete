-- Selfhost: nothing to do. This instance ran the plan library under the pull
-- request's first migration names (20261113180000_training_plan_library and
-- 20261118090000_training_plan_apply_job), which leave the same schema: main's
-- version would create types and tables that exist, and fail
SELECT 1;
