"""Put the 5 built-in brand profiles in the database (idempotent). Run: .venv/bin/python -m worker.seed_presets"""
from . import env

env.load()
from direk import brand  # noqa: E402

from . import store  # noqa: E402


def main():
    existing = {r["name"]: r for r in store.select("brand_profiles", user_id="is.null")}
    for name, cfg in brand.all_presets().items():
        if name in existing:
            store.patch("brand_profiles", {"id": existing[name]["id"]}, {"config": cfg})
        else:
            store.insert("brand_profiles", {"user_id": None, "name": name, "source": "preset", "config": cfg})
    print("presets:", sorted(r["name"] for r in store.select("brand_profiles", user_id="is.null")))


if __name__ == "__main__":
    main()
