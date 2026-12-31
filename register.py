"""Registers the App ID for No Nonsense Cal. Writes only yes/no facts and Apple's error text."""
import os, re, time
import jwt
import requests

BUNDLE = "com.tyrellpowe.nononsensecal"
NAME = "No Nonsense Cal"
API = "https://api.appstoreconnect.apple.com"
SECRETS = [os.environ.get(k, "").strip() for k in ("ASC_KEY_ID", "ASC_ISSUER_ID", "APPLE_TEAM_ID", "ASC_KEY_P8")]
lines, errors = [], []

def clean(text):
    text = str(text)
    for s in SECRETS:
        if s:
            text = text.replace(s, "[hidden]")
    text = re.sub(r"[\w.+-]+@[\w-]+\.[\w.-]+", "[email]", text)
    text = re.sub(r"\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{10}\b", "[id]", text)
    text = re.sub(r"\b[0-9a-fA-F]{8}-[0-9a-fA-F-]{27}\b", "[id]", text)
    return text

def say(key, value):
    lines.append(f"{key}: {value}")

def call(method, path, **kw):
    now = int(time.time())
    token = jwt.encode({"iss": os.environ["ASC_ISSUER_ID"].strip(), "iat": now, "exp": now + 600,
                        "aud": "appstoreconnect-v1"}, os.environ["ASC_KEY_P8"], algorithm="ES256",
                       headers={"kid": os.environ["ASC_KEY_ID"].strip(), "typ": "JWT"})
    r = requests.request(method, API + path, headers={"Authorization": f"Bearer {token}"}, timeout=60, **kw)
    if r.status_code >= 300:
        try:
            es = r.json().get("errors", [])
            msg = "; ".join(f"{e.get('code')}: {e.get('title')}. {e.get('detail')}" for e in es)
        except ValueError:
            msg = r.text[:300]
        msg = clean(f"{method} {path.split('?')[0].split('/')[2]} -> HTTP {r.status_code} {msg}")
        errors.append(msg)
        raise RuntimeError(msg)
    return r.json() if r.content else {}

def find_bundle():
    data = call("GET", f"/v1/bundleIds?filter[identifier]={BUNDLE}&limit=200")["data"]
    return next((d for d in data if d["attributes"]["identifier"] == BUNDLE), None)

def capabilities(bid):
    data = call("GET", f"/v1/bundleIds/{bid}/bundleIdCapabilities")["data"]
    return [d["attributes"]["capabilityType"] for d in data]

def yes(v):
    return "yes" if v else "no"

def main():
    found = find_bundle()
    say("app_id_existed_before", yes(found))
    if not found:
        call("POST", "/v1/bundleIds", json={"data": {"type": "bundleIds", "attributes": {
            "identifier": BUNDLE, "name": NAME, "platform": "IOS"}}})
        say("app_id_created_now", "yes")
    found = find_bundle()
    say("app_id_registered", yes(found))
    if not found:
        return
    say("app_id_name_matches", yes(found["attributes"]["name"] == NAME))
    say("app_id_platform", found["attributes"]["platform"])
    bid = found["id"]
    had = "HEALTHKIT" in capabilities(bid)
    say("healthkit_was_already_on", yes(had))
    if not had:
        call("POST", "/v1/bundleIdCapabilities", json={"data": {"type": "bundleIdCapabilities",
             "attributes": {"capabilityType": "HEALTHKIT"},
             "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": bid}}}}})
    say("healthkit_on", yes("HEALTHKIT" in capabilities(bid)))

def look_for_app():
    data = call("GET", f"/v1/apps?filter[bundleId]={BUNDLE}")["data"]
    say("app_record_exists", yes(any(d["attributes"]["bundleId"] == BUNDLE for d in data)))

ok = True
for step in (main, look_for_app):
    try:
        step()
    except Exception as e:
        ok = False
        if not isinstance(e, RuntimeError):
            errors.append(clean(f"{step.__name__}: {type(e).__name__}: {e}"))
agreement = [e for e in errors if "AGREEMENT" in e.upper()]
say("agreement_errors_seen", yes(agreement))
say("all_steps_ok", yes(ok))
if errors:
    lines.append("errors:")
    lines.extend("  " + e for e in errors)
os.makedirs("out", exist_ok=True)
with open("out/setup.txt", "w") as f:
    f.write("\n".join(lines) + "\n")
print("\n".join(lines))
raise SystemExit(0 if ok else 1)
