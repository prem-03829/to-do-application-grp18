def _two_users(auth_helper):
    alice = auth_helper.register_and_login("Alice", "alice_re@example.com", "Password123")
    bob = auth_helper.register_and_login("Bob", "bob_re@example.com", "Password123")
    return alice, bob


def _new_task(client, user, **extra):
    body = {"title": "Write report", "priority": "high", **extra}
    resp = client.post("/api/tasks", headers=user["headers"], json=body)
    assert resp.status_code == 201, resp.get_data(as_text=True)
    return resp.get_json()


def _reassign(client, admin_headers, task_id, user_id, **extra):
    return client.patch(
        f"/api/admin/tasks/{task_id}/reassign", headers=admin_headers, json={"userId": user_id, **extra}
    )


def test_admin_reassigns_task_and_new_user_can_manage_it(auth_helper, admin_headers, client):
    alice, bob = _two_users(auth_helper)
    task = _new_task(client, alice, category="Work")

    resp = _reassign(client, admin_headers, task["id"], bob["user"]["id"])
    assert resp.status_code == 200, resp.get_data(as_text=True)
    moved = resp.get_json()
    assert moved["userId"] == bob["user"]["id"]
    assert moved["title"] == "Write report"
    assert moved["category"] == "Work"

    # Bob sees it and Alice no longer does
    bob_tasks = client.get("/api/tasks", headers=bob["headers"]).get_json()
    assert [t["id"] for t in bob_tasks] == [task["id"]]
    assert client.get("/api/tasks", headers=alice["headers"]).get_json() == []
    assert client.get(f"/api/tasks/{task['id']}", headers=alice["headers"]).status_code == 404

    # Bob can manage it: edit and toggle
    edit = client.put(f"/api/tasks/{task['id']}", headers=bob["headers"], json={"title": "Edited by Bob"})
    assert edit.status_code == 200 and edit.get_json()["title"] == "Edited by Bob"
    toggle = client.patch(f"/api/tasks/{task['id']}/toggle", headers=bob["headers"])
    assert toggle.status_code == 200 and toggle.get_json()["status"] == "completed"

    # Alice can no longer edit it
    denied = client.put(f"/api/tasks/{task['id']}", headers=alice["headers"], json={"title": "Nope"})
    assert denied.status_code == 404


def test_reassign_keeps_status_and_accepts_numeric_user_id(auth_helper, admin_headers, client):
    alice, bob = _two_users(auth_helper)
    task = _new_task(client, alice, status="in_progress")
    resp = _reassign(client, admin_headers, task["id"], int(bob["user"]["id"]))
    assert resp.status_code == 200
    assert resp.get_json()["status"] == "in_progress"


def test_reassign_is_admin_only(auth_helper, admin_headers, client):
    alice, bob = _two_users(auth_helper)
    task = _new_task(client, alice)

    # a normal user (even the owner) cannot reassign
    resp = _reassign(client, alice["headers"], task["id"], bob["user"]["id"])
    assert resp.status_code == 403
    assert "Admin access only" in resp.get_json()["error"]

    # no token at all
    resp = client.patch(f"/api/admin/tasks/{task['id']}/reassign", json={"userId": bob["user"]["id"]})
    assert resp.status_code == 401

    # task still belongs to Alice
    assert client.get(f"/api/tasks/{task['id']}", headers=alice["headers"]).status_code == 200


def test_reassign_validation_errors(auth_helper, admin_headers, client):
    alice, bob = _two_users(auth_helper)
    task = _new_task(client, alice)
    admin_id = client.get("/api/auth/me", headers=admin_headers).get_json()["id"]

    assert _reassign(client, admin_headers, 999999, bob["user"]["id"]).status_code == 404  # no such task
    assert _reassign(client, admin_headers, task["id"], 999999).status_code == 404  # no such user
    assert _reassign(client, admin_headers, task["id"], None).status_code == 400  # missing userId
    assert _reassign(client, admin_headers, task["id"], "abc").status_code == 400  # not a number
    same = _reassign(client, admin_headers, task["id"], alice["user"]["id"])  # already the owner
    assert same.status_code == 400
    assert "already assigned" in same.get_json()["error"]
    to_admin = _reassign(client, admin_headers, task["id"], admin_id)  # admins do not own tasks
    assert to_admin.status_code == 400
    too_long = _reassign(client, admin_headers, task["id"], bob["user"]["id"], reason="x" * 256)
    assert too_long.status_code == 400
    assert _reassign(client, admin_headers, task["id"], bob["user"]["id"], reason=123).status_code == 400


def test_reassignment_history_is_recorded(auth_helper, admin_headers, client):
    alice, bob = _two_users(auth_helper)
    task = _new_task(client, alice)
    assert client.get(f"/api/admin/tasks/{task['id']}/reassignments", headers=admin_headers).get_json() == []

    assert _reassign(client, admin_headers, task["id"], bob["user"]["id"], reason="Alice is on leave").status_code == 200
    assert _reassign(client, admin_headers, task["id"], alice["user"]["id"]).status_code == 200

    history = client.get(f"/api/admin/tasks/{task['id']}/reassignments", headers=admin_headers).get_json()
    assert len(history) == 2
    newest, oldest = history
    assert newest["fromUser"]["name"] == "Bob" and newest["toUser"]["name"] == "Alice"
    assert oldest["fromUser"]["name"] == "Alice" and oldest["toUser"]["name"] == "Bob"
    assert newest["reassignedBy"]["name"] == "Admin"
    assert oldest["reason"] == "Alice is on leave" and newest["reason"] == ""

    # history is admin-only and 404s for unknown tasks
    assert client.get(f"/api/admin/tasks/{task['id']}/reassignments", headers=alice["headers"]).status_code == 403
    assert client.get("/api/admin/tasks/999999/reassignments", headers=admin_headers).status_code == 404


def test_admin_dashboard_numbers_follow_the_task(auth_helper, admin_headers, client):
    alice, bob = _two_users(auth_helper)
    task = _new_task(client, alice, status="completed")
    _reassign(client, admin_headers, task["id"], bob["user"]["id"])

    users = {u["name"]: u for u in client.get("/api/admin/users", headers=admin_headers).get_json()}
    assert users["Alice"]["totalTasks"] == 0
    assert users["Bob"]["totalTasks"] == 1 and users["Bob"]["completed"] == 1
