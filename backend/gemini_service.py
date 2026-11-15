"""
ASTER Traffic AI — Gemini LLM Advisory Generator
Generates high-fidelity, synchronized multi-channel citizen advisories for
the Bengaluru Traffic Police (BTP) using Google Gemini LLM with robust tactical fallback.
"""

import os
import re
import json
import urllib.request
import urllib.error
from datetime import datetime
from typing import Dict, Any, Optional

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV_PATH = os.path.join(ROOT_DIR, ".env")


def get_gemini_api_key() -> str:
    """Retrieve Gemini API key from environment or .env file."""
    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if api_key and api_key.strip():
        return api_key.strip()

    if os.path.exists(ENV_PATH):
        try:
            with open(ENV_PATH, "r", encoding="utf-8") as f:
                for line in f:
                    clean = line.strip()
                    if clean.startswith("GEMINI_API_KEY=") or clean.startswith("GOOGLE_API_KEY="):
                        val = clean.split("=", 1)[1].strip().strip('"').strip("'")
                        if val:
                            return val
        except Exception:
            pass
    return ""


def save_gemini_api_key(api_key: str) -> bool:
    """Persist Gemini API key into the .env file and process environment."""
    clean_key = (api_key or "").strip()
    if not clean_key:
        return False

    os.environ["GEMINI_API_KEY"] = clean_key

    # Update or append to .env
    lines = []
    found = False
    if os.path.exists(ENV_PATH):
        try:
            with open(ENV_PATH, "r", encoding="utf-8") as f:
                lines = f.readlines()
        except Exception:
            lines = []

    new_lines = []
    for line in lines:
        if line.strip().startswith("GEMINI_API_KEY="):
            new_lines.append(f"GEMINI_API_KEY={clean_key}\n")
            found = True
        else:
            new_lines.append(line)

    if not found:
        new_lines.append(f"\nGEMINI_API_KEY={clean_key}\n")

    try:
        with open(ENV_PATH, "w", encoding="utf-8") as f:
            f.writelines(new_lines)
        return True
    except Exception as e:
        print(f"Error persisting GEMINI_API_KEY to .env: {e}")
        return False


def call_gemini_api(prompt: str, api_key: str, model_name: str = "gemini-2.0-flash") -> Optional[Dict[str, Any]]:
    """
    Calls Google Gemini REST API with structured response request and timeout protection.
    Falls back to gemini-1.5-flash if 2.0 is unavailable.
    """
    if not api_key:
        return None

    models_to_try = [model_name, "gemini-1.5-flash"]
    for m in models_to_try:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent?key={api_key}"
        payload = {
            "contents": [
                {
                    "parts": [{"text": prompt}]
                }
            ],
            "generationConfig": {
                "temperature": 0.2,
                "topP": 0.9,
                "responseMimeType": "application/json"
            }
        }

        data_bytes = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=data_bytes,
            headers={"Content-Type": "application/json"},
            method="POST"
        )

        try:
            with urllib.request.urlopen(req, timeout=9.0) as resp:
                raw_body = resp.read().decode("utf-8")
                res_json = json.loads(raw_body)
                candidates = res_json.get("candidates", [])
                if candidates:
                    text = candidates[0].get("content", {}).get("parts", [{}])[0].get("text", "")
                    clean_text = text.strip()
                    # Strip markdown fence if present
                    if clean_text.startswith("```json"):
                        clean_text = clean_text[7:]
                    if clean_text.startswith("```"):
                        clean_text = clean_text[3:]
                    if clean_text.endswith("```"):
                        clean_text = clean_text[:-3]
                    parsed = json.loads(clean_text.strip())
                    parsed["_model_used"] = m
                    return parsed
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8") if e.fp else ""
            print(f"Gemini API HTTP Error ({m}): {e.code} - {err_body[:180]}")
            # If 404 or unsupported model, try next model
            continue
        except Exception as e:
            print(f"Gemini API request failed ({m}): {e}")
            continue

    return None


def generate_fallback_advisories(
    corridor: str,
    cause: str,
    impact_tier: str,
    predicted_duration_minutes: float,
    predicted_end_str: str,
    officers_deployed: int,
    barricades: list = None,
    routes: list = None
) -> Dict[str, Any]:
    """
    High-fidelity, deterministic rule-based generator for Bengaluru Traffic Police.
    Produces rich, authentic multi-channel copy matching live BTP protocols.
    """
    cause_title = cause.replace("_", " ").title()
    dur_min = int(round(predicted_duration_minutes or 45))
    eta_time = predicted_end_str.split(" ")[-1] if predicted_end_str and " " in predicted_end_str else "Next 60 mins"

    # Barricade & Detour references
    chokepoints = [b.get("name", "Junction") for b in (barricades or [])[:2]]
    chokepoint_str = ", ".join(chokepoints) if chokepoints else f"{corridor} intersection"

    detours = [r.get("name", "Bypass") for r in (routes or [])[:2]]
    detour_str = " -> ".join(detours) if detours else "arterial service corridors / radial ring road"

    urgency_emoji = "🔴" if impact_tier == "High" else ("🟡" if impact_tier == "Medium" else "🟢")
    severity_label = "HIGH CONGESTION DISRUPTION" if impact_tier == "High" else (
        "MODERATE DELAY WARNING" if impact_tier == "Medium" else "MINOR ADVISORY SLOWDOWN"
    )

    # 1. WhatsApp Community Broadcast
    whatsapp_text = (
        f"🚨 *BENGALURU TRAFFIC POLICE CITIZEN BULLETIN*\n"
        f"━━━━━━━━━━━━━━━━━━━━━━━━━━\n"
        f"{urgency_emoji} *Status:* {severity_label} ({impact_tier} Tier)\n"
        f"📍 *Corridor:* {corridor}\n"
        f"⚠️ *Cause:* {cause_title}\n"
        f"⏱️ *Estimated Clearance:* ~{dur_min} mins (Target ETA: {eta_time})\n"
        f"👮 *Police On-Ground:* {officers_deployed} BTP Officers actively regulating flow\n"
        f"🚧 *Containment Zone:* Physical cordons near {chokepoint_str}\n"
        f"🔄 *Recommended Detour:* Divert via {detour_str}\n\n"
        f"💡 *Action:* Commuters are requested to exercise caution and avoid non-essential travel along {corridor}.\n"
        f"📞 *BTP Helpline:* 080-22943030 | Dial 112 for Emergency Assistance\n"
        f"Source: ASTER Traffic AI Dispatch System"
    )

    # 2. Variable Message Sign (VMS) - Max 32 chars/line
    c_short = corridor[:16].upper()
    cause_short = cause_title[:14].upper()
    detour_short = (detours[0][:16].upper() if detours else "USE RADIAL BYPASS")

    vms_text = (
        f"CAUTION: {cause_short} ON {c_short}\n"
        f"DIVERT: {detour_short}\n"
        f"EXPECT DELAY: ~{dur_min} MINS"
    )

    # 3. Twitter / X Alert (< 260 chars)
    corridor_tag = "".join(w.capitalize() for w in corridor.split()[:2])
    twitter_text = (
        f"🚨 {impact_tier} Traffic Alert: {cause_title} on {corridor}. "
        f"{officers_deployed} BTP personnel managing flow. "
        f"Clearance ETA: ~{dur_min}m ({eta_time}). "
        f"Use {detour_str[:40]} bypass. "
        f"#BlrTraffic #BTPAlert #{corridor_tag} #ASTERAIDispatch"
    )

    # 4. FM Radio RJ Flash & Megaphone Patrol Bulletin
    radio_text = (
        f"This is an urgent Bengaluru Traffic Police advisory for commuters around {corridor}. "
        f"Due to {cause_title.lower()}, heavy congestion is reported with estimated delays of {dur_min} minutes. "
        f"{officers_deployed} traffic officers are on site managing diversions near {chokepoint_str}. "
        f"Drivers are advised to avoid this stretch and take the bypass via {detour_str}. Dial 112 for BTP support."
    )

    return {
        "whatsapp": whatsapp_text,
        "vms": vms_text,
        "twitter": twitter_text,
        "radio": radio_text,
        "llm_powered": False,
        "model_name": "ASTER Tactical Rules Engine",
        "provider": "Local Tactical System",
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    }


def generate_broadcast_advisories(
    corridor: str,
    cause: str,
    impact_tier: str,
    predicted_duration_minutes: float,
    predicted_end_str: str,
    officers_deployed: int,
    barricades: list = None,
    routes: list = None,
    api_key_override: Optional[str] = None
) -> Dict[str, Any]:
    """
    Main entry point: Generates broadcast advisories using Google Gemini LLM if configured,
    or falls back gracefully to the deterministic tactical BTP engine.
    """
    key = (api_key_override or "").strip() or get_gemini_api_key()

    cause_title = (cause or "Congestion").replace("_", " ").title()
    dur_min = int(round(predicted_duration_minutes or 45))
    eta_time = predicted_end_str.split(" ")[-1] if predicted_end_str and " " in predicted_end_str else "within 60m"

    chokepoints = [b.get("name", "Junction") for b in (barricades or [])[:3]]
    routes_list = [r.get("name", "Bypass") for r in (routes or [])[:3]]

    barricade_summary = ", ".join(chokepoints) if chokepoints else f"Key junctions along {corridor}"
    route_summary = ", ".join(routes_list) if routes_list else f"Adjacent arterial and radial service roads"

    if key:
        prompt = f"""
You are the Chief Communications Officer and Senior Traffic Dispatcher for the Bengaluru Traffic Police (BTP) Command and Control Centre (ASTRAM / ASTER).
A real-time traffic incident has been predicted by our ML pipeline. Generate synchronized, professional multi-channel citizen broadcast advisories.

INCIDENT DETAILS:
- Corridor / Location: {corridor}, Bengaluru
- Incident Cause: {cause_title}
- Impact Severity Tier: {impact_tier} (Estimated duration: {dur_min} minutes, ETA Clearance: {eta_time})
- Police Manpower: {officers_deployed} BTP Officers deployed on ground
- Chokepoints / Barricades: {barricade_summary}
- Detour Routes: {route_summary}

REQUIREMENTS FOR EACH CHANNEL:
1. "whatsapp":
   - Target: WhatsApp Citizen Alert / Resident Welfare Associations (RWAs) / Commuter groups.
   - Tone: Authoritative, reassuring, highly actionable BTP emergency advisory.
   - Format: Clean markdown with emoji bullet points (🚨, 📍, ⚠️, ⏱️, 👮, 🔄, 📞).
   - Must include: Corridor, exact cause, severity, recommended bypass routes, officer status, and BTP Helpline 080-22943030 / 112.

2. "vms":
   - Target: Highway Overhead Variable Message Sign (LED Matrix Display).
   - Format: Exactly 3 lines separated by newline '\\n', ALL-CAPS, maximum 28 characters per line (strictly fits on physical LED board).
   - Content:
     LINE 1: [INCIDENT & ROAD]
     LINE 2: [ACTIONABLE DETOUR ROUTE]
     LINE 3: [ESTIMATED DELAY]

3. "twitter":
   - Target: Official Bengaluru Traffic Police Twitter / X account (@blrcitytraffic).
   - Tone: Crisp, official, concise (strictly under 260 characters).
   - Include: Affected stretch, cause, detour advice, #BlrTraffic #TrafficAlert #BTPAdvisory.

4. "radio":
   - Target: Live Traffic RJ Flash on Bengaluru FM Radio (Radio Mirchi / Indigo 91.9 / Fever 104) and Patrol Megaphone Announcements.
   - Tone: Spoken English, 35-50 words (15-20 second broadcast), mentioning familiar Bengaluru landmarks.

OUTPUT FORMAT:
Return ONLY a valid JSON object matching this schema:
{{
  "whatsapp": "...",
  "vms": "LINE 1\\nLINE 2\\nLINE 3",
  "twitter": "...",
  "radio": "..."
}}
"""
        gemini_result = call_gemini_api(prompt, key, model_name="gemini-2.0-flash")
        if gemini_result and isinstance(gemini_result, dict):
            wa = gemini_result.get("whatsapp")
            vms = gemini_result.get("vms")
            tw = gemini_result.get("twitter")
            radio = gemini_result.get("radio")

            if wa and vms and tw:
                model_used = gemini_result.get("_model_used", "Google Gemini 2.0 Flash")
                return {
                    "whatsapp": wa,
                    "vms": vms,
                    "twitter": tw,
                    "radio": radio or (f"BTP Traffic Alert: Congestion on {corridor} due to {cause_title.lower()}. Expect delays of {dur_min} mins. Please use diversions."),
                    "llm_powered": True,
                    "model_name": f"Google Gemini ({model_used})",
                    "provider": "Google Generative AI",
                    "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                }

    # Seamless fallback if key absent or API call failed
    return generate_fallback_advisories(
        corridor=corridor,
        cause=cause,
        impact_tier=impact_tier,
        predicted_duration_minutes=predicted_duration_minutes,
        predicted_end_str=predicted_end_str,
        officers_deployed=officers_deployed,
        barricades=barricades,
        routes=routes
    )
