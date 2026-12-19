"""Transactional CF TradeX account mail. Never put a code in a subject or preview."""
from html import escape

_LOGO = "https://app.cftradex.com/cx/CX-app-180.png"
_SUPPORT = "support@cftradex.com"
_NAME = "CF TradeX"


def _frame(title: str, preview: str, intro: str, note: str, panel: str = "") -> str:
    # Inline styles and table layout for desktop Outlook and mobile mail clients.
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)}</title></head>
<body style="margin:0;padding:0;background:#eff3f9;font-family:Arial,Helvetica,sans-serif;color:#10203a">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{escape(preview)}{'&nbsp;&zwnj;' * 80}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#eff3f9">
<tr><td align="center" style="padding:28px 12px">
<!--[if mso]><table role="presentation" width="540"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
 style="max-width:540px;border:1px solid #dfe6f0;border-radius:18px;border-spacing:0">
<tr><td bgcolor="#0b1630" style="padding:21px 6%;border-radius:17px 17px 0 0">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
<td width="46"><img src="{_LOGO}" alt="" width="36" height="36" style="display:block;border:0;border-radius:9px"></td>
<td style="color:#ffffff;font-size:21px;font-weight:bold;letter-spacing:-.7px">{_NAME}</td>
<td align="right" style="color:#b4c9ff;font-size:11px;letter-spacing:1.6px;font-weight:bold">SECURITY</td>
</tr></table></td></tr>
<tr><td style="padding:30px 6% 26px">
<h1 style="font-size:26px;line-height:33px;letter-spacing:-.7px;color:#0b1630;margin:0 0 12px">{escape(title)}</h1>
<p style="color:#384c68;font-size:16px;line-height:25px;margin:0">{escape(intro)}</p>
{panel}
<p style="margin:20px 0 0;font-size:14px;line-height:22px;color:#435570">{escape(note)}</p>
</td></tr>
<tr><td style="padding:20px 6%;border-top:1px solid #e1e8f1;color:#52647e;font-size:14px;line-height:22px">
Need help? <a href="mailto:{_SUPPORT}" style="color:#1d4ed8;font-weight:bold">{_SUPPORT}</a>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
<p style="font-size:12px;line-height:19px;color:#556783;margin:16px 0 0">CF TradeX &nbsp; &middot; &nbsp; Account security</p>
</td></tr></table></body></html>"""


def code_bodies(purpose: str, code: str, minutes: int) -> tuple[str, str]:
    if purpose == "verification":
        title = "Verify your email"
        intro = "Enter this code in CF TradeX to finish setting up your account."
        note = "Never share this code, even with support. If you did not sign up, you can ignore this email."
    elif purpose == "password reset":
        title = "Reset your password"
        intro = "Enter this code on the CF TradeX password reset screen to choose a new password."
        note = ("Never share this code, even with support. If you did not request a reset, ignore this email. "
                "Your password has not changed.")
    else:
        raise ValueError("Unsupported account email")
    expiry = f"Expires in {minutes} minutes"
    panel = f"""<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px">
<tr><td align="center" bgcolor="#eff5ff" style="padding:20px 4px;border-radius:12px;border:1px solid #cadcff">
<p dir="ltr" style="font:bold 36px/46px 'Courier New',monospace;letter-spacing:6px;color:#1646bd;margin:0;white-space:nowrap">{escape(code)}</p>
<p style="font-size:14px;line-height:20px;color:#334e80;margin:6px 0 0">{expiry}</p></td></tr></table>"""
    html = _frame(title, f"{title} for CF TradeX. Your code expires in {minutes} minutes.", intro, note, panel)
    text = f"CF TradeX\n{title}\n\n{intro}\n\nYour code is {code}.\n\n{expiry}.\n\n{note}\n\nNeed help? {_SUPPORT}"
    return html, text


def existing_account_bodies() -> tuple[str, str]:
    title = "You already have an account"
    intro = ("Someone tried to create a CF TradeX account with this email address. "
             "No new account was created and nothing has changed.")
    note = ("If it was you, open CF TradeX and sign in with your existing password. "
            "Choose “Forgot password?” if you need to reset it. Otherwise, you can ignore this email.")
    return (_frame(title, "Your CF TradeX account is unchanged.", intro, note),
            f"CF TradeX\n{title}\n\n{intro}\n\n{note}\n\nNeed help? {_SUPPORT}")
