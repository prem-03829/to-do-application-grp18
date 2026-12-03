-- =============================================================================
-- Migration: 002_add_task_reassignments.sql
-- Description: Create `task_reassignments` audit history table on existing databases.
--
-- WHEN TO USE THIS SCRIPT:
-- Use this migration ONLY on existing databases that already contain live data
-- (e.g. testing, staging, or production environments) to safely add the
-- task_reassignments table without dropping tables or losing existing records.
--
-- WHEN NOT TO USE:
-- Do NOT use this script on fresh database setups. Use `database/schema.sql`
-- instead, which creates the complete and current schema from scratch.
-- =============================================================================

CREATE TABLE IF NOT EXISTS task_reassignments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    task_id INT NOT NULL,
    from_user_id INT NULL,
    to_user_id INT NULL,
    reassigned_by INT NULL,
    reason VARCHAR(255) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_task_reassignments_task FOREIGN KEY (task_id)
        REFERENCES tasks (id) ON DELETE CASCADE,
    CONSTRAINT fk_task_reassignments_from_user FOREIGN KEY (from_user_id)
        REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_task_reassignments_to_user FOREIGN KEY (to_user_id)
        REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_task_reassignments_reassigned_by FOREIGN KEY (reassigned_by)
        REFERENCES users (id) ON DELETE SET NULL,
    INDEX idx_task_reassignments_task_created (task_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
