"""The 24 bundled open-licence (OFL) fonts a brand profile can pick from. Files live in assets/fonts/."""
from __future__ import annotations

from pathlib import Path

DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"

# family -> (file, is_variable, default weight)
FAMILIES: dict[str, tuple[str, bool, int]] = {
    "Inter": ("Inter.ttf", True, 800),
    "Poppins": ("Poppins-Bold.ttf", False, 700),
    "Montserrat": ("Montserrat.ttf", True, 800),
    "Bebas Neue": ("BebasNeue-Regular.ttf", False, 400),
    "Anton": ("Anton-Regular.ttf", False, 400),
    "Oswald": ("Oswald.ttf", True, 700),
    "Playfair Display": ("PlayfairDisplay.ttf", True, 700),
    "Lora": ("Lora.ttf", True, 700),
    "Caveat": ("Caveat.ttf", True, 700),
    "Pacifico": ("Pacifico-Regular.ttf", False, 400),
    "Space Grotesk": ("SpaceGrotesk.ttf", True, 700),
    "DM Sans": ("DMSans.ttf", True, 800),
    "Bangers": ("Bangers_400Regular.ttf", False, 400),
    "Permanent Marker": ("PermanentMarker_400Regular.ttf", False, 400),
    "Righteous": ("Righteous_400Regular.ttf", False, 400),
    "Archivo Black": ("ArchivoBlack_400Regular.ttf", False, 400),
    "Lobster": ("Lobster_400Regular.ttf", False, 400),
    "Dancing Script": ("DancingScript_700Bold.ttf", False, 400),
    "Press Start 2P": ("PressStart2P_400Regular.ttf", False, 400),
    "Roboto Slab": ("RobotoSlab_800ExtraBold.ttf", False, 400),
    "Rubik": ("Rubik_800ExtraBold.ttf", False, 400),
    "Fredoka": ("Fredoka_700Bold.ttf", False, 400),
    "Satisfy": ("Satisfy_400Regular.ttf", False, 400),
    "Baloo 2": ("Baloo2_800ExtraBold.ttf", False, 400),
}
DEFAULT_FAMILY = "Inter"
FAMILY_NAMES = list(FAMILIES)

# The older "feel" words from the first version of Direk map onto families.
FEEL_TO_FAMILY = {"bold": "Montserrat", "clean": "Inter", "playful": "Pacifico", "elegant": "Playfair Display",
                  "minimal": "DM Sans", "handwritten": "Caveat"}


def load(family: str | None, size: int, weight: int | None = None):
    """A Pillow font for `family` at `size` px. Variable fonts get the requested weight."""
    from PIL import ImageFont
    name = family if family in FAMILIES else FEEL_TO_FAMILY.get((family or "").lower(), DEFAULT_FAMILY)
    file, variable, default_w = FAMILIES[name]
    path = DIR / file
    if not path.exists():                                   # assets missing: fall back to a system font
        for alt in ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/System/Library/Fonts/Helvetica.ttc"):
            if Path(alt).exists():
                return ImageFont.truetype(alt, size)
        return ImageFont.load_default(size)
    f = ImageFont.truetype(str(path), size)
    if variable:
        try:
            w = max(100, min(900, int(weight or default_w)))
            f.set_variation_by_axes([w if str(a.get("name", b"")).lower().endswith(("weight", "b'weight'")) or a.get("name") in (b"Weight", "Weight")
                                     else a.get("default", 0) for a in f.get_variation_axes()])
        except Exception:                                   # a font without weight axis keeps its default
            pass
    return f
