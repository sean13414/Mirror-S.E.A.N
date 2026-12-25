"""Natural-language avatar command models and fast direct-command parser."""

import re
from typing import Any, Literal

from pydantic import BaseModel, Field

AvatarActionName = Literal[
    "jump",
    "wave",
    "dance",
    "spin",
    "backflip",
    "sit",
    "stand",
    "walk",
    "stretch",
    "bow",
    "celebrate",
    "work_laptop",
    "read_book",
    "sleep",
    "swim_pool",
    "teach_board",
    "show_code",
    "science_lab",
    "rocket_launch",
    "idea_bulb",
    "music_vibe",
    "coffee_break",
]


class AvatarCommand(BaseModel):
    """One animated action (and optional spoken line / prop payload) for S.E.A.N.'s 3D avatar."""

    action: AvatarActionName
    say: str | None = None
    duration_seconds: float = Field(default=2.6, ge=0.5, le=15.0)
    payload: dict[str, Any] = Field(default_factory=dict)


_QUESTION_RE = re.compile(
    r"^\s*(what|why|how|when|where|who|which|explain|tell me|define)\b",
    re.IGNORECASE,
)

_SAY_RE = re.compile(
    r"\bsay\s+[\"']?([^\"'\n,.!?]+?)[\"']?(?=\s+(?:and|then|to me|at me)\b|[,.!?]|$)",
    re.IGNORECASE,
)

_FILLER_WORDS = frozenset(
    {
        "please",
        "can",
        "could",
        "would",
        "hey",
        "sean",
        "do",
        "does",
        "did",
        "make",
        "him",
        "yourself",
        "to",
        "me",
        "at",
        "on",
        "in",
        "my",
        "your",
        "a",
        "an",
        "the",
        "and",
        "then",
        "also",
        "now",
        "just",
        "go",
        "for",
        "of",
        "with",
        "up",
        "down",
        "around",
        "back",
        "quick",
        "take",
        "pull",
        "out",
        "open",
        "some",
    }
)

_ACTION_PATTERNS: tuple[tuple[AvatarActionName, re.Pattern[str], float], ...] = (
    ("backflip", re.compile(r"\b(backflip|back flip|flip)\b", re.IGNORECASE), 1.8),
    ("jump", re.compile(r"\b(jump|hop|leap)\b", re.IGNORECASE), 1.5),
    ("wave", re.compile(r"\b(wave|greet)\b", re.IGNORECASE), 2.2),
    ("dance", re.compile(r"\b(dance|boogie|groove|vibe)\b", re.IGNORECASE), 3.6),
    ("spin", re.compile(r"\b(spin|twirl|turn around)\b", re.IGNORECASE), 1.8),
    ("celebrate", re.compile(r"\b(celebrate|cheer|hooray|victory)\b", re.IGNORECASE), 2.6),
    ("bow", re.compile(r"\b(bow|take a bow)\b", re.IGNORECASE), 2.2),
    ("stretch", re.compile(r"\b(stretch|yawn)\b", re.IGNORECASE), 2.4),
    ("work_laptop", re.compile(r"\b(code|laptop|type|work on laptop)\b", re.IGNORECASE), 8.0),
    ("read_book", re.compile(r"\b(read|study|book)\b", re.IGNORECASE), 8.0),
    ("sleep", re.compile(r"\b(sleep|nap|rest)\b", re.IGNORECASE), 6.0),
    ("sit", re.compile(r"\b(sit|sit down|chair)\b", re.IGNORECASE), 6.0),
    ("stand", re.compile(r"\b(stand|stand up|get up)\b", re.IGNORECASE), 2.0),
    ("walk", re.compile(r"\b(walk|stroll|roam|pace)\b", re.IGNORECASE), 5.0),
    ("swim_pool", re.compile(r"\b(swim|swimming pool|dive)\b", re.IGNORECASE), 7.5),
)

_ACTION_CONFIRMATIONS: dict[AvatarActionName, str] = {
    "jump": "Jumping!",
    "wave": "Hi there!",
    "dance": "Dancing!",
    "spin": "Spinning around!",
    "backflip": "Watch this backflip!",
    "sit": "Pulling up my chair.",
    "stand": "Standing back up!",
    "walk": "Going for a walk.",
    "stretch": "Nice stretch!",
    "bow": "At your service.",
    "celebrate": "Woohoo!",
    "work_laptop": "Opening my laptop to work.",
    "read_book": "Opening my book to study.",
    "sleep": "Bzzz..",
    "swim_pool": "Cannonball! Jumping into the pool!",
    "teach_board": "Rolling out the whiteboard!",
    "show_code": "Pulling up the code on my laptop!",
    "science_lab": "Bringing out the science hologram!",
    "rocket_launch": "3... 2... 1... Liftoff!",
    "idea_bulb": "Ooh, I've got an idea!",
    "music_vibe": "Turning on the beats!",
    "coffee_break": "Taking a cozy break!",
}

_FENCED_CODE_RE = re.compile(r"```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```")
_INLINE_CODE_RE = re.compile(r"`([^`\n]{4,})`")
_TOPIC_RULES: tuple[tuple[AvatarActionName, re.Pattern[str], float], ...] = (
    (
        "swim_pool",
        re.compile(
            r"\b(swim|swimming|pool|dive|diving|ocean|beach|splash|"
            r"float|breaststroke|freestyle)\b",
            re.IGNORECASE,
        ),
        7.5,
    ),
    (
        "rocket_launch",
        re.compile(
            r"\b(rocket|astronaut|spacecraft|moon|mars|orbit|galaxy|"
            r"nasa|isro|black hole|solar system)\b",
            re.IGNORECASE,
        ),
        6.8,
    ),
    (
        "science_lab",
        re.compile(
            r"\b(physics|chemistry|biology|atom|molecule|electron|gravity|"
            r"quantum|photosynthesis|dna|experiment|reaction)\b",
            re.IGNORECASE,
        ),
        7.4,
    ),
    (
        "music_vibe",
        re.compile(
            r"\b(music|song|sing|melody|guitar|piano|beat|rhythm|lyrics|concert)\b",
            re.IGNORECASE,
        ),
        5.5,
    ),
    (
        "idea_bulb",
        re.compile(
            r"\b(brainstorm|invent|innovation|epiphany|puzzle|riddle|creative idea)\b",
            re.IGNORECASE,
        ),
        5.2,
    ),
    (
        "coffee_break",
        re.compile(
            r"\b(coffee|tea|relax|chill|take a break|tired|exhausted|sleepy)\b",
            re.IGNORECASE,
        ),
        6.5,
    ),
    (
        "read_book",
        re.compile(r"\b(novel|literature|chapter|poem|storytelling)\b", re.IGNORECASE),
        6.0,
    ),
    (
        "celebrate",
        re.compile(
            r"\b(congrats|congratulations|woohoo|nailed it|hooray|victory)\b",
            re.IGNORECASE,
        ),
        3.2,
    ),
)
_CODE_KEYWORD_RE = re.compile(
    r"\b(python|javascript|typescript|coding|programming|function|"
    r"algorithm|debug|variable|loop|class|html|css|sql|regex|api)\b",
    re.IGNORECASE,
)
_TEACH_KEYWORD_RE = re.compile(
    r"\b(teach|explain|whiteboard|lesson|tutor|homework|algebra|"
    r"geometry|equation|formula|concept|how does|how do|what is|why does|why is)\b",
    re.IGNORECASE,
)


def _clean_spoken_phrase(raw: str) -> str:
    phrase = raw.strip().rstrip(".")
    if not phrase:
        return ""
    return phrase[0].upper() + phrase[1:] + ("!" if len(phrase.split()) <= 4 else "")


def parse_direct_avatar_commands(text: str) -> tuple[list[AvatarCommand], bool]:
    """Detect direct avatar action requests (e.g. 'jump', 'say hi and wave to me').

    Returns `(commands, is_pure_command)` where `is_pure_command` is True only when
    the entire prompt is a direct puppet/action command rather than a knowledge query.
    """
    cleaned = text.strip()
    if not cleaned or _QUESTION_RE.match(cleaned):
        return [], False

    # Only treat short imperative messages as direct pure avatar commands
    word_count = len(cleaned.split())
    if word_count > 12:
        return [], False

    say_match = _SAY_RE.search(cleaned)
    spoken_text = _clean_spoken_phrase(say_match.group(1)) if say_match else None

    matched: list[tuple[int, AvatarCommand]] = []
    spans: list[tuple[int, int]] = []
    if say_match:
        spans.append(say_match.span())
    for action, pattern, duration in _ACTION_PATTERNS:
        hit = pattern.search(cleaned)
        if hit:
            matched.append(
                (
                    hit.start(),
                    AvatarCommand(action=action, say=None, duration_seconds=duration),
                )
            )
            spans.append(hit.span())

    if not matched:
        return [], False

    matched.sort(key=lambda item: item[0])
    commands = [cmd for _, cmd in matched]
    if spoken_text:
        commands[0] = commands[0].model_copy(update={"say": spoken_text})

    # Verify no unrelated non-filler words remain (so mixed requests go to the LLM)
    remainder_chars = list(cleaned)
    for start, end in spans:
        for idx in range(start, end):
            remainder_chars[idx] = " "
    remainder_tokens = re.findall(r"[a-z0-9_]+", "".join(remainder_chars).lower())
    if any(tok not in _FILLER_WORDS for tok in remainder_tokens):
        return [], False

    return commands, True


def format_avatar_command_reply(commands: list[AvatarCommand]) -> str:
    """Create a natural, concise reply when S.E.A.N. performs a direct command."""
    for cmd in commands:
        if cmd.say:
            return cmd.say
    if len(commands) == 1:
        return _ACTION_CONFIRMATIONS[commands[0].action]
    names = ", ".join(cmd.action.replace("_", " ") for cmd in commands)
    return f"Got it — {names}!"


def _clip_line(text: str, max_len: int = 44) -> str:
    cleaned = re.sub(r"\s+", " ", text).strip()
    if len(cleaned) <= max_len:
        return cleaned
    return cleaned[: max_len - 1].rstrip() + "…"


def _extract_code_payload(user_message: str, reply_text: str) -> dict[str, Any]:
    """Pull actual code lines from the reply (or build a concise fallback snippet)."""
    match = _FENCED_CODE_RE.search(reply_text)
    if match:
        lang = (match.group(1) or "code").strip() or "code"
        raw_lines = [ln.rstrip() for ln in match.group(2).splitlines() if ln.strip()]
        snippet = "\n".join(raw_lines[:10])
    else:
        lang = "python" if "python" in f"{user_message} {reply_text}".lower() else "code"
        inline_hits = _INLINE_CODE_RE.findall(reply_text)
        if inline_hits:
            snippet = "\n".join(inline_hits[:6])
        else:
            snippet = f"# Topic: {_clip_line(user_message, 34)}\n# Explaining logic live..."
    return {
        "title": f"{lang.upper()} · {_clip_line(user_message, 28)}",
        "language": lang,
        "code": snippet,
    }


def _extract_board_payload(user_message: str, reply_text: str) -> dict[str, Any]:
    """Extract clean title and key points from S.E.A.N.'s explanation for the whiteboard."""
    heading_match = re.search(r"^\s{0,3}#{1,4}\s+(.+)$", reply_text, re.MULTILINE)
    raw_title = heading_match.group(1) if heading_match else user_message
    raw_title = re.sub(r"[`*]+", "", raw_title).strip()
    title = _clip_line(raw_title or "Key Notes", 34)

    lines: list[str] = []
    for raw_line in reply_text.splitlines():
        stripped = raw_line.strip()
        if not stripped or stripped.startswith("```"):
            continue
        if re.match(r"^([-*•]|\d+\.)\s+", stripped):
            item = re.sub(r"^([-*•]|\d+\.)\s+", "", stripped)
            item = re.sub(r"[`*]+", "", item).strip()
            if item:
                lines.append("• " + _clip_line(item, 42))
        if len(lines) >= 5:
            break

    if not lines:
        plain = re.sub(r"[`#*]+", "", reply_text).strip()
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", plain) if len(s.strip()) > 8]
        for sent in sentences[:4]:
            lines.append("• " + _clip_line(sent, 42))

    if not lines:
        lines = ["• Let's break this down step by step!"]

    return {"title": title, "lines": lines}


def infer_contextual_avatar_actions(user_message: str, reply_text: str) -> list[AvatarCommand]:
    """Choose rich contextual 3D scene props & actions from the conversation topic and reply."""
    combined = f"{user_message}\n{reply_text}".strip()
    if not combined:
        return []

    # 1. Actual code / programming discussion -> bring laptop & project real code on screen
    if _FENCED_CODE_RE.search(reply_text) or _CODE_KEYWORD_RE.search(user_message):
        return [
            AvatarCommand(
                action="show_code",
                duration_seconds=9.5,
                payload=_extract_code_payload(user_message, reply_text),
            )
        ]

    # 2. Swimming / ocean / diving -> pool pops up + dive & swim
    swim_action, swim_pattern, swim_dur = _TOPIC_RULES[0]
    if swim_pattern.search(combined):
        return [AvatarCommand(action=swim_action, duration_seconds=swim_dur, payload={})]

    # 3. Explicit teaching / whiteboard request -> roll out whiteboard from left with teacher props
    if re.search(r"\b(teach|whiteboard|lesson|homework|tutor)\b", user_message, re.IGNORECASE):
        return [
            AvatarCommand(
                action="teach_board",
                duration_seconds=9.5,
                payload=_extract_board_payload(user_message, reply_text),
            )
        ]

    # 4. Vivid topical scenes (rocket launch, science lab, music, ideas, coffee, reading, celebrate)
    for action, pattern, duration in _TOPIC_RULES[1:]:
        if pattern.search(combined):
            payload: dict[str, Any] = {}
            if action in {"science_lab", "rocket_launch", "idea_bulb"}:
                payload["title"] = _clip_line(user_message, 32)
            return [
                AvatarCommand(
                    action=action,
                    duration_seconds=duration,
                    payload=payload,
                )
            ]

    # 5. Explanations / structured answers -> roll out the whiteboard with key notes
    has_structured_lesson = len(reply_text) >= 180 and bool(
        re.search(r"^\s*(?:[-*•]|\d+\.|#{1,4})\s+", reply_text, re.MULTILINE)
    )
    if _TEACH_KEYWORD_RE.search(user_message) or has_structured_lesson:
        return [
            AvatarCommand(
                action="teach_board",
                duration_seconds=9.5,
                payload=_extract_board_payload(user_message, reply_text),
            )
        ]

    return []
