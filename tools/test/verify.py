#!/usr/bin/env python3
"""
CORE-DECK Phase 1 Playwright verification script:
- Serves ./dist locally
- Verifies zero console errors, zero page errors, zero Three/WebGL warnings
- Exercises DARK -> AUX -> STANDBY -> READY -> ACTIVE -> VISOR LOCK -> GLASS SHATTER -> OVERDRIVE -> FAULT -> RECOVERY -> SHUTDOWN
- Also tests real canvas pointer clicks
- Saves 6 screenshots to out/verify/
"""
import functools
import http.server
import json
import socketserver
import sys
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_server(dist_dir: str):
    handler = functools.partial(QuietHandler, directory=dist_dir)
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def main():
    dist_dir = sys.argv[1] if len(sys.argv) > 1 else "dist"
    out_dir = Path(sys.argv[2] if len(sys.argv) > 2 else "out/verify")
    out_dir.mkdir(parents=True, exist_ok=True)

    httpd, port = start_server(dist_dir)
    url = f"http://127.0.0.1:{port}/index.html"
    errors = []
    webgl_warns = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                    "--no-sandbox",
                ],
            )
            page = browser.new_page(viewport={"width": 390, "height": 844})
            page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
            page.on(
                "console",
                lambda msg: (
                    errors.append(f"console.{msg.type}: {msg.text}")
                    if msg.type == "error"
                    else (
                        webgl_warns.append(msg.text)
                        if msg.type == "warning"
                        and ("THREE" in msg.text or "WebGL" in msg.text or "shader" in msg.text.lower())
                        else None
                    )
                ),
            )

            page.goto(url, wait_until="networkidle")
            page.wait_for_function("() => Boolean(window.__coreDeck)")
            page.wait_for_timeout(450)

            # 1. DARK state
            s_dark = page.evaluate("() => window.__coreDeck.state()")
            assert s_dark["powerState"] == "DARK", f"expected DARK, got {s_dark['powerState']}"
            page.screenshot(path=str(out_dir / "01_phone_dark.png"))

            # Verify denied ignition before startup
            denied = page.evaluate("() => window.__coreDeck.setIgnition(true)")
            assert denied is False, "expected ignition denied in DARK"

            # 2. AUX -> STANDBY with IGNIS core inserted & locked
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.toggle(0, true);
                d.toggle(1, true);
                d.toggle(2, true);
                d.toggle(3, true);
                d.insertCore('ignis');
                d.lockCore(true);
                d.step(0.05, 16);
            }""")
            s_standby = page.evaluate("() => window.__coreDeck.state()")
            assert s_standby["powerState"] == "STANDBY", f"expected STANDBY, got {s_standby['powerState']}"
            page.wait_for_timeout(200)
            page.screenshot(path=str(out_dir / "02_phone_standby_core.png"))

            # 3. READY -> ACTIVE (AETHER core, tuned, visor dropped & locked)
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.coldStartSequence('aether');
                d.setVisor(true);
                d.step(0.05, 36);
            }""")
            s_active = page.evaluate("() => window.__coreDeck.state()")
            assert s_active["powerState"] == "ACTIVE", f"expected ACTIVE, got {s_active['powerState']}"
            assert s_active["visor"]["targetLocked"] is True, "expected visor targetLocked"
            assert s_active["dial"]["locked"] is True, "expected dial locked"
            page.wait_for_timeout(200)
            page.screenshot(path=str(out_dir / "03_phone_active_visor.png"))

            # 4. Smash Glass x3 -> Shatter -> Press Override -> OVERDRIVE
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.setVisor(false);
                d.step(0.05, 18);
                d.hitGlass();
                d.hitGlass();
                d.hitGlass();
                d.pressOverride();
                d.step(0.03, 5);
            }""")
            s_ovr = page.evaluate("() => window.__coreDeck.state()")
            assert s_ovr["smashGlass"]["shattered"] is True, "expected glass shattered"
            assert s_ovr["powerState"] == "OVERDRIVE", f"expected OVERDRIVE, got {s_ovr['powerState']}"
            page.wait_for_timeout(120)
            page.screenshot(path=str(out_dir / "04_phone_overdrive_shatter.png"))

            # 5. Overheat -> FAULT (fuse blown) -> pull vent + smoke
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.step(0.05, 280);
                d.pullVent();
                d.step(0.04, 6);
            }""")
            s_fault = page.evaluate("() => window.__coreDeck.state()")
            assert s_fault["maintenance"]["fuseBlown"] is True, f"expected fuseBlown, got {s_fault['maintenance']}"
            assert s_fault["powerState"] == "FAULT", f"expected FAULT, got {s_fault['powerState']}"
            page.wait_for_timeout(150)
            page.screenshot(path=str(out_dir / "05_phone_fault_vent.png"))

            # Recover fuse -> back to READY/STANDBY, then shutdown -> DARK
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.pullFuse();
                d.replaceFuse();
                d.repairGlass();
                d.step(0.05, 10);
            }""")
            s_rec = page.evaluate("() => window.__coreDeck.state()")
            assert s_rec["maintenance"]["fuseBlown"] is False, "expected fuse repaired"
            assert s_rec["smashGlass"]["shattered"] is False, "expected glass repaired"

            page.evaluate("() => window.__coreDeck.shutdown(true)")
            s_off = page.evaluate("() => window.__coreDeck.state()")
            assert s_off["powerState"] == "DARK", f"expected DARK after shutdown, got {s_off['powerState']}"

            # Real-pointer raycast sanity test: click directly on Smash-Glass Override box (390x844)
            page.mouse.click(300, 355)
            page.wait_for_timeout(120)
            s_ray = page.evaluate("() => window.__coreDeck.state()")
            assert s_ray["smashGlass"]["cracks"] == 1, f"expected raycast click to crack glass (cracks=1), got {s_ray['smashGlass']}"
            page.evaluate("() => window.__coreDeck.repairGlass()")

            # 7. ARMS Deck verification on portrait 390x844 (H-gearbox, Sword pedestal, Swing-out Revolver)
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.coldStartSequence('aether');
                d.setThrottle(0.85, 0.85);
                d.setDeck('arms', true);
                d.setGear('1'); d.step(0.04, 8);
                d.setGear('2'); d.step(0.04, 8);
                d.setGear('3'); d.step(0.04, 8);
                d.setGear('4'); d.step(0.04, 8);
                d.setGear('5'); d.step(0.04, 8);
                d.setGear('R'); d.step(0.04, 8);
                d.setGear('3'); d.step(0.04, 14);
                d.insertSword();
                d.setRevolverOpen(true);
                d.loadRevolver();
                d.loadRevolver();
                d.loadRevolver();
                d.loadRevolver();
                d.spinRevolver(1.0);
                d.setRevolverOpen(false);
                d.step(0.05, 16);
            }""")
            s_arms = page.evaluate("() => window.__coreDeck.state()")
            assert s_arms["gearbox"]["gear"] == "3", f"expected gear 3, got {s_arms['gearbox']['gear']}"
            assert s_arms["shiftGate"] == "DRV", f"expected shiftGate DRV, got {s_arms['shiftGate']}"
            assert s_arms["sword"]["locked"] is True, "expected sword locked"
            assert s_arms["sword"]["surgeTimer"] > 0, "expected sword surge active"
            assert s_arms["revolver"]["open"] is False, "expected revolver closed"
            assert s_arms["revolver"]["chambers"].count("loaded") == 6, f"expected 6 loaded shells, got {s_arms['revolver']['chambers']}"
            page.wait_for_timeout(150)
            page.screenshot(path=str(out_dir / "07_phone_arms_deck.png"))

            # 8. Fire revolver via REAL pointer click on FIRE trigger (390x844)!
            page.mouse.click(195, 738)
            page.wait_for_timeout(60)
            s_fire = page.evaluate("() => window.__coreDeck.state()")
            assert s_fire["revolver"]["shotsFired"] >= 1, f"expected real pointer click on FIRE trigger to shoot, got {s_fire['revolver']}"
            assert "spent" in s_fire["revolver"]["chambers"], "expected spent chamber after firing"
            page.screenshot(path=str(out_dir / "08_phone_arms_fire.png"))

            # Eject spent shells & draw sword
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.setRevolverOpen(true);
                d.ejectRevolver();
                d.drawSword();
                d.step(0.05, 14);
            }""")
            s_eject = page.evaluate("() => window.__coreDeck.state()")
            assert s_eject["revolver"]["chambers"].count("spent") == 0, "expected spent shells ejected"
            assert s_eject["sword"]["locked"] is False, "expected sword drawn"

            # Desktop side-by-side panoramic screenshot (MAIN + ARMS both visible!)
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.coldStartSequence('vulcan');
                d.setRevolverOpen(false);
                d.insertSword();
                d.setGear('5');
                d.setDeck('main', true);
            }""")
            page.set_viewport_size({"width": 1280, "height": 800})
            page.evaluate("() => window.__coreDeck.step(0.05, 18)")
            page.wait_for_timeout(250)
            page.screenshot(path=str(out_dir / "06_desktop_active.png"))

            summary = {
                "errors": errors,
                "webgl_warns": webgl_warns,
                "states": {
                    "dark": s_dark["powerState"],
                    "standby": s_standby["powerState"],
                    "active": s_active["powerState"],
                    "visorLocked": s_active["visor"]["targetLocked"],
                    "syncRate": s_active["syncRate"],
                    "overdrive": s_ovr["powerState"],
                    "glassShattered": s_ovr["smashGlass"]["shattered"],
                    "fault": s_fault["powerState"],
                    "fuseBlown": s_fault["maintenance"]["fuseBlown"],
                    "recovered": s_rec["powerState"],
                    "shutdown": s_off["powerState"],
                    "raycastGlassCrack": s_ray["smashGlass"]["cracks"],
                    "armsGear": s_arms["gearbox"]["gear"],
                    "swordLocked": s_arms["sword"]["locked"],
                    "revolverLoaded": s_arms["revolver"]["chambers"].count("loaded"),
                    "revolverShotsFired": s_fire["revolver"]["shotsFired"],
                    "spentAfterEject": s_eject["revolver"]["chambers"].count("spent"),
                    "swordDrawn": not s_eject["sword"]["locked"],
                },
            }
            print(json.dumps(summary, indent=2, ensure_ascii=False))

            browser.close()
    finally:
        httpd.shutdown()

    if errors or webgl_warns:
        sys.exit(1)


if __name__ == "__main__":
    main()
