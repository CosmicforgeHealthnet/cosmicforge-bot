"""Outbound CF TradeX mail over HTTPS. No credentials in URLs or provider errors in logs."""
from http.client import HTTPSConnection, HTTPException
import json
import logging
from time import sleep
from uuid import uuid4

logger = logging.getLogger(__name__)


def send_resend(api_key: str, recipient: str, subject: str, html: str, text: str | None) -> bool:
    if any(c in value for c in "\r\n" for value in (recipient, subject, api_key)):
        logger.error("Account email rejected invalid header")
        return False
    message = {
        "from": "CF TradeX <noreply@cftradex.com>",
        "reply_to": "support@cftradex.com",
        "to": [recipient], "subject": subject, "html": html,
    }
    if text:
        message["text"] = text
    data = json.dumps(message).encode("utf-8")
    headers = {
        "Authorization": "Bearer " + api_key,
        "Content-Type": "application/json",
        "User-Agent": "CFTradeX-Mail/1.0",
        # Keep this stable across retries of this single delivery only.
        "Idempotency-Key": "cftradex/" + uuid4().hex,
    }
    for attempt in range(2):
        connection = HTTPSConnection("api.resend.com", timeout=10)
        try:
            connection.request("POST", "/emails", body=data, headers=headers)
            response = connection.getresponse()
            raw = response.read(16384)
            if 200 <= response.status < 300:
                result = json.loads(raw)
                if isinstance(result, dict) and isinstance(result.get("id"), str) and result["id"]:
                    logger.info("Resend accepted message")
                    return True
                logger.error("Resend response missing delivery ID")
                return False
            if response.status not in (408, 429, 500, 502, 503, 504) or attempt:
                logger.error("Resend rejected message (HTTP %d)", response.status)
                return False
        except (HTTPException, OSError, ValueError) as exc:
            if attempt:
                logger.error("Resend transport failure (%s)", type(exc).__name__)
                return False
        finally:
            connection.close()
        sleep(1)
    return False
