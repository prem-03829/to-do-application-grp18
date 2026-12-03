from unittest.mock import patch
import pytest
from app.models.task import Task


def test_assistant_requires_token(client):
    """Calling POST /api/ai/assistant without token returns 401."""
    resp = client.post("/api/ai/assistant", json={"message": "Plan my day"})
    assert resp.status_code == 401


def test_assistant_message_validation(auth_helper, client):
    """Empty or too long message returns 400."""
    user = auth_helper.register_and_login("AI User", "aiuser1@example.com", "Password123")

    # Empty message
    resp1 = client.post("/api/ai/assistant", headers=user["headers"], json={"message": ""})
    assert resp1.status_code == 400

    # None or missing message
    resp2 = client.post("/api/ai/assistant", headers=user["headers"], json={})
    assert resp2.status_code == 400

    # Over 500 characters
    long_msg = "x" * 501
    resp3 = client.post("/api/ai/assistant", headers=user["headers"], json={"message": long_msg})
    assert resp3.status_code == 400


def test_assistant_intent_add_task(app, auth_helper, client):
    """When message intent is add_task, parses task details and returns without saving."""
    user = auth_helper.register_and_login("AI User 2", "aiuser2@example.com", "Password123")

    mock_classification = {"intent": "add_task", "reply": "", "provider": "gemini"}
    mock_parsed_task = {
        "title": "Submit project report",
        "description": "Finalize draft and submit",
        "priority": "high",
        "status": "pending",
        "due_date": "2026-12-05",
    }

    with patch("app.routes.ai.classify_message", return_value=mock_classification) as mock_classify, \
         patch("app.routes.ai.parse_task", return_value=mock_parsed_task) as mock_parse:
        resp = client.post(
            "/api/ai/assistant",
            headers=user["headers"],
            json={"message": "Submit project report by Friday, high priority"}
        )

    assert resp.status_code == 200
    data = resp.get_json()
    assert data["intent"] == "add_task"
    assert data["task"]["title"] == "Submit project report"
    assert data["task"]["priority"] == "high"
    assert data["provider"] == "gemini"

    # Verify nothing was saved in the database
    with app.app_context():
        tasks_in_db = Task.query.filter_by(user_id=user["user"]["id"]).all()
        assert len(tasks_in_db) == 0


def test_assistant_intent_daily_plan(auth_helper, client):
    """When message intent is daily_plan, returns intent daily_plan."""
    user = auth_helper.register_and_login("AI User 3", "aiuser3@example.com", "Password123")

    mock_classification = {"intent": "daily_plan", "reply": "", "provider": "gemini"}

    with patch("app.routes.ai.classify_message", return_value=mock_classification):
        resp = client.post(
            "/api/ai/assistant",
            headers=user["headers"],
            json={"message": "Plan my schedule for today"}
        )

    assert resp.status_code == 200
    data = resp.get_json()
    assert data["intent"] == "daily_plan"


def test_assistant_intent_other(auth_helper, client):
    """When message intent is other, returns reply text."""
    user = auth_helper.register_and_login("AI User 4", "aiuser4@example.com", "Password123")

    mock_classification = {
        "intent": "other",
        "reply": "I can help you add tasks and plan your day.",
        "provider": "gemini"
    }

    with patch("app.routes.ai.classify_message", return_value=mock_classification):
        resp = client.post(
            "/api/ai/assistant",
            headers=user["headers"],
            json={"message": "Hello, how are you?"}
        )

    assert resp.status_code == 200
    data = resp.get_json()
    assert data["intent"] == "other"
    assert "add tasks and plan your day" in data["reply"]


def test_assistant_invalid_intent_defaults_to_other(auth_helper, client):
    """Unknown intent from classifier defaults to other."""
    user = auth_helper.register_and_login("AI User 5", "aiuser5@example.com", "Password123")

    # The service validate/defaults unknown values to other
    with patch("app.services.ai_service._call_gemini_classify", return_value={"intent": "unknown_random_action", "reply": ""}):
        resp = client.post(
            "/api/ai/assistant",
            headers=user["headers"],
            json={"message": "What is the weather?"}
        )

    assert resp.status_code == 200
    data = resp.get_json()
    assert data["intent"] == "other"
    assert data["reply"] != ""


def test_assistant_groq_fallback(auth_helper, client):
    """When Gemini classification fails, falls back to Groq."""
    user = auth_helper.register_and_login("AI User 6", "aiuser6@example.com", "Password123")

    mock_groq_result = {
        "intent": "daily_plan",
        "reply": "",
    }

    with patch("app.services.ai_service._call_gemini_classify", side_effect=Exception("Gemini quota exceeded")), \
         patch("app.services.ai_service._call_groq_classify", return_value=mock_groq_result):
        resp = client.post(
            "/api/ai/assistant",
            headers=user["headers"],
            json={"message": "Schedule my day"}
        )

    assert resp.status_code == 200
    data = resp.get_json()
    assert data["intent"] == "daily_plan"


def test_assistant_both_providers_fail_returns_502(auth_helper, client):
    """When all AI providers fail, returns 502."""
    user = auth_helper.register_and_login("AI User 7", "aiuser7@example.com", "Password123")

    with patch("app.services.ai_service._call_gemini_classify", side_effect=Exception("Gemini down")), \
         patch("app.services.ai_service._call_groq_classify", side_effect=Exception("Groq down")):
        resp = client.post(
            "/api/ai/assistant",
            headers=user["headers"],
            json={"message": "Add a task"}
        )

    assert resp.status_code == 502
    assert "Assistant request failed" in resp.get_json().get("error", "")
