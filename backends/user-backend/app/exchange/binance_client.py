"""
Convenience wrapper for Binance client to support broker connection testing
"""
from app.exchange.binance.client import BinanceFuturesClient
from typing import Dict, Any


class BinanceClient:
    """Wrapper around BinanceFuturesClient for broker validation"""
    
    def __init__(self, api_key: str, api_secret: str, testnet: bool = False):
        # Same canonical URL table the runtime uses (demo-fapi for DEMO); the
        # old testnet.binancefuture.com host validated a different environment.
        from shared_lib.broker.environment import BrokerEnvironment, resolve_base_url
        base_url = resolve_base_url("binance", BrokerEnvironment.DEMO if testnet else BrokerEnvironment.LIVE)
        from shared_lib.core.production import require_execution_account
        require_execution_account("demo" if testnet else "live")
        self.client = BinanceFuturesClient(
            api_key=api_key,
            api_secret=api_secret,
            base_url=base_url, validation_only=True,
        )
    
    
    def test_connection(self) -> Dict[str, Any]:
        """Test API connection by fetching account info"""
        try:
            # Try to fetch account data
            account_data = self.client.account()
            
            if account_data and isinstance(account_data, dict):
                # Check what capabilities the API key has
                capabilities = ["read"]
                
                # If we can get account data, we have read access
                # Check for additional permissions
                if account_data.get("canTrade"):
                    capabilities.extend(["trade", "futures"])
                
                if account_data.get("canDeposit"):
                    capabilities.append("deposit")
                    
                if account_data.get("canWithdraw"):
                    capabilities.append("withdraw")

                if isinstance(account_data.get("assets"), list):
                    capabilities.append("balance")

                return {
                    "success": True,
                    "message": "Connection successful",
                    "account_type": "Binance Futures",
                    "capabilities": capabilities
                }
            else:
                return {
                    "success": False,
                    "error": "Invalid response from Binance API"
                }
                
        except Exception as e:
            # A requests exception can contain the signed URL. Return only
            # fixed messages to the browser, audit log and account record.
            message = str(e).lower()
            if "database is locked" in message:
                reason = "The account database is busy. Check the connection again."
            elif "-2015" in message or "invalid api-key" in message:
                reason = "Binance refused the API key, IP address or permissions (-2015)."
            elif "-2014" in message or "api-key format" in message:
                reason = "Invalid API key format (-2014)."
            elif "-1022" in message or "signature for this request" in message:
                reason = "Invalid API secret (signature mismatch)"
            elif "ip address not authorized" in message:
                reason = "IP address not whitelisted"
            elif "-1021" in message or "timestamp" in message:
                reason = "Server time synchronization issue"
            elif "451" in message or "restricted location" in message:
                reason = "Binance is unavailable for this server location."
            elif any(x in message for x in ("429", "418", "budget", "rate_limit")):
                reason = "Binance rate limit reached. Wait before retrying."
            elif "timeout" in message or "timed out" in message:
                reason = "Binance request timed out."
            else:
                reason = "Could not reach Binance or verify the account."
            return {"success": False, "error": reason}

    def account(self) -> Dict[str, Any]:
        """Get account information including balances and positions"""
        return self.client.account()

