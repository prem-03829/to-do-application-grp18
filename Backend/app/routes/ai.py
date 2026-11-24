from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.routes.helpers import err
from app.services.ai_service import describe_task, parse_task

ai_bp = Blueprint("ai", __name__)


@ai_bp.post("/parse-task", strict_slashes=False)
@jwt_required()
def parse_task_endpoint():
    """Parse natural language task description into structured task fields using Gemini.
    
    Expects JSON body: {"text": "string up to 500 characters"}
    Returns: {"task": {"title": ..., "description": ..., "priority": ..., "status": ..., "due_date": ...}}
    Does NOT save to the database.
    """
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
