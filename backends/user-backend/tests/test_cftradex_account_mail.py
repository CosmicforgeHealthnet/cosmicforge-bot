import json
from unittest.mock import MagicMock, patch

import pytest

from app.core.account_mail import code_bodies, existing_account_bodies
from shared_lib.notifications.channels import resend_mail
from shared_lib.notifications.channels.email import EmailChannel


@pytest.mark.parametrize("purpose, minutes, title", [
    ("verification", 15, "Verify your email"),
    ("password reset", 60, "Reset your password"),
])
def test_account_templates(purpose, minutes, title):
    html, text = code_bodies(purpose, "027583", minutes)
    for part in (html, text):
        assert title in part and "CF TradeX" in part
        assert part.count("027583") == 1
        assert f"{minutes} minutes" in part and "support@cftradex.com" in part
    assert "027583" not in html.split("</div>")[0]
    assert "027583" in html.split("<img")[1]
    assert "<img src=x>" not in code_bodies(purpose, "<img src=x>", minutes)[0]


def test_existing_account_notice():
    for part in existing_account_bodies():
        assert "already have an account" in part
        assert "sign in" in part and "Forgot Password" in part
        assert "No new account was created" in part


def reply(status, body=b'{"id":"test-only"}'):
    result = MagicMock(status=status)
    result.read.return_value = body
    return result


@pytest.fixture
def provider(monkeypatch):
    monkeypatch.setenv("CFTRADEX_RESEND_API_KEY", "synthetic-token")
    with patch.object(resend_mail, "HTTPSConnection") as conn, patch.object(resend_mail, "sleep"):
        yield conn


def send():
    return EmailChannel.send("user@example.test", "Test", "<p>027583</p>", "027583")


def test_resend_content_and_retry(provider):
    client = provider.return_value
    client.getresponse.side_effect = [TimeoutError(), reply(200), reply(200)]
    assert send() and send()
    assert provider.call_args.args[0] == "api.resend.com"
    a, b, c = client.request.call_args_list
    assert a.args == ("POST", "/emails")
    assert a == b and a.kwargs["headers"]["Idempotency-Key"] != c.kwargs["headers"]["Idempotency-Key"]
    assert a.kwargs["headers"]["Authorization"] == "Bearer synthetic-token"
    message = json.loads(a.kwargs["body"])
    assert message == {"from": "CF TradeX <noreply@cftradex.com>", "to": ["user@example.test"],
                       "reply_to": "support@cftradex.com", "subject": "Test",
                       "html": "<p>027583</p>", "text": "027583"}


@pytest.mark.parametrize("status,count", [(400, 1), (403, 1), (302, 1), (429, 2), (503, 2)])
def test_resend_errors_are_redacted(provider, caplog, status, count):
    client = provider.return_value
    client.getresponse.return_value = reply(status, b'user@example.test 027583 synthetic-token')
    with patch("smtplib.SMTP") as smtp:
        assert not send()
        smtp.assert_not_called()
    assert client.request.call_count == count
    assert str(status) in caplog.text
    for private in ("user@example.test", "027583", "synthetic-token"):
        assert private not in caplog.text


def test_response_id_required(provider):
    provider.return_value.getresponse.return_value = reply(200, b'{}')
    assert not send()


def test_legacy_smtp(monkeypatch):
    monkeypatch.delenv("CFTRADEX_RESEND_API_KEY", raising=False)
    for field in ("HOST", "USER", "PASSWORD"):
        monkeypatch.setenv("SMTP_" + field, "test")
    monkeypatch.setenv("SMTP_PORT", "587")
    with patch("smtplib.SMTP") as smtp, patch.object(resend_mail, "HTTPSConnection") as http:
        assert send()
        smtp.return_value.__enter__.return_value.starttls.assert_called_once()
        http.assert_not_called()
