import json
import os
from datetime import datetime
from typing import Literal, Optional

from google import genai
from google.genai import types
from pydantic import BaseModel, Field


class ParsedTaskSchema(BaseModel):
    title: str = Field(description="Clear and concise task title, between 1 and 200 characters")
    description: Optional[str] = Field(
        default="",
        description=(
            "Task description (1-2 sentences, max 300 chars). "
            "If the user gave details, preserve them. "
            "If the user gave no description, write a short, useful description of 1 to 2 sentences "
            "(maximum 300 characters) based only on the task. Do not invent facts, names, dates, numbers, or places."
        )
    )
    priority: Literal["low", "medium", "high"] = Field(default="medium", description="Priority level: low, medium, or high")
    status: Literal["pending", "in_progress", "completed"] = Field(default="pending", description="Status: pending, in_progress, or completed")
    due_date: Optional[str] = Field(default=None, description="Due date in YYYY-MM-DD format, or null if unspecified")


class TaskDescriptionSchema(BaseModel):
    description: str = Field(
        description=(
            "Short, useful description of 1 to 2 sentences (maximum 300 characters) "
            "based strictly on the task title. Do not invent facts, names, dates, numbers, or places."
        )
    )


def _get_gemini_client() -> tuple[genai.Client, str]:
    """Initialize and return the Gemini client and model name.
    
    Never logs or exposes the API key.
    """
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key or not api_key.strip():
        raise RuntimeError("GEMINI_API_KEY is not configured in the environment")

    model_name = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

    # Initialize Gemini client with 15-second timeout (15000 ms)
    client = genai.Client(
        api_key=api_key.strip(),
        http_options=types.HttpOptions(timeout=15000)
    )
    return client, model_name


def parse_task(text: str) -> dict:
    """Send user text to Gemini API and return a validated structured task dictionary.
    
    If the user's text gives no description, writes a short, useful description of
    1 to 2 sentences (maximum 300 characters) based only on the task without inventing facts.
    If details were given, keeps them.
    Timeout: 15 seconds.
    Does not persist or save anything to the database.
    Never logs or prints the API key.
    """
    client, model_name = _get_gemini_client()

    now = datetime.now()
    today_str = now.strftime("%Y-%m-%d")
    day_str = now.strftime("%A")

    prompt = (
        f"Today is {day_str}, {today_str}.\n"
        "Extract structured task details from the following user sentence into the requested JSON schema.\n"
        "Guidelines:\n"
        "- Resolve relative date terms (such as 'tomorrow', 'this Friday', 'next Monday', 'in 3 days') relative to today's date into YYYY-MM-DD format.\n"
        "- If no specific due date is mentioned, set due_date to null.\n"
        "- priority must be 'low', 'medium', or 'high'. Default to 'medium' if not mentioned.\n"
        "- status must be 'pending', 'in_progress', or 'completed'. Default to 'pending' if not mentioned.\n"
        "- title must be concise, capturing the action item (1 to 200 characters).\n"
        "- description: If the user provided details or context in the text, keep them. If the user provided no description, write a short, useful description of 1 to 2 sentences (maximum 300 characters) based only on the task. Do not invent facts, names, dates, numbers, or places that are not in the text.\n\n"
        f"User text: {text}"
    )

    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=ParsedTaskSchema,
        temperature=0.2,
    )

    response = client.models.generate_content(
        model=model_name,
        contents=prompt,
        config=config,
    )

    raw_data = None
    if hasattr(response, "parsed") and response.parsed is not None:
        if isinstance(response.parsed, BaseModel):
            raw_data = response.parsed.model_dump()
        elif isinstance(response.parsed, dict):
            raw_data = response.parsed

    if not raw_data and response.text:
        cleaned = response.text.strip()
        if cleaned.startswith("```json"):
            cleaned = cleaned[7:]
        if cleaned.startswith("```"):
            cleaned = cleaned[3:]
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3]
        raw_data = json.loads(cleaned.strip())

    if not isinstance(raw_data, dict):
        raise ValueError("AI response could not be parsed into a structured task")

    # Strict output validation
    title = str(raw_data.get("title") or "").strip()
    if not title:
        title = text.strip()[:200]
    if len(title) > 200:
        title = title[:200].strip()
    if len(title) < 1:
        raise ValueError("Task title must be between 1 and 200 characters")

    description = str(raw_data.get("description") or "").strip()
    if len(description) > 300:
        description = description[:300].strip()

    priority = str(raw_data.get("priority") or "medium").strip().lower()
    if priority not in ("low", "medium", "high"):
        priority = "medium"

    status = str(raw_data.get("status") or "pending").strip().lower()
    if status not in ("pending", "in_progress", "completed"):
        status = "pending"

    due_date = raw_data.get("due_date")
    if due_date:
        due_date_str = str(due_date).strip()
        if due_date_str:
            try:
                parsed_dt = datetime.strptime(due_date_str, "%Y-%m-%d")
                due_date = parsed_dt.strftime("%Y-%m-%d")
            except ValueError:
                due_date = None
        else:
            due_date = None
    else:
        due_date = None

    return {
        "title": title,
        "description": description,
        "priority": priority,
        "status": status,
        "due_date": due_date,
    }


def describe_task(title: str) -> str:
    """Generate a short, useful description (1-2 sentences, max 300 chars) for a task title.
    
    Uses structured JSON output.
    Rules: no invented facts, names, dates, numbers, or places.
    Treats title as untrusted input.
    Validates result before returning.
    """
    if title is None or not isinstance(title, str) or not title.strip():
        raise ValueError("Title must be a non-empty string")

    clean_title = title.strip()
    if len(clean_title) < 1 or len(clean_title) > 200:
        raise ValueError("Title must be between 1 and 200 characters")

    client, model_name = _get_gemini_client()

    prompt = (
        "Write a short, useful description (1 to 2 sentences, maximum 300 characters) for the given task title.\n"
        "Rules:\n"
        "- Base the description strictly on the task itself.\n"
        "- Do not invent facts, names, dates, numbers, or places that are not in the title.\n"
        "- Keep it clear, helpful, and concise.\n\n"
        f"Task title: {clean_title}"
    )

    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=TaskDescriptionSchema,
        temperature=0.2,
    )

    response = client.models.generate_content(
        model=model_name,
        contents=prompt,
        config=config,
    )

    raw_data = None
    if hasattr(response, "parsed") and response.parsed is not None:
        if isinstance(response.parsed, BaseModel):
            raw_data = response.parsed.model_dump()
        elif isinstance(response.parsed, dict):
            raw_data = response.parsed

    if not raw_data and response.text:
        cleaned = response.text.strip()
        if cleaned.startswith("```json"):
            cleaned = cleaned[7:]
        if cleaned.startswith("```"):
            cleaned = cleaned[3:]
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3]
        raw_data = json.loads(cleaned.strip())

    if not isinstance(raw_data, dict) or "description" not in raw_data:
        raise ValueError("AI response could not be parsed into a description")

    description = str(raw_data.get("description") or "").strip()
    if len(description) > 300:
        description = description[:300].strip()

    return description
