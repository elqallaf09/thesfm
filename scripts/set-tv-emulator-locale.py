"""Choose a system language in Android TV Settings on a single disposable emulator."""
import argparse
import re
import subprocess
import time
import unicodedata
import xml.etree.ElementTree as ET

LOCALE_SETTINGS = "android.settings.LOCALE_SETTINGS"
DUMP = "/data/local/tmp/sfm-tv-language-settings.xml"
LABELS = {"ar": ("العربية", "arabic"), "fr": ("français", "french")}
REGIONS = {
    "ar": ("الكويت", "kuwait", "مصر", "egypt", "السعودية", "saudi arabia"),
    "fr": ("france",),
}


def adb(*args):
    return subprocess.check_output(["adb", *args], encoding="utf-8", timeout=20).strip()


def text_of(node):
    value = node.get("text") or node.get("content-desc") or ""
    # Some RTL language labels are wrapped in bidi marks.
    return "".join(c for c in value if unicodedata.category(c) != "Cf").strip().casefold()


def rect(node):
    return tuple(map(int, re.findall(r"-?\d+", node.get("bounds", ""))))


def configuration_language(config):
    # Android resource qualifiers use fr-rFR or b+fr+FR, possibly after MCC/MNC.
    line = re.search(r"^config:\s*(\S+)", config, re.M)
    if line:
        match = re.match(r"^(?:(?:mcc\d+|mnc\d+)-)*(?:b\+)?([a-z]{2,3})(?=[,+-]|$)", line[1])
        if match:
            return match[1]
    return None


def set_locale(language):
    attached = adb("devices").splitlines()[1:]
    if len(attached) != 1 or not re.fullmatch(r"emulator-\d+\s+device", attached[0].strip()):
        raise RuntimeError("Expected exactly one attached emulator")
    serial = attached[0].split()[0]

    def shell(*args):
        return adb("-s", serial, "shell", *args)

    def press(key, times=1):
        shell("input", "dpad", "keyevent", *([key] * times))

    if "1" not in (shell("getprop", "ro.boot.qemu"), shell("getprop", "ro.kernel.qemu")):
        raise RuntimeError("Expected an emulator")
    if "feature:android.software.leanback" not in shell("pm", "list", "features").splitlines():
        raise RuntimeError("Expected the Android TV Leanback feature")
    component = shell("cmd", "package", "resolve-activity", "--brief", "-a", LOCALE_SETTINGS).splitlines()[-1]
    if "/" not in component:
        raise RuntimeError("Android TV language settings activity is unavailable")
    package = component.split("/", 1)[0]

    def snapshot():
        shell("uiautomator", "dump", DUMP)
        tree = ET.fromstring(adb("-s", serial, "exec-out", "cat", DUMP))
        return [n for n in tree.iter("node") if n.get("package") == package
                and len(rect(n)) == 4 and n.get("enabled") == "true"]

    def language_rank(name):
        for prefix in LABELS[language]:
            if name == prefix:
                return 0
            if name.startswith((prefix + " ", prefix + "(")):
                if any(region in name for region in REGIONS[language]):
                    return 1
                return 2
        return 3

    def configured():
        config = shell("am", "get-config")
        if configuration_language(config) == language:
            print("Active Android configuration:", config.splitlines()[0])
            return True
        return False

    shell("am", "start", "-W", "-a", LOCALE_SETTINGS)
    started = time.monotonic()
    last_view = None
    direction = "KEYCODE_DPAD_DOWN"
    chose_language = False
    last_activation = None
    labels = []
    try:
        while time.monotonic() - started < 210:
            if configured():
                press("KEYCODE_HOME")
                return
            nodes = snapshot()
            if not nodes:
                time.sleep(0.4)
                continue
            labels = list(dict.fromkeys(text_of(n) for n in nodes if text_of(n)))
            candidates = [n for n in nodes if language_rank(text_of(n)) < 3]
            # The country screen repeats the language as a heading. Select the
            # visible country row before considering that heading again.
            target = next((n for region in REGIONS[language] for n in nodes
                           if chose_language and text_of(n) == region), None)
            if target is None and candidates:
                target = min(candidates, key=lambda n: language_rank(text_of(n)))

            focused = next((n for n in nodes if n.get("focused") == "true"), None)
            if target is not None:
                left, top, right, bottom = rect(target)
                y = (top + bottom) // 2
                activation = (text_of(target), rect(target), tuple(labels))
                if focused is None or activation == last_activation:
                    # Some Settings layouts use separate panes or expose no focused row.
                    shell("input", "tap", str((left + right) // 2), str(y))
                else:
                    _, ftop, _, fbottom = rect(focused)
                    if not ftop <= y <= fbottom:
                        press("KEYCODE_DPAD_DOWN" if y > fbottom else "KEYCODE_DPAD_UP")
                        continue
                    press("KEYCODE_DPAD_CENTER")
                last_activation = activation
                chose_language = True
                time.sleep(1)
                continue

            # Scroll a few rows at a time, retaining overlap between samples.
            view = (tuple(labels), rect(focused) if focused is not None else ())
            if view == last_view:
                if direction == "KEYCODE_DPAD_UP":
                    break
                direction = "KEYCODE_DPAD_UP"
            last_view = view
            press(direction, min(4, max(1, len(labels) - 2)))
        raise RuntimeError(f"Could not verify Android system language {language!r}. "
                           f"Last visible Settings labels: {labels[:12]}")
    finally:
        shell("rm", "-f", DUMP)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("language", choices=tuple(LABELS))
    set_locale(parser.parse_args().language)
