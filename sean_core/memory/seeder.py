"""Generic JSON importer for seeding structured user profiles and boundaries into SQLite."""

import json
from pathlib import Path

from pydantic import BaseModel, Field

from sean_core.memory.models import ConfidenceLevel, ProfileDomain, TraitSource
from sean_core.memory.store import MemoryStore


class SeedTrait(BaseModel):
    domain: ProfileDomain
    key: str = Field(min_length=1)
    value: str = Field(min_length=1)
    confidence: ConfidenceLevel = "explicitly_confirmed"
    source: TraitSource = "user_provided"


class SeedBoundary(BaseModel):
    name: str = Field(min_length=1)
    reason: str = Field(min_length=1)
    active: bool = True


class ProfileSeedBundle(BaseModel):
    """Schema for an external JSON profile seed file (kept inside gitignored `data/`)."""

    traits: list[SeedTrait] = Field(default_factory=list)
    boundaries: list[SeedBoundary] = Field(default_factory=list)


def import_profile_json(
    store: MemoryStore,
    json_path: Path,
    *,
    overwrite: bool = False,
) -> dict[str, int]:
    """Import traits and context boundaries from a JSON file without clobbering edits."""
    raw = json.loads(json_path.read_text(encoding="utf-8"))
    bundle = ProfileSeedBundle.model_validate(raw)

    existing_traits = {(t.domain, t.key) for t in store.get_profile()}
    existing_boundaries = {b.name for b in store.list_boundaries(active_only=False)}

    traits_added = 0
    for trait in bundle.traits:
        if not overwrite and (trait.domain, trait.key) in existing_traits:
            continue
        store.upsert_trait(
            trait.domain,
            trait.key,
            trait.value,
            confidence=trait.confidence,
            source=trait.source,
        )
        traits_added += 1

    boundaries_added = 0
    for boundary in bundle.boundaries:
        if not overwrite and boundary.name in existing_boundaries:
            continue
        store.set_boundary(boundary.name, boundary.reason, active=boundary.active)
        boundaries_added += 1

    return {"traits_added": traits_added, "boundaries_added": boundaries_added}
