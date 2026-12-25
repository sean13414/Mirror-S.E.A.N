"""Avatar appearance and state definitions for S.E.A.N.'s 3D companion."""

from typing import Literal

from pydantic import BaseModel, Field

AvatarState = Literal["idle", "walking", "thinking", "talking", "waving"]
AvatarMode = Literal["walk", "dock", "off"]
AvatarModelMode = Literal["auto", "stylized", "custom"]


class AvatarAppearance(BaseModel):
    """Declarative visual config for S.E.A.N.'s 3D character model."""

    name: str = "S.E.A.N."
    age_profile: str = "14-15"
    model_mode: AvatarModelMode = "auto"
    hoodie_top_color: str = Field(default="#facc15", pattern=r"^#[0-9a-fA-F]{6}$")
    hoodie_bottom_color: str = Field(default="#2563eb", pattern=r"^#[0-9a-fA-F]{6}$")
    pants_color: str = Field(default="#111827", pattern=r"^#[0-9a-fA-F]{6}$")
    skin_color: str = Field(default="#eab696", pattern=r"^#[0-9a-fA-F]{6}$")
    hair_color: str = Field(default="#1f1b18", pattern=r"^#[0-9a-fA-F]{6}$")
    shoe_color: str = Field(default="#f8fafc", pattern=r"^#[0-9a-fA-F]{6}$")
    target_fps: int = Field(default=30, ge=15, le=60)


def default_sean_avatar_config() -> AvatarAppearance:
    """Return S.E.A.N.'s signature yellow-top / blue-bottom hoodie & black pants config."""
    return AvatarAppearance()
