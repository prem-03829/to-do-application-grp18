import pytest


def test_admin_endpoints_blocked_for_normal_users(auth_helper, client):
    """A normal user must receive 403 on all admin endpoints."""
    user = auth_helper.register_and_login("Normal User", "normal@example.com", "Password123")
    headers = user["headers"]

    admin_urls = [
        "/api/admin/users",
        "/api/admin/tasks",
        "/api/admin/stats",
        "/api/admin/users/1/tasks",
        "/api/admin/team-progress"
    ]
    for url in admin_urls:
        resp = client.get(url, headers=headers)
        assert resp.status_code == 403, f"Expected 403 for normal user on {url}, got {resp.status_code}"
        assert "Admin access only" in resp.get_json().get("error", "")


def test_admin_endpoints_require_token(client):
    """Admin endpoints without authentication must return 401."""
    admin_urls = [
        "/api/admin/users",
        "/api/admin/tasks",
        "/api/admin/stats",
        "/api/admin/team-progress"
    ]
    for url in admin_urls:
        resp = client.get(url)
        assert resp.status_code == 401


def test_admin_view_all_users_and_tasks(auth_helper, admin_headers, client):
    """Admin can list all registered standard users with their task counts."""
    # Create two standard users with tasks
    u1 = auth_helper.register_and_login("Alice", "alice_admin@example.com", "Password123")
    u2 = auth_helper.register_and_login("Bob", "bob_admin@example.com", "Password123")

    client.post("/api/tasks", headers=u1["headers"], json={"title": "A Task 1", "status": "completed"})
    client.post("/api/tasks", headers=u1["headers"], json={"title": "A Task 2", "status": "pending"})
    client.post("/api/tasks", headers=u2["headers"], json={"title": "B Task 1", "status": "in_progress"})

    # Admin calls /api/admin/users
    resp = client.get("/api/admin/users", headers=admin_headers)
    assert resp.status_code == 200
    users = resp.get_json()
    assert len(users) == 2

    alice_entry = next(u for u in users if u["email"] == "alice_admin@example.com")
    assert alice_entry["totalTasks"] == 2
    assert alice_entry["completed"] == 1
    assert alice_entry["pending"] == 1
    assert alice_entry["completionRate"] == 50

    bob_entry = next(u for u in users if u["email"] == "bob_admin@example.com")
    assert bob_entry["totalTasks"] == 1
    assert bob_entry["inProgress"] == 1
    assert bob_entry["completed"] == 0
    assert bob_entry["completionRate"] == 0


def test_admin_view_specific_user_tasks(auth_helper, admin_headers, client):
    """Admin can view tasks of a specific user with optional status filter."""
    u = auth_helper.register_and_login("Charlie", "charlie_admin@example.com", "Password123")
    u_id = u["user"]["id"]

    client.post("/api/tasks", headers=u["headers"], json={"title": "Work 1", "status": "pending"})
    client.post("/api/tasks", headers=u["headers"], json={"title": "Work 2", "status": "completed"})

    resp_all = client.get(f"/api/admin/users/{u_id}/tasks", headers=admin_headers)
    assert resp_all.status_code == 200
    assert len(resp_all.get_json()) == 2

    resp_pending = client.get(f"/api/admin/users/{u_id}/tasks?status=pending", headers=admin_headers)
    assert len(resp_pending.get_json()) == 1
    assert resp_pending.get_json()[0]["title"] == "Work 1"

    # Non-existent user returns 404
    resp_404 = client.get("/api/admin/users/99999/tasks", headers=admin_headers)
    assert resp_404.status_code == 404


def test_admin_team_progress_and_stats(auth_helper, admin_headers, client):
    """Admin team-progress and stats endpoints accurately reflect all user metrics."""
    u1 = auth_helper.register_and_login("Member 1", "m1@example.com", "Password123")
    u2 = auth_helper.register_and_login("Member 2", "m2@example.com", "Password123")

    client.post("/api/tasks", headers=u1["headers"], json={"title": "M1 active", "status": "in_progress"})
    client.post("/api/tasks", headers=u2["headers"], json={"title": "M2 done", "status": "completed"})

    # Team Progress
    resp_tp = client.get("/api/admin/team-progress", headers=admin_headers)
    assert resp_tp.status_code == 200
    tp = resp_tp.get_json()
    assert len(tp) == 2

    # Overall Stats
    resp_stats = client.get("/api/admin/stats", headers=admin_headers)
    assert resp_stats.status_code == 200
    stats = resp_stats.get_json()
    assert stats["totalUsers"] == 2
    assert stats["totalTasks"] == 2
    assert stats["completed"] == 1
    assert stats["inProgress"] == 1
    assert stats["completionRate"] == 50


def test_admin_can_edit_toggle_and_delete_other_users_task(app, auth_helper, admin_headers, client):
    """Admin can edit, change status, toggle, and delete another user's task without changing owner."""
    from app.models.task import Category, Task
    from app.models.user import User

    u1 = auth_helper.register_and_login("Owner User", "owner_edit@example.com", "Password123")
    u2 = auth_helper.register_and_login("Other User", "other_edit@example.com", "Password123")
    owner_id = int(u1["user"]["id"])
    other_id = int(u2["user"]["id"])

    create_resp = client.post(
        "/api/tasks",
        headers=u1["headers"],
        json={"title": "Original Title", "status": "pending", "priority": "low"},
    )
    assert create_resp.status_code == 201
    task_id = create_resp.get_json()["id"]

    # Admin edits fields + sends userId in body (must be ignored) + sets category
    edit_resp = client.put(
        f"/api/tasks/{task_id}",
        headers=admin_headers,
        json={
            "title": "Admin Updated Title",
            "description": "Updated by admin",
            "priority": "high",
            "status": "in_progress",
            "category": "AdminAssignedCat",
            "userId": str(other_id),
        },
    )
    assert edit_resp.status_code == 200
    edited = edit_resp.get_json()
    assert edited["title"] == "Admin Updated Title"
    assert edited["description"] == "Updated by admin"
    assert edited["priority"] == "high"
    assert edited["status"] == "in_progress"
    assert edited["category"] == "AdminAssignedCat"
    assert str(edited["userId"]) == str(owner_id)

    # Category must be created under the task owner, not the admin
    with app.app_context():
        admin_user = User.query.filter_by(role="admin").first()
        owner_cat = Category.query.filter_by(user_id=owner_id, name="AdminAssignedCat").first()
        admin_cat = Category.query.filter_by(user_id=admin_user.id, name="AdminAssignedCat").first()
        assert owner_cat is not None
        assert admin_cat is None

    # Admin toggles status (in_progress -> completed -> pending)
    tog1 = client.patch(f"/api/tasks/{task_id}/toggle", headers=admin_headers)
    assert tog1.status_code == 200
    assert tog1.get_json()["status"] == "completed"

    tog2 = client.patch(f"/api/tasks/{task_id}/toggle", headers=admin_headers)
    assert tog2.status_code == 200
    assert tog2.get_json()["status"] == "pending"

    # Reassign still works via /api/admin/tasks/<id>/reassign
    reassign_resp = client.patch(
        f"/api/admin/tasks/{task_id}/reassign",
        headers=admin_headers,
        json={"userId": str(other_id), "reason": "Handoff"},
    )
    assert reassign_resp.status_code == 200
    assert str(reassign_resp.get_json()["userId"]) == str(other_id)

    # Normal user (u1, no longer owner) still gets 404 on get, edit, toggle, delete
    assert client.get(f"/api/tasks/{task_id}", headers=u1["headers"]).status_code == 404
    assert client.put(f"/api/tasks/{task_id}", headers=u1["headers"], json={"title": "Nope"}).status_code == 404
    assert client.patch(f"/api/tasks/{task_id}/toggle", headers=u1["headers"]).status_code == 404
    assert client.delete(f"/api/tasks/{task_id}", headers=u1["headers"]).status_code == 404

    # Admin deletes the task
    del_resp = client.delete(f"/api/tasks/{task_id}", headers=admin_headers)
    assert del_resp.status_code == 204
    assert client.get(f"/api/tasks/{task_id}", headers=admin_headers).status_code == 404

    with app.app_context():
        assert Task.query.filter_by(id=int(task_id)).first() is None


def test_admin_missing_task_returns_404(admin_headers, client):
    """Admin gets 404 for get, edit, toggle, and delete on a non-existent task."""
    assert client.get("/api/tasks/999999", headers=admin_headers).status_code == 404
    assert client.put("/api/tasks/999999", headers=admin_headers, json={"title": "X"}).status_code == 404
    assert client.patch("/api/tasks/999999/toggle", headers=admin_headers).status_code == 404
    assert client.delete("/api/tasks/999999", headers=admin_headers).status_code == 404


def test_admin_can_manage_own_task(admin_headers, client):
    """Admin can still create, edit, toggle, and delete their own task."""
    create_resp = client.post("/api/tasks", headers=admin_headers, json={"title": "Admin Own Task"})
    assert create_resp.status_code == 201
    tid = create_resp.get_json()["id"]

    edit_resp = client.put(f"/api/tasks/{tid}", headers=admin_headers, json={"title": "Admin Edited Own Task"})
    assert edit_resp.status_code == 200
    assert edit_resp.get_json()["title"] == "Admin Edited Own Task"

    tog_resp = client.patch(f"/api/tasks/{tid}/toggle", headers=admin_headers)
    assert tog_resp.status_code == 200
    assert tog_resp.get_json()["status"] == "completed"

    del_resp = client.delete(f"/api/tasks/{tid}", headers=admin_headers)
    assert del_resp.status_code == 204
