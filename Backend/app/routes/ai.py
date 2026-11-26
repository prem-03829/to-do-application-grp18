import collections
import re
import time
from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.models.task import Task
from app.routes.helpers import err, uid
from app.services.ai_service import daily_plan, describe_task, parse_task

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
