import collections
import datetime
import re
import time
from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required
from sqlalchemy import case, func

from app.database import db
from app.models.task import Task
from app.models.user import User
from app.routes.helpers import err, uid
from app.services.ai_service import admin_summary, classify_message, daily_plan, describe_task, parse_task
from app.services.auth_service import get_user_by_id

ai_bp = Blueprint("ai", __name__)

# In-memory per-user rate limit tracking: user_id -> list of request timestamps in seconds
_user_request_timestamps = collections.defaultdict(list)
RATE_LIMIT_WINDOW = 60  # seconds
MAX_REQUESTS_PER_WINDOW = 10


def _check_rate_limit(user_id: int):
    """Check if the user exceeded MAX_REQUESTS_PER_WINDOW in the last RATE_LIMIT_WINDOW seconds.
    Returns error response tuple if exceeded, else None.
    """
    now = time.time()
    cutoff = now - RATE_LIMIT_WINDOW
    timestamps = [ts for ts in _user_request_timestamps[user_id] if ts > cutoff]
    if len(timestamps) >= MAX_REQUESTS_PER_WINDOW:
        _user_request_timestamps[user_id] = timestamps
        return err("Rate limit exceeded. Maximum 10 requests per minute.", 429)
    timestamps.append(now)
    _user_request_timestamps[user_id] = timestamps
    return None


@ai_bp.post("/parse-task", strict_slashes=False)
@jwt_required()
def parse_task_endpoint():
    """Parse natural language task description into structured task fields using Gemini.
    
    Expects JSON body: {"text": "string up to 500 characters"}
    Returns: {"task": {"title": ..., "description": ..., "priority": ..., "status": ..., "due_date": ...}}
    Does NOT save to the database.
    """
    limit_err = _check_rate_limit(uid())
    if limit_err:
        return limit_err

    body = request.get_json(silent=True) or {}
    text = body.get("text")

    if text is None or not isinstance(text, str) or not text.strip():
        return err("The 'text' field is required and must be a non-empty string.", 400)

    clean_text = text.strip()
    if len(clean_text) > 500:
        return err("The 'text' field must not exceed 500 characters.", 400)

    try:
        parsed = parse_task(clean_text)
        return jsonify(task=parsed), 200
    except ValueError as e:
        return err(str(e), 400)
    except Exception as e:
        # Never log or expose API keys or internal stack traces
        return err(f"AI parsing failed: {str(e)}", 502)


@ai_bp.post("/describe-task", strict_slashes=False)
@jwt_required()
def describe_task_endpoint():
    """Generate a short description for a given task title using Gemini.
    
    Expects JSON body: {"title": "string 1 to 200 characters"}
    Returns: {"description": "string up to 300 characters"}
    Does NOT save to the database.
    """
    limit_err = _check_rate_limit(uid())
    if limit_err:
        return limit_err

    body = request.get_json(silent=True) or {}
    title = body.get("title")

    if title is None or not isinstance(title, str) or not title.strip():
        return err("The 'title' field is required and must be a non-empty string.", 400)

    clean_title = title.strip()
    if len(clean_title) < 1 or len(clean_title) > 200:
        return err("The 'title' field must be between 1 and 200 characters.", 400)

    try:
        desc = describe_task(clean_title)
        return jsonify(description=desc), 200
    except ValueError as e:
        return err(str(e), 400)
    except Exception as e:
        # Never log or expose API keys or internal stack traces
        return err(f"AI description generation failed: {str(e)}", 502)


@ai_bp.post("/daily-plan", strict_slashes=False)
@jwt_required()
def daily_plan_endpoint():
    """Generate a realistic daily timetable from the user's uncompleted tasks.
    
    Optional JSON body:
      - startTime: "HH:MM" (default "09:00")
      - endTime: "HH:MM" (default "18:00")
    
    Returns:
      {"plan": [...], "summary": "...", "provider": "groq"|"gemini"}
    Does NOT save anything to the database.
    """
    current_uid = uid()
    limit_err = _check_rate_limit(current_uid)
    if limit_err:
        return limit_err

    body = request.get_json(silent=True) or {}
    start_time = str(body.get("startTime") or "09:00").strip()
    end_time = str(body.get("endTime") or "18:00").strip()

    time_regex = r"^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$"
    if not re.match(time_regex, start_time):
        return err("startTime must be a valid time in HH:MM format (00:00 to 23:59)", 400)
    if not re.match(time_regex, end_time):
        return err("endTime must be a valid time in HH:MM format (00:00 to 23:59)", 400)

    s_h, s_m = map(int, start_time.split(":"))
    e_h, e_m = map(int, end_time.split(":"))
    s_total = s_h * 60 + s_m
    e_total = e_h * 60 + e_m

    if e_total <= s_total:
        return err("endTime must be after startTime", 400)

    if (e_total - s_total) > 14 * 60:
        return err("Time window cannot exceed 14 hours", 400)

    # Standardize time strings to HH:MM (e.g. 9:00 -> 09:00)
    start_time = f"{s_h:02d}:{s_m:02d}"
    end_time = f"{e_h:02d}:{e_m:02d}"

    # Load caller's uncompleted tasks (never other users' tasks), max 30
    user_tasks = (
        Task.query.filter(Task.user_id == current_uid, Task.status != "completed")
        .order_by(Task.due_date.is_(None), Task.due_date.asc(), Task.created_at.desc())
        .limit(30)
        .all()
    )

    if not user_tasks:
        return jsonify(
            plan=[],
            summary="You have no pending tasks to schedule. Enjoy your free day!",
            provider="none",
        ), 200

    tasks_payload = [
        {
            "id": t.id,
            "title": t.title,
            "description": t.description,
            "priority": t.priority,
            "status": t.status,
            "due_date": t.due_date.isoformat() if t.due_date else None,
        }
        for t in user_tasks
    ]

    try:
        result = daily_plan(tasks_payload, start_time=start_time, end_time=end_time)
        return jsonify(result), 200
    except ValueError as e:
        return err(str(e), 400)
    except Exception as e:
        # Never log or expose API keys or internal stack traces
        return err(f"Daily plan generation failed: {str(e)}", 502)


@ai_bp.get("/admin-summary", strict_slashes=False)
@jwt_required()
def admin_summary_endpoint():
    """Generate an executive AI summary of team progress and workload for administrators.
    
    - Requires valid JWT and caller must have role 'admin' in the database (403 otherwise).
    - Rate limited using the existing per-user AI rate limit.
    - Aggregates metrics using MySQL-compatible SQL queries without loading task titles/descriptions.
    - Returns {"summary": {...}, "stats": {...}, "provider": "..."}.
    - Does NOT save anything to the database.
    """
    current_uid = uid()
    caller = get_user_by_id(current_uid)
    if not caller or caller.role != "admin":
        return err("Admin access only", 403)

    limit_err = _check_rate_limit(current_uid)
    if limit_err:
        return limit_err

    # Query all non-admin users
    non_admin_users = User.query.filter(User.role == "user").order_by(User.name.asc()).all()

    today_date = datetime.date.today()

    if not non_admin_users:
        stats_payload = {
            "totals": {
                "totalUsers": 0,
                "totalTasks": 0,
                "pending": 0,
                "in_progress": 0,
                "completed": 0,
                "overdue": 0,
                "completionRate": 0,
            },
            "users": [],
        }
        return jsonify(
            summary={
                "headline": "No registered team members found to summarize.",
                "highlights": [
                    "There are currently 0 non-admin team members registered.",
                    "No task workloads are active.",
                    "System is ready for team onboarding.",
                ],
                "needsAttention": [],
            },
            stats=stats_payload,
            provider="none",
        ), 200

    user_ids = [u.id for u in non_admin_users]

    # MySQL-compatible aggregation using conditional counts
    # Overdue: due_date is not null, due_date < today_date, and status != 'completed'
    agg_query = (
        db.session.query(
            Task.user_id,
            func.count(Task.id).label("total"),
            func.sum(case((Task.status == "pending", 1), else_=0)).label("pending"),
            func.sum(case((Task.status == "in_progress", 1), else_=0)).label("in_progress"),
            func.sum(case((Task.status == "completed", 1), else_=0)).label("completed"),
            func.sum(
                case(
                    (
                        (Task.due_date.isnot(None))
                        & (Task.due_date < today_date)
                        & (Task.status != "completed"),
                        1,
                    ),
                    else_=0,
                )
            ).label("overdue"),
        )
        .filter(Task.user_id.in_(user_ids))
        .group_by(Task.user_id)
        .all()
    )

    agg_by_user = {row[0]: row for row in agg_query}

    users_stats = []
    tot_tasks = 0
    tot_pending = 0
    tot_in_progress = 0
    tot_completed = 0
    tot_overdue = 0

    for u in non_admin_users:
        row = agg_by_user.get(u.id)
        if row:
            t_count = int(row.total or 0)
            p_count = int(row.pending or 0)
            ip_count = int(row.in_progress or 0)
            c_count = int(row.completed or 0)
            od_count = int(row.overdue or 0)
        else:
            t_count = p_count = ip_count = c_count = od_count = 0

        tot_tasks += t_count
        tot_pending += p_count
        tot_in_progress += ip_count
        tot_completed += c_count
        tot_overdue += od_count

        users_stats.append({
            "id": str(u.id),
            "name": u.name,
            "total": t_count,
            "pending": p_count,
            "in_progress": ip_count,
            "completed": c_count,
            "overdue": od_count,
        })

    completion_rate = round((tot_completed / tot_tasks) * 100) if tot_tasks > 0 else 0

    totals_stats = {
        "totalUsers": len(non_admin_users),
        "totalTasks": tot_tasks,
        "pending": tot_pending,
        "in_progress": tot_in_progress,
        "completed": tot_completed,
        "overdue": tot_overdue,
        "completionRate": completion_rate,
    }

    stats_payload = {
        "totals": totals_stats,
        "users": users_stats,
    }

    # If no tasks exist at all, return friendly summary directly without calling AI
    if tot_tasks == 0:
        return jsonify(
            summary={
                "headline": f"All {len(non_admin_users)} team members have a clean slate with 0 tasks logged.",
                "highlights": [
                    f"There are {len(non_admin_users)} active team members ready for task allocation.",
                    "No pending or overdue workloads currently exist.",
                    "Team backlog is completely clear.",
                ],
                "needsAttention": [],
            },
            stats=stats_payload,
            provider="none",
        ), 200

    try:
        result = admin_summary(stats_payload)
        return jsonify(
            summary=result["summary"],
            stats=stats_payload,
            provider=result["provider"],
        ), 200
    except ValueError as e:
        return err(str(e), 400)
    except Exception as e:
        # Never log or expose API keys or internal stack traces
        return err(f"Admin summary generation failed: {str(e)}", 502)


@ai_bp.post("/assistant", strict_slashes=False)
@jwt_required()
def assistant_endpoint():
    """AI Assistant endpoint for floating chat interactions.
    
    Expects JSON body: {"message": "string 1 to 500 characters"}
    Subject to per-user rate limiting (10 req/min).
    Behavior:
      - Classifies message into add_task, daily_plan, or other.
      - If add_task: calls parse_task on the message and returns {"intent": "add_task", "task": {...}, "provider": "..."}
      - If daily_plan: returns {"intent": "daily_plan"}
      - If other: returns {"intent": "other", "reply": "...", "provider": "..."}
    Does NOT save anything to the database.
    """
    current_uid = uid()
    limit_err = _check_rate_limit(current_uid)
    if limit_err:
        return limit_err

    body = request.get_json(silent=True) or {}
    message = body.get("message")

    if message is None or not isinstance(message, str):
        return err("The 'message' field is required and must be a string.", 400)

    clean_message = message.strip()
    if len(clean_message) < 1 or len(clean_message) > 500:
        return err("The 'message' field must be between 1 and 500 characters.", 400)

    try:
        classification = classify_message(clean_message)
        intent = classification.get("intent", "other")
        provider = classification.get("provider", "gemini")

        if intent == "add_task":
            # Parse task details from message
            parsed_task = parse_task(clean_message)
            return jsonify(
                intent="add_task",
                task=parsed_task,
                provider=provider,
            ), 200

        if intent == "daily_plan":
            return jsonify(
                intent="daily_plan",
            ), 200

        # other intent
        reply = classification.get(
            "reply",
            "I can help you add tasks and plan your day. Try saying 'Add a task' or 'Plan my day'."
        )
        return jsonify(
            intent="other",
            reply=reply,
            provider=provider,
        ), 200

    except ValueError as e:
        return err(str(e), 400)
    except Exception as e:
        # Never log or expose API keys or internal stack traces
        return err(f"Assistant request failed: {str(e)}", 502)
