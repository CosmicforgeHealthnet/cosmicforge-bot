"""
Bot Instance Proxy API

Proxies bot instance requests from frontend to bot-backend service.
"""
from fastapi import APIRouter, Depends, Request, HTTPException, Body

from app.api.auth import get_current_active_user
from app.api.proxy_utils import proxy_request
from app.core.broker_service import get_decrypted_credentials
from app.schemas.bot_instance import BotInstanceCreate

router = APIRouter()

@router.post("/bot-instances")
async def create_bot_instance(
    request: Request,
    payload: BotInstanceCreate = Body(...),
    user: dict = Depends(get_current_active_user)
):
    """
    Proxy: Create a new bot instance.
    Validates schema and injects broker credentials.
    """
    # Convert Pydantic model back to dict for modification/forwarding
    body = payload.dict(exclude_none=True)

    # Check for broker connection ID
    connection_id = body.get("broker_connection_id")
    if connection_id:
        creds = get_decrypted_credentials(user["id"], connection_id)
        if not creds:
             raise HTTPException(400, "Invalid broker_connection_id or account not found.")

        # Ownership verified. Secrets are NOT forwarded: bot-backend resolves
        # credentials itself through the canonical resolver.
        if "broker_id" not in body:
            body["broker_id"] = creds.get("broker_id")
            
    # Proxy the modified body
    return await proxy_request(request, "/api/v1/bot-instances", json_body=body)

@router.get("/bot-instances")
async def get_bot_instances(
    request: Request,
    user: dict = Depends(get_current_active_user)
):
    """Proxy: Get user's bot instances from bot-backend."""
    # Note: bot-backend extracts user_id from the JWT token
    return await proxy_request(request, "/api/v1/bot-instances")


@router.get("/bot-instances/inventory")
async def get_bot_inventory(
    request: Request,
    user: dict = Depends(get_current_active_user)
):
    """Proxy: Get all bot instances in the system (admin diagnostic).

    Admin-only: the inventory spans every user's bots. Checked here against
    the user's stored role, and again by bot-backend against the ``role``
    claim of the forwarded access token. A regular user lists their own bots
    through ``GET /bot-instances``.
    """
    if str(user.get("role") or "user") != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return await proxy_request(request, "/api/v1/bot-instances/inventory")


@router.post("/bot-instances/{instance_id}/start")
async def start_bot_instance(
    request: Request,
    instance_id: str,
    user: dict = Depends(get_current_active_user)
):
    """Start a bot through the service that enforces ownership and activation policy."""
    return await proxy_request(request, f"/api/v1/bot-instances/{instance_id}/start")


@router.post("/bot-instances/{instance_id}/pause")
async def pause_bot_instance(
    request: Request,
    instance_id: str,
    user: dict = Depends(get_current_active_user)
):
    """Proxy: Pause a bot instance."""
    return await proxy_request(request, f"/api/v1/bot-instances/{instance_id}/pause")


@router.post("/bot-instances/{instance_id}/stop")
async def stop_bot_instance(
    request: Request,
    instance_id: str,
    user: dict = Depends(get_current_active_user)
):
    """Proxy: Stop a bot instance."""
    return await proxy_request(request, f"/api/v1/bot-instances/{instance_id}/stop")


@router.delete("/bot-instances/{instance_id}")
async def delete_bot_instance(
    request: Request,
    instance_id: str,
    user: dict = Depends(get_current_active_user)
):
    """Proxy: Delete a bot instance."""
    return await proxy_request(request, f"/api/v1/bot-instances/{instance_id}")


@router.post("/bot-instances/{instance_id}/archive")
async def archive_bot_instance(
    request: Request,
    instance_id: str,
    user: dict = Depends(get_current_active_user)
):
    """Proxy: Archive a bot instance."""
    return await proxy_request(request, f"/api/v1/bot-instances/{instance_id}/archive")


@router.get("/bot-instances/{instance_id}")
async def get_bot_instance(
    request: Request,
    instance_id: str,
    user: dict = Depends(get_current_active_user)
):
    """Proxy: Get a specific bot instance."""
    return await proxy_request(request, f"/api/v1/bot-instances/{instance_id}")


@router.get("/bot-instances/{instance_id}/effective-policy")
async def get_effective_policy(request: Request, instance_id: str,
                               user: dict = Depends(get_current_active_user)):
    """Proxy: the bot's resolved EffectiveBotPolicy (incl. daily loss provenance); downstream checks ownership."""
    return await proxy_request(request, f"/api/v1/bot-instances/{instance_id}/effective-policy")


@router.patch("/bot-instances/{instance_id}")
async def update_bot_instance(
    request: Request,
    instance_id: str,
    user: dict = Depends(get_current_active_user)
):
    """Proxy: Edit a bot's configuration (incl. daily_loss_limit_pct); downstream checks ownership."""
    return await proxy_request(request, f"/api/v1/bot-instances/{instance_id}")


@router.get("/bot-instances/{instance_id}/engine-status")
async def get_engine_status(request: Request, instance_id: str,
                            user: dict = Depends(get_current_active_user)):
    """Forward authenticated CATI runtime/entry status; downstream checks ownership."""
    return await proxy_request(request, f"/api/v1/bot-instances/{instance_id}/engine-status")
