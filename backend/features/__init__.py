"""Feature discovery: adding a feature package with feature.py registers its settings."""
import importlib, pkgutil

def discover_features():
    for info in pkgutil.iter_modules(__path__):
        if info.name == "registry":
            continue
        try:
            importlib.import_module(f"features.{info.name}.feature")
        except ModuleNotFoundError as exc:
            # Ignore plain files/packages without a feature declaration.
            if exc.name not in {f"features.{info.name}.feature", f"features.{info.name}"}:
                raise

# Built-in settings register on import; feature code can be extended without touching core routes.
discover_features()
