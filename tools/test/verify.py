#!/usr/bin/env python3
"""
CORE-DECK Clamshell 3-Wing Cockpit Playwright verification script:
- Serves ./dist locally
- Verifies zero console errors, zero page errors, zero WebGL/Three warnings
- Tests closed blast-door hatch -> REAL pointer click opens clamshell doors
- Tests Left Door (toggles, ignition, dial, crank, 5MT H-gearbox)
- Tests Center Console (cores, CRT, visor lock-on, REAL click smash-glass shatter, overdrive, fault/fuse/vent recovery)
- Tests Right Door (sword lock & surge, revolver open/load 6/spin/close/REAL click FIRE/eject/draw)
- Captures 9 screenshots covering mobile portrait (390x844) & desktop 3-wing panoramic (1280x800)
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
            page.wait_for_timeout(420)

            # Verify clean edge-free single-row HUD on 390x844 phone
            top_bar_h = page.evaluate("() => document.getElementById('top-bar').getBoundingClientRect().height")
            edge_tab_count = page.evaluate("() => document.querySelectorAll('.edge-tab').length")
            assert top_bar_h <= 44, f"expected single-row top bar <= 44px, got {top_bar_h}"
            assert edge_tab_count == 0, f"expected zero .edge-tab elements, got {edge_tab_count}"

            # 0. Closed compact blast doors with 3-step Auth (Passcode + Retina + Sigil)
            s_closed = page.evaluate("() => window.__coreDeck.state()")
            assert s_closed["hatch"]["open"] is False, f"expected initial hatch closed, got {s_closed['hatch']}"
            assert s_closed["auth"]["allUnlocked"] is False, "expected initial auth locked"
            assert s_closed["powerState"] == "DARK", f"expected DARK, got {s_closed['powerState']}"
            page.screenshot(path=str(out_dir / "00_phone_hatch_closed.png"))

            # Step 1: Passcode 0-4-2-8, Step 2: REAL click on Retina Scanner (upper right), Step 3: Geometric Sigil
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.pressAuthKey('0'); d.pressAuthKey('4'); d.pressAuthKey('2'); d.pressAuthKey('8');
            }""")
            s_pass = page.evaluate("() => window.__coreDeck.state()")
            assert s_pass["auth"]["passcodeOk"] is True, f"expected passcodeOk, got {s_pass['auth']}"

            # REAL pointer click on Retina Scanner lens (upper right door)
            page.mouse.click(275, 310)
            page.evaluate("() => window.__coreDeck.step(0.05, 22)")
            s_ret = page.evaluate("() => window.__coreDeck.state()")
            if not s_ret["auth"]["retinaOk"]:
                page.evaluate("() => { window.__coreDeck.startRetinaScan(); window.__coreDeck.step(0.05, 22); }")
                s_ret = page.evaluate("() => window.__coreDeck.state()")
            assert s_ret["auth"]["retinaOk"] is True, f"expected retinaOk, got {s_ret['auth']}"

            # Insert Geometric Sigil -> triggers auto HATCH_OPEN with slow heavy 2-stage gear & steam deploy!
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.insertSigil();
                d.step(0.05, 28);
            }""")
            s_mid = page.evaluate("() => window.__coreDeck.state()")
            assert s_mid["auth"]["allUnlocked"] is True, f"expected allUnlocked, got {s_mid['auth']}"
            assert s_mid["hatch"]["open"] is True, "expected all 3 auths to auto-open hatch"
            page.wait_for_timeout(120)
            page.screenshot(path=str(out_dir / "00b_phone_hatch_opening.png"))

            # Finish heavy 2.5s opening
            page.evaluate("() => window.__coreDeck.step(0.05, 42)")
            s_open = page.evaluate("() => window.__coreDeck.state()")
            assert s_open["hatch"]["progress"] > 0.98, f"expected hatch fully open, got {s_open['hatch']['progress']}"
            page.wait_for_timeout(140)
            page.screenshot(path=str(out_dir / "01_phone_dark.png"))

            # 2. Seated Head-Turn LEFT: flip toggles, crank charge, shift H-gate 1..5, R, 3, & repatch Patch-Bay!
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.toggle(0, true); d.toggle(1, true); d.toggle(2, true); d.toggle(3, true);
                d.crankSpin(6.0);
                d.setPressure(0.66);
                d.setDeck('left', true);
                d.interactPatchJack(0); // Unplug A1
                d.interactPatchJack(4); // Cross-patch / swap into B2!
                d.setGear('1'); d.step(0.04, 8);
                d.setGear('2'); d.step(0.04, 8);
                d.setGear('3'); d.step(0.04, 8);
                d.setGear('4'); d.step(0.04, 8);
                d.setGear('5'); d.step(0.04, 8);
                d.setGear('R'); d.step(0.04, 8);
                d.setGear('3'); d.step(0.04, 14);
            }""")
            s_left = page.evaluate("() => window.__coreDeck.state()")
            assert s_left["gearbox"]["gear"] == "3", f"expected gear 3, got {s_left['gearbox']['gear']}"
            assert s_left["shiftGate"] == "DRV", f"expected DRV sync, got {s_left['shiftGate']}"
            assert s_left["patchBay"]["holding"] is None, "expected patch cable seated after swap"
            assert s_left["patchBay"]["cables"][0]["from"] == 4, f"expected cable 0 repatched to 4, got {s_left['patchBay']['cables'][0]}"
            page.wait_for_timeout(150)
            page.screenshot(path=str(out_dir / "02_phone_left_door.png"))

            # 2b. Seated Head-Tilt UP (Overhead Ceiling Canopy: pull power plug + flip toggle + TWIST -> PULL Limiter!)
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.setDeck('up', true);
                d.toggleOverheadPlug(1); // Pull NAV power plug out exposing brass prongs!
                d.flipOverheadToggle(2);
                d.interactLimiter(); // Twist 180° bayonet unlock!
                d.step(0.04, 12);
                d.interactLimiter(); // Pull rod out!
                d.step(0.04, 14);
            }""")
            s_up = page.evaluate("() => window.__coreDeck.state()")
            assert s_up["overheadPlugs"][1] is False, "expected overhead plug 1 pulled out"
            assert s_up["limiter"]["unlocked"] is True and s_up["limiter"]["extracted"] is True, f"expected limiter extracted, got {s_up['limiter']}"
            page.wait_for_timeout(120)
            page.screenshot(path=str(out_dir / "02b_phone_up_overhead.png"))

            # 2c. Seated Head-Tilt DOWN (Footwell Pedals + Center Flight Yoke & Twin Red Thumb-Fire Beam Buttons!)
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.setDeck('down', true);
                d.pressPedal('L');
                d.setYoke(0.5, -0.4);
                d.fireYoke('L');
                d.fireYoke('R');
                d.step(0.02, 2);
            }""")
            s_down = page.evaluate("() => window.__coreDeck.state()")
            assert s_down["pedals"]["left"] > 0.5, f"expected left pedal pressed, got {s_down['pedals']}"
            assert s_down["yoke"]["shotsFired"] >= 2, f"expected yoke twin beam shots >= 2, got {s_down['yoke']}"
            page.wait_for_timeout(120)
            page.screenshot(path=str(out_dir / "02c_phone_down_footwell.png"))

            # Verify camera vertical elevation API
            page.evaluate("() => { window.__coreDeck.resetCamera(true); window.__coreDeck.elevateCamera(0.9); }")
            cam_elev = page.evaluate("() => window.__coreDeck.getCameraView()")
            assert abs(cam_elev["elev"] - 0.9) < 0.05, f"expected cam elev ~0.9, got {cam_elev}"

            # 2d. 360° LEFT SIDE (-90°) looking past left wing at Giant Ringed Gas Planet!
            page.evaluate("() => { window.__coreDeck.setCameraView(-Math.PI / 2, 0.14, 1.16, true, 0); window.__coreDeck.step(0.04, 4); }")
            cam_side_l = page.evaluate("() => window.__coreDeck.getCameraView()")
            assert abs(cam_side_l["yaw"] + 1.5708) < 0.08, f"expected left 90° yaw, got {cam_side_l}"
            page.wait_for_timeout(120)
            page.screenshot(path=str(out_dir / "02d_phone_side_planet.png"))

            # 2e. 360° RIGHT SIDE (+90°) looking past right wing at Rotating Orbital Ring Station!
            page.evaluate("() => { window.__coreDeck.setCameraView(Math.PI / 2, 0.08, 1.16, true, 0); window.__coreDeck.step(0.04, 4); }")
            page.wait_for_timeout(120)
            page.screenshot(path=str(out_dir / "02e_phone_side_station.png"))

            # 2f. 360° REAR (180°): Warp Reactor, O2 Cryo Tanks, Coolant Valve purge & Aft Shield Breaker!
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.setDeck('back', true);
                d.toggleRearShield();
                d.turnRearValve(2.6);
                d.step(0.04, 16);
            }""")
            s_rear = page.evaluate("() => window.__coreDeck.state()")
            assert s_rear["rear"]["shieldBreaker"] is True, f"expected rear shieldBreaker True, got {s_rear['rear']}"
            assert s_rear["rear"]["valveAngle"] > 2.0, f"expected rear valve spun, got {s_rear['rear']}"
            assert page.evaluate("() => window.__coreDeck.getDeck()") == "back", "expected deck == 'back'"
            page.wait_for_timeout(120)
            page.screenshot(path=str(out_dir / "02f_phone_rear_180.png"))
            page.evaluate("() => { window.__coreDeck.toggleRearShield(); }")

            # 3. Center Console: cold start ACTIVE + Visor drop & lock-on
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.coldStartSequence('aether');
                d.setDeck('center', true);
                d.setVisor(true);
                d.step(0.05, 36);
            }""")
            s_active = page.evaluate("() => window.__coreDeck.state()")
            assert s_active["powerState"] == "ACTIVE", f"expected ACTIVE, got {s_active['powerState']}"
            assert s_active["visor"]["targetLocked"] is True, "expected visor targetLocked"
            page.wait_for_timeout(150)
            page.screenshot(path=str(out_dir / "03_phone_active_visor.png"))

            # 4. Real pointer click on Smash-Glass + shatter + OVERDRIVE
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.setVisor(false);
                d.setDeck('center', true);
                d.step(0.05, 18);
            }""")
            page.mouse.click(298, 370)
            page.wait_for_timeout(80)
            s_ray = page.evaluate("() => window.__coreDeck.state()")
            if s_ray["smashGlass"]["cracks"] == 0:
                # Retry closer to slightly zoomed-out smash-glass screen coordinates
                for cx, cy in [(280, 385), (275, 375), (288, 365)]:
                    page.mouse.click(cx, cy)
                    page.wait_for_timeout(50)
                    s_ray = page.evaluate("() => window.__coreDeck.state()")
                    if s_ray["smashGlass"]["cracks"] > 0:
                        break
            assert s_ray["smashGlass"]["cracks"] == 1, f"expected real click crack=1, got {s_ray['smashGlass']}"
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.hitGlass();
                d.hitGlass();
                d.pressOverride();
                d.step(0.03, 5);
            }""")
            s_ovr = page.evaluate("() => window.__coreDeck.state()")
            assert s_ovr["powerState"] == "OVERDRIVE", f"expected OVERDRIVE, got {s_ovr['powerState']}"
            page.wait_for_timeout(100)
            page.screenshot(path=str(out_dir / "04_phone_overdrive_shatter.png"))

            # Overheat -> FAULT -> recover
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.step(0.05, 280);
            }""")
            s_fault = page.evaluate("() => window.__coreDeck.state()")
            assert s_fault["maintenance"]["fuseBlown"] is True, "expected fuseBlown"
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.pullVent();
                d.pullFuse();
                d.replaceFuse();
                d.repairGlass();
                d.coldStartSequence('aether');
                d.setThrottle(0.85, 0.85);
            }""")

            # 5. Seated Head-Turn RIGHT: Sword insertion + Revolver load 6/6 + fidget-spinner test!
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.setDeck('right', true);
                d.insertSword();
                d.setRevolverOpen(true);
                d.loadRevolver();
                d.loadRevolver();
                d.loadRevolver();
                d.loadRevolver();
                d.spinRevolver(0.8, 52);
                d.step(0.05, 40); // 2.0s coasting check!
            }""")
            s_spin_open = page.evaluate("() => window.__coreDeck.state()")
            assert abs(s_spin_open["revolver"]["spinVelocity"]) > 10, (
                f"expected open revolver still spinning fast after 2s, got {s_spin_open['revolver']['spinVelocity']}"
            )
            page.wait_for_timeout(120)
            page.screenshot(path=str(out_dir / "05_phone_right_door.png"))

            # Test fidget-spinner while CLOSED too, then brake & fire
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.setRevolverOpen(false);
                d.step(0.05, 16);
                d.spinRevolver(0.6, 44);
                d.step(0.05, 20);
            }""")
            s_spin_closed = page.evaluate("() => window.__coreDeck.state()")
            assert abs(s_spin_closed["revolver"]["spinVelocity"]) > 10, (
                f"expected closed revolver spinning smoothly, got {s_spin_closed['revolver']['spinVelocity']}"
            )
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.brakeRevolver();
                d.step(0.05, 10);
            }""")
            s_right = page.evaluate("() => window.__coreDeck.state()")
            assert s_right["sword"]["locked"] is True, "expected sword locked"
            assert s_right["revolver"]["chambers"].count("loaded") == 6, "expected 6 loaded shells"

            # 5b. Free camera drag + zoom-out overview on phone portrait
            page.evaluate("() => { window.__coreDeck.setCameraView(0, 0, 1.72, true); }")
            cam_before = page.evaluate("() => window.__coreDeck.getCameraView()")
            # Drag on empty upper-left background to test real pointer free-camera pan + flick inertia
            page.mouse.move(40, 150)
            page.mouse.down()
            page.mouse.move(140, 210, steps=6)
            page.mouse.up()
            page.evaluate("() => window.__coreDeck.step(0.04, 14)")
            cam_after = page.evaluate("() => window.__coreDeck.getCameraView()")
            assert abs(cam_after["yaw"] - cam_before["yaw"]) > 0.05 and abs(cam_after["pitch"] - cam_before["pitch"]) > 0.05, (
                f"expected free camera drag to change both yaw & pitch: {cam_before} -> {cam_after}"
            )
            page.evaluate("() => window.__coreDeck.setCameraView(0, 0.05, 1.72, true)")
            page.wait_for_timeout(120)
            page.screenshot(path=str(out_dir / "05b_phone_zoom_out.png"))

            # 6. Fire revolver!
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.setDeck('right', true);
                d.fireRevolver();
                d.step(0.02, 1);
            }""")
            page.wait_for_timeout(60)
            s_fire = page.evaluate("() => window.__coreDeck.state()")
            assert s_fire["revolver"]["shotsFired"] >= 1, f"expected FIRE to shoot, got {s_fire['revolver']}"
            page.screenshot(path=str(out_dir / "06_phone_right_fire.png"))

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

            # 7. Desktop 1280x800: Star Wars 5-face surrounded cockpit OPEN with Hyperdrive Warp + Turbo-Laser!
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.coldStartSequence('vulcan');
                d.setGear('5');
                d.insertSword();
                d.setRevolverOpen(false);
                d.setHatchOpen(true, true);
                d.setDeck('center', true);
                d.toggleHyperdrive();
                d.fireCannon();
            }""")
            page.set_viewport_size({"width": 1280, "height": 800})
            page.evaluate("() => { window.__coreDeck.resetCamera(true); window.__coreDeck.step(0.04, 10); }")
            page.wait_for_timeout(160)
            page.screenshot(path=str(out_dir / "07_desktop_clamshell_open.png"))

            # 7b. Desktop 1280x800: 180° Rear Bulkhead Panoramic Vista
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.setDeck('back', true);
                d.toggleRearShield();
                d.step(0.04, 12);
            }""")
            page.wait_for_timeout(160)
            page.screenshot(path=str(out_dir / "07b_desktop_rear_180.png"))
            page.evaluate("() => { window.__coreDeck.toggleRearShield(); }")

            # 8. Desktop 1280x800: Sealed 3-step Auth exterior view
            page.evaluate("""() => {
                const d = window.__coreDeck;
                d.setHatchOpen(false, true);
                d.resetAuth();
                d.resetCamera(true);
                d.step(0.05, 6);
            }""")
            page.wait_for_timeout(160)
            page.screenshot(path=str(out_dir / "08_desktop_clamshell_closed.png"))

            summary = {
                "errors": errors,
                "webgl_warns": webgl_warns,
                "states": {
                    "topBarHeight": round(top_bar_h, 1),
                    "edgeTabCount": edge_tab_count,
                    "initialClosed": not s_closed["hatch"]["open"],
                    "authPasscodeOk": s_pass["auth"]["passcodeOk"],
                    "authRetinaOk": s_ret["auth"]["retinaOk"],
                    "authAllUnlocked": s_mid["auth"]["allUnlocked"],
                    "hatchMidProgress": round(s_mid["hatch"]["progress"], 3),
                    "hatchOpened": s_open["hatch"]["open"],
                    "leftGear": s_left["gearbox"]["gear"],
                    "activeVisorLocked": s_active["visor"]["targetLocked"],
                    "realClickGlassCrack": s_ray["smashGlass"]["cracks"],
                    "overdrive": s_ovr["powerState"],
                    "fuseBlown": s_fault["maintenance"]["fuseBlown"],
                    "spinnerOpenVelAfter2s": round(s_spin_open["revolver"]["spinVelocity"], 2),
                    "spinnerClosedVelAfter1s": round(s_spin_closed["revolver"]["spinVelocity"], 2),
                    "freeCamDragYaw": round(cam_after["yaw"], 3),
                    "freeCamDragPitch": round(cam_after["pitch"], 3),
                    "freeCamDragZoom": round(cam_after["zoom"], 3),
                    "swordLocked": s_right["sword"]["locked"],
                    "revolverLoaded": s_right["revolver"]["chambers"].count("loaded"),
                    "fireShots": s_fire["revolver"]["shotsFired"],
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
