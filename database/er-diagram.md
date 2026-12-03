# Entity-Relationship (ER) Diagram: To-Do Application

This document defines the Entity-Relationship model for the `todo_db` schema.

---

## 1. Mermaid ER Diagram

```mermaid
erDiagram
    users ||--o{ categories : "creates (1:N, ON DELETE CASCADE)"
    users ||--o{ tasks : "owns (1:N, ON DELETE CASCADE)"
    categories ||--o{ tasks : "categorizes (1:N, ON DELETE SET NULL)"
    tasks ||--o{ task_reassignments : "logs (1:N, ON DELETE CASCADE)"
    users ||--o{ task_reassignments : "from_user (1:N, ON DELETE SET NULL)"
    users ||--o{ task_reassignments : "to_user (1:N, ON DELETE SET NULL)"
    users ||--o{ task_reassignments : "reassigned_by (1:N, ON DELETE SET NULL)"

    users {
        int id PK "AUTO_INCREMENT"
        varchar_100 name "NOT NULL"
        varchar_255 email "NOT NULL, UNIQUE"
        varchar_255 password_hash "NOT NULL"
        varchar_10 role "NOT NULL, DEFAULT 'user'"
    }

    categories {
        int id PK "AUTO_INCREMENT"
        int user_id FK "NOT NULL -> users.id"
        varchar_100 name "NOT NULL, UNIQUE(user_id, name)"
    }

    tasks {
        int id PK "AUTO_INCREMENT"
        int user_id FK "NOT NULL -> users.id"
        int category_id FK "NULL -> categories.id"
        varchar_200 title "NOT NULL"
        text description "NULL"
        varchar_20 status "NOT NULL, DEFAULT 'pending'"
        varchar_10 priority "NOT NULL, DEFAULT 'medium'"
        date due_date "NULL"
        datetime created_at "NOT NULL, DEFAULT CURRENT_TIMESTAMP"
    }

    task_reassignments {
        int id PK "AUTO_INCREMENT"
        int task_id FK "NOT NULL -> tasks.id"
        int from_user_id FK "NULL -> users.id"
        int to_user_id FK "NULL -> users.id"
        int reassigned_by FK "NULL -> users.id"
        varchar_255 reason "NULL"
        timestamp created_at "NOT NULL, DEFAULT CURRENT_TIMESTAMP"
    }
```

---

## 2. Relationships & Cardinality

| Relationship | Cardinality | Foreign Key | Delete Rule | Description |
| :--- | :---: | :--- | :--- | :--- |
| **users -> categories** | 1 to 0..N | `categories.user_id -> users.id` | `ON DELETE CASCADE` | Each user can create multiple categories. Removing a user deletes all their categories. |
| **users -> tasks** | 1 to 0..N | `tasks.user_id -> users.id` | `ON DELETE CASCADE` | Each user can own multiple tasks. Removing a user deletes all their tasks. |
| **categories -> tasks** | 0..1 to 0..N | `tasks.category_id -> categories.id` | `ON DELETE SET NULL` | Tasks can optionally belong to a category. Removing a category keeps the tasks intact with `category_id = NULL`. |
| **tasks -> task_reassignments** | 1 to 0..N | `task_reassignments.task_id -> tasks.id` | `ON DELETE CASCADE` | Each task can have multiple reassignment history entries. Deleting a task deletes its reassignment history. |
| **users -> task_reassignments (from)** | 0..1 to 0..N | `task_reassignments.from_user_id -> users.id` | `ON DELETE SET NULL` | Previous task owner before reassignment. Deleting the user preserves history with `from_user_id = NULL`. |
| **users -> task_reassignments (to)** | 0..1 to 0..N | `task_reassignments.to_user_id -> users.id` | `ON DELETE SET NULL` | New task owner after reassignment. Deleting the user preserves history with `to_user_id = NULL`. |
| **users -> task_reassignments (admin)** | 0..1 to 0..N | `task_reassignments.reassigned_by -> users.id` | `ON DELETE SET NULL` | Admin who performed the reassignment. Deleting the user preserves history with `reassigned_by = NULL`. |

---

## 3. Constraints & Indexes Summary

### Unique Constraints
- `users.email` (UNIQUE): Guarantees unique email addresses across all accounts.
- `categories(user_id, name)` (UNIQUE): Prevents duplicate category names for the same user while allowing different users to use identical names (e.g. both Alice and Bob can have a "Work" category).

### Check Constraints (MySQL 8.0.16+)
- `chk_users_role`: `role IN ('user', 'admin')`
- `chk_tasks_status`: `status IN ('pending', 'in_progress', 'completed')`
- `chk_tasks_priority`: `priority IN ('low', 'medium', 'high')`

### Indexes
- `idx_tasks_user_id`: `tasks(user_id)` - Fast lookups for all tasks belonging to a specific user.
- `idx_tasks_user_id_status`: `tasks(user_id, status)` - Composite index for filtered dashboard views by status (e.g., active vs. completed tasks).
- `idx_tasks_due_date`: `tasks(due_date)` - Fast sorting and range queries for upcoming or overdue deadlines.
- `idx_task_reassignments_task_created`: `task_reassignments(task_id, created_at)` - Fast chronological lookup of reassignment history for a given task.

---

## 4. How to Export to `er-diagram.png`

Whenever the schema or entity attributes are modified, re-export this diagram to `database/er-diagram.png` using any of the following methods:

### Method A: Using Mermaid CLI (`mmdc`)
```powershell
# Run using npx (requires Node.js)
npx -p @mermaid-js/mermaid-cli mmdc -i database/er-diagram.md -o database/er-diagram.png
```

### Method B: Mermaid Live Editor
1. Visit [mermaid.live](https://mermaid.live).
2. Copy the `erDiagram` code block above into the editor.
3. Click **Actions** -> **PNG** -> **Download PNG**.
4. Save the file to `database/er-diagram.png`.

### Method C: VS Code Extension
1. Install the **Markdown Preview Mermaid Support** extension.
2. Open `database/er-diagram.md` in preview mode (`Ctrl + Shift + V`).
3. Right-click the rendered diagram and select **Save image as...** -> `database/er-diagram.png`.
