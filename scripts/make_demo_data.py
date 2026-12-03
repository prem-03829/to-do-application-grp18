"""Generate database/demo_data.sql: demo users, categories and tasks that can really log in.

Run it from the Backend virtual environment (it needs Werkzeug, which Flask installs):

    cd Backend
    source .venv/Scripts/activate
    python ../scripts/make_demo_data.py            # demo password: Demo@123
    python ../scripts/make_demo_data.py MyPass123  # or choose your own

Then load it into MySQL (Git Bash, from the repo root):

    mysql -u root -p todo_db < database/demo_data.sql

The admin account is NOT touched here: the backend creates it on first start.
Re-running the SQL is safe: it deletes the demo users (and, by CASCADE, their
categories and tasks) and creates them again with dates relative to today.
Do not commit database/demo_data.sql (it contains a password hash).
"""

import sys
from pathlib import Path

from werkzeug.security import generate_password_hash

PASSWORD = sys.argv[1] if len(sys.argv) > 1 else "Demo@123"

if len(PASSWORD) < 6:
    sys.exit("Password must be at least 6 characters (the app requires this).")

# (name, email, categories, tasks)
# task = (title, description, status, priority, due in days from today or None,
#         category name or None, created N days ago)
USERS = [
    (
        "Alice",
        "alice@example.com",
        ["Work", "Personal"],
        [
            (
                "Finish quarterly report",
                "Collect numbers from all teams and draft the summary",
                "in_progress",
                "high",
                2,
                "Work",
                4,
            ),
            (
                "Send invoice to client",
                "Invoice for the October project milestone",
                "pending",
                "high",
                0,
                "Work",
                2,
            ),
            (
                "Update project board",
                "Move finished cards and close old tickets",
                "completed",
                "low",
                -2,
                "Work",
                6,
            ),
            ("Book dentist appointment", None, "pending", "medium", 5, "Personal", 3),
            (
                "Buy birthday gift",
                "Something for Sam, under 2000 rupees",
                "completed",
                "medium",
                -1,
                "Personal",
                5,
            ),
            (
                "Renew gym membership",
                "Offer ends this week",
                "pending",
                "low",
                -3,
                "Personal",
                8,
            ),
        ],
    ),
    (
        "Sam",
        "sam@example.com",
        ["Study", "Work"],
        [
            (
                "Revise database normalisation",
                "1NF to 3NF with examples",
                "in_progress",
                "high",
                1,
                "Study",
                3,
            ),
            (
                "Practice SQL joins",
                "Ten exercises on inner and left joins",
                "pending",
                "medium",
                3,
                "Study",
                2,
            ),
            ("Submit lab record", None, "completed", "high", -4, "Study", 9),
            (
                "Prepare internship presentation",
                "Ten slides, demo included",
                "pending",
                "high",
                6,
                "Work",
                1,
            ),
            (
                "Fix login page bug",
                "Error message does not clear after a retry",
                "in_progress",
                "medium",
                0,
                "Work",
                2,
            ),
        ],
    ),
    (
        "Harry",
        "harry@example.com",
        ["Home", "Study"],
        [
            (
                "Plan weekly groceries",
                "Vegetables, milk, rice, and snacks",
                "pending",
                "low",
                1,
                "Home",
                1,
            ),
            ("Clean the study room", None, "completed", "low", -2, "Home", 5),
            (
                "Read operating systems chapter 5",
                "Process scheduling and deadlocks",
                "in_progress",
                "medium",
                2,
                "Study",
                3,
            ),
            (
                "Write assignment summary",
                "Two pages on virtual memory",
                "pending",
                "high",
                4,
                "Study",
                2,
            ),
            (
                "Pay electricity bill",
                "Due at the end of the week",
                "pending",
                "high",
                -1,
                "Home",
                7,
            ),
        ],
    ),
    (
        "Phil",
        "phil@example.com",
        ["Fitness", "Work"],
        [
            (
                "Morning run",
                "5 km at an easy pace",
                "completed",
                "low",
                -1,
                "Fitness",
                2,
            ),
            ("Plan next month workouts", None, "pending", "medium", 7, "Fitness", 1),
            (
                "Review pull request",
                "Check tests and naming before approving",
                "in_progress",
                "high",
                0,
                "Work",
                1,
            ),
            (
                "Write release notes",
                "Summarise this sprint for the team",
                "pending",
                "medium",
                3,
                "Work",
                2,
            ),
        ],
    ),
    (
        "Jake",
        "jake@example.com",
        ["Work", "Personal"],
        [
            (
                "Prepare demo for the meeting",
                "Rehearse the user and admin flows once",
                "in_progress",
                "high",
                1,
                "Work",
                2,
            ),
            ("Update README screenshots", None, "pending", "medium", 2, "Work", 1),
            (
                "Back up laptop files",
                "Copy project folders to an external drive",
                "pending",
                "medium",
                -1,
                "Work",
                6,
            ),
            (
                "Call the bank",
                "Ask about the new debit card",
                "pending",
                "low",
                3,
                "Personal",
                2,
            ),
            ("Fix bike tyre", None, "completed", "low", -2, "Personal", 5),
        ],
    ),
]

VALID_STATUS = {"pending", "in_progress", "completed"}
VALID_PRIORITY = {"low", "medium", "high"}


def q(text):
    """SQL string literal (single quotes doubled)."""
    return "'" + text.replace("'", "''") + "'"


def date_expr(days):
    if days is None:
        return "NULL"
    if days == 0:
        return "CURDATE()"
    unit = "DATE_ADD" if days > 0 else "DATE_SUB"
    return f"{unit}(CURDATE(), INTERVAL {abs(days)} DAY)"


password_hash = generate_password_hash(PASSWORD)
lines = [
    "-- Demo users, categories and tasks. Generated by scripts/make_demo_data.py.",
    "-- Do not commit this file (it contains a password hash).",
    "-- Safe to re-run: it removes the demo users first (CASCADE removes their data).",
    "",
    "DELETE FROM users WHERE email IN (",
    ",\n".join(f"    {q(email)}" for _, email, _, _ in USERS),
    ");",
    "",
]

for index, (name, email, categories, tasks) in enumerate(USERS, start=1):
    lines += [
        f"-- {name}",
        f"INSERT INTO users (name, email, password_hash, role) VALUES ({q(name)}, {q(email)}, {q(password_hash)}, 'user');",
        f"SET @u{index} = (SELECT id FROM users WHERE email = {q(email)});",
        "INSERT INTO categories (user_id, name) VALUES",
        ",\n".join(f"    (@u{index}, {q(c)})" for c in categories) + ";",
    ]
    for c_index, c in enumerate(categories, start=1):
        lines.append(
            f"SET @c{index}_{c_index} = (SELECT id FROM categories WHERE user_id = @u{index} AND name = {q(c)});"
        )
    rows = []
    for title, description, status, priority, due, category, created in tasks:
        assert status in VALID_STATUS, status
        assert priority in VALID_PRIORITY, priority
        assert category is None or category in categories, category
        category_ref = (
            "NULL"
            if category is None
            else f"@c{index}_{categories.index(category) + 1}"
        )
        rows.append(
            f"    (@u{index}, {category_ref}, {q(title)}, {q(description) if description else 'NULL'}, "
            f"{q(status)}, {q(priority)}, {date_expr(due)}, DATE_SUB(NOW(), INTERVAL {created} DAY))"
        )
    lines += [
        "INSERT INTO tasks (user_id, category_id, title, description, status, priority, due_date, created_at) VALUES",
        ",\n".join(rows) + ";",
        "",
    ]

lines += [
    "-- Quick check",
    "SELECT u.name, u.email, u.role, COUNT(t.id) AS tasks",
    "FROM users u LEFT JOIN tasks t ON t.user_id = u.id",
    "GROUP BY u.id ORDER BY u.id;",
    "",
]

output = Path(__file__).resolve().parent.parent / "database" / "demo_data.sql"
output.write_text("\n".join(lines), encoding="utf-8")

print(f"Wrote {output}")
print()
print("Demo logins (same password for all):")
for name, email, _, _ in USERS:
    print(f"  {email}")
print(f"  password: {PASSWORD}")
print()
print(
    "Admin: created by the backend on first start (ADMIN_EMAIL / ADMIN_PASSWORD in Backend/.env)."
)
