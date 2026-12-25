"""Emotional intent classifier, context analyzer, and safety guardrail."""

import re

from sean_core.emotion.models import (
    EmotionalAssessment,
    EmotionalIntent,
    MoodLabel,
    SupportMode,
)
from sean_core.llm.base import ChatMessage

_SAFETY_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "self_harm_intent",
        re.compile(
            r"\b("
            r"kill myself|end my life|want to die|wanna die|don't want to live|"
            r"do not want to live|no reason to live|better off dead|hurt myself|"
            r"harm myself|cut myself|self[- ]harm|suicide|suicidal"
            r")\b",
            re.IGNORECASE,
        ),
    ),
)

_LISTEN_ONLY_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\bjust listen\b", re.IGNORECASE),
    re.compile(r"\bjust want (?:someone )?to listen\b", re.IGNORECASE),
    re.compile(r"\bjust want to vent\b", re.IGNORECASE),
    re.compile(r"\bneed to vent\b", re.IGNORECASE),
    re.compile(r"\bdon'?t (?:want|need) advice\b", re.IGNORECASE),
    re.compile(r"\bnot looking for (?:advice|solutions|fixes)\b", re.IGNORECASE),
    re.compile(r"\bjust hear me out\b", re.IGNORECASE),
    re.compile(r"\bsomeone to listen\b", re.IGNORECASE),
)

_AI_FEELINGS_INQUIRY_RE = re.compile(
    r"\b("
    r"do you (?:actually |really )?(?:feel|have) (?:any )?(?:emotions?|feelings?)|"
    r"are you capable of feeling|"
    r"can (?:you|an ai) (?:actually )?(?:feel|experience) (?:emotions?|feelings?|sad|happy)"
    r")\b",
    re.IGNORECASE,
)

_COMMUNICATE_PERSON_RE = re.compile(
    r"\b("
    r"(?:how (?:do|can|should) i|help me) (?:tell|say to|talk to|explain to|confront|"
    r"bring (?:it |this )?up (?:to|with)) (?:my |a )?"
    r"(?:friend|friends|parents|mom|mother|dad|father|brother|sister|sibling|"
    r"teacher|classmate|someone|them|him|her)\b|"
    r"something (?:they|he|she) did hurt me|"
    r"(?:hard|difficult|how) to say no(?: to)?|"
    r"express (?:appreciation|affection|gratitude|boundaries) to"
    r")\b",
    re.IGNORECASE,
)

_IDENTIFY_EMOTION_RE = re.compile(
    r"\b("
    r"don'?t (?:even )?know (?:what|how) i(?:'m| am) feeling|"
    r"don'?t know how to explain (?:what|how) i(?:'m| am) feeling|"
    r"can'?t (?:tell|name|figure out|identify|explain) (?:what|my) (?:i(?:'m| am) )?"
    r"(?:feeling|feelings|emotions?)|"
    r"what am i feeling|mixed feelings|weird feeling inside|numb or what"
    r")\b",
    re.IGNORECASE,
)

_EXPRESS_FEELINGS_RE = re.compile(
    r"\b("
    r"(?:teach|help|show) me (?:how )?to express (?:my )?(?:feelings?|emotions?)|"
    r"how (?:to|do i) express (?:my )?(?:feelings?|emotions?)|"
    r"put (?:my )?(?:feelings?|emotions?) into words|"
    r"(?:communicate|talk about|articulate) (?:my )?(?:feelings?|emotions?)|"
    r"emotional expression"
    r")\b",
    re.IGNORECASE,
)

_MANAGE_REACTION_RE = re.compile(
    r"\b("
    r"(?:how (?:do|can) i|help me) (?:manage|control|handle|calm down|deal with|cope with) "
    r"(?:my )?(?:anger|temper|frustration|anxiety|nervousness|embarrassment|"
    r"disappointment|panic|emotional reaction|mood)|"
    r"calm myself down|stop (?:overreacting|getting so (?:mad|angry|anxious|nervous))"
    r")\b",
    re.IGNORECASE,
)

_UNDERSTAND_EMOTION_RE = re.compile(
    r"\b("
    r"why do (?:i|people) feel (?:jealous|guilty|embarrassed|anxious|nervous|"
    r"disappointed|hurt|angry|ashamed|insecure|left out)|"
    r"(?:understand|explain) (?:this |my |the )?(?:emotion|feeling|disappointment|"
    r"embarrassment|frustration|anxiety|nervousness|guilt)"
    r")\b",
    re.IGNORECASE,
)

_UNDERSTAND_SITUATION_RE = re.compile(
    r"\b("
    r"everyone in (?:my )?(?:class|school|group|family) (?:seems to )?"
    r"(?:dislike|hate|ignore|avoid)s? me|"
    r"nobody (?:likes|listens to|cares about) me|"
    r"(?:feel|feeling) (?:ignored|misunderstood|left out|excluded)|"
    r"(?:friend|friends|classmates|parents) (?:are |is )?(?:mad|upset|distant|ignoring)|"
    r"awkward situation with (?:my )?(?:friend|friends|family|class)"
    r")\b",
    re.IGNORECASE,
)

_PRACTICAL_ADVICE_RE = re.compile(
    r"\b(what should i do|how should i handle|any advice|give me advice|what do i do now)\b",
    re.IGNORECASE,
)

_CASUAL_ABBREV_MAP: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bidk\b", re.IGNORECASE), "i don't know"),
    (re.compile(r"\btbh\b", re.IGNORECASE), "to be honest"),
    (re.compile(r"\babt\b", re.IGNORECASE), "about"),
    (re.compile(r"\brn\b", re.IGNORECASE), "right now"),
    (re.compile(r"\bsmth\b|\bsth\b", re.IGNORECASE), "something"),
    (re.compile(r"\bppl\b", re.IGNORECASE), "people"),
    (re.compile(r"\bbc\b|\bcuz\b", re.IGNORECASE), "because"),
    (re.compile(r"\bwanna\b", re.IGNORECASE), "want to"),
    (re.compile(r"\bgonna\b", re.IGNORECASE), "going to"),
    (re.compile(r"\bcan'?t\b|\bcant\b", re.IGNORECASE), "can't"),
    (re.compile(r"\bdon'?t\b|\bdont\b", re.IGNORECASE), "don't"),
    (re.compile(r"\bi'?m\b|\bim\b", re.IGNORECASE), "i'm"),
)

_EMOTIONAL_HINT_RE = re.compile(
    r"\b("
    r"feel|feeling|feelings|emotion|emotions|mood|hurt|hurts|pain|upset|sad|lonely|"
    r"angry|mad|frustrated|anxious|nervous|stressed|overwhelmed|embarrassed|"
    r"jealous|guilty|numb|weird|off|bothering|friend|friends|class|classmates|"
    r"parents|mom|dad|family|sibling|sister|brother|listen|vent|express|"
    r"communicate|say no|dislike|ignored|excluded|left out|misunderstood|panic|"
    r"awkward|worried|scared|afraid|disappointed|confused inside"
    r")\b",
    re.IGNORECASE,
)

_NON_EMOTIONAL_TOPIC_RE = re.compile(
    r"\b("
    r"python|code|coding|bug|error|traceback|exception|keyerror|typeerror|pytest|"
    r"ruff|uvicorn|fastapi|sqlite|sql|html|css|javascript|three\.?js|blender|"
    r"function|variable|list|tuple|dictionary|loop|api key|server|git|github|"
    r"calculate|math|equation|physics|chemistry|hardware|ram|cpu|disk|"
    r"jump|wave|dance|spin|walk|sit|swim|whiteboard"
    r")\b",
    re.IGNORECASE,
)

_COACHING_ASSISTANT_CUE_RE = re.compile(
    r"\b("
    r"what happened|something someone said|carrying for a while|"
    r"situation|feeling|reason|need|"
    r"how are you feeling|what made you feel|put (?:that|it|your feelings) into words|"
    r"which word fits|tell me what happened|want to share more|"
    r"want to practi[cs]e|try saying|how did that make you feel"
    r")\b",
    re.IGNORECASE,
)

_COACHING_CARRYOVER_INTENTS: set[EmotionalIntent] = {
    "express_feelings",
    "identify_emotion",
    "communicate_to_person",
    "understand_emotion",
    "manage_reaction",
    "understand_situation",
    "practical_advice",
}

_INTENT_PROTOTYPES: dict[EmotionalIntent, tuple[str, ...]] = {
    "express_feelings": (
        "teach me how to express my feelings",
        "i do not know how to talk about what is bothering me",
        "how can i put my feelings and emotions into words",
        "help me share how i feel clearly",
    ),
    "identify_emotion": (
        "i do not know what i am feeling right now",
        "i feel weirdly off today and cannot figure out why",
        "cannot name or explain this weird mixed emotion inside",
        "feel kind of numb and confused about my mood",
    ),
    "communicate_to_person": (
        "how do i tell my friend that what they did hurt me",
        "help me talk to someone who upset or disrespected me",
        "how to say no or set a boundary with my friend or parents",
        "need words to tell my bud i got mad or hurt without fighting",
    ),
    "understand_emotion": (
        "why do i keep feeling jealous embarrassed anxious or disappointed",
        "explain why this emotion happens when things go wrong",
    ),
    "manage_reaction": (
        "how do i calm down and stop losing my temper or panicking",
        "help me control my anger anxiety or frustration before overreacting",
    ),
    "understand_situation": (
        "everyone at school or class acts weird and seems to dislike me",
        "people around me keep ignoring or leaving me out",
        "nobody talks to me and i feel unwanted or misunderstood",
    ),
    "listen_only": (
        "just listen to me right now without trying to fix it",
        "i need to vent without getting solutions or advice",
    ),
    "ai_identity_inquiry": (
        "do you actually have feelings or experience emotions yourself",
        "can an ai really feel sad happy or care emotionally",
    ),
}

_STOP_WORDS = frozenset({
    "a", "an", "and", "are", "be", "can", "do", "for", "how", "i", "in", "is",
    "it", "me", "my", "of", "on", "or", "that", "the", "this", "to", "what",
    "with", "you", "your",
})


def _normalize_casual_text(text: str) -> str:
    """Expand common texting abbreviations so regex & token matchers handle casual inputs."""
    normalized = text.strip()
    for pattern, replacement in _CASUAL_ABBREV_MAP:
        normalized = pattern.sub(replacement, normalized)
    return normalized


def _char_trigrams(text: str) -> set[str]:
    compact = re.sub(r"\s+", " ", text.lower()).strip()
    if len(compact) < 3:
        return {compact} if compact else set()
    return {compact[i : i + 3] for i in range(len(compact) - 2)}


def _content_tokens(text: str) -> set[str]:
    expanded = (
        text.lower()
        .replace("don't", "do not")
        .replace("can't", "cannot")
        .replace("i'm", "i am")
    )
    words = re.findall(r"[a-z']+", expanded)
    return {w for w in words if len(w) > 1 and w not in _STOP_WORDS}


def _semantic_intent_fallback(normalized_text: str) -> EmotionalIntent:
    """Lightweight deterministic prototype matcher when casual phrasing misses regexes."""
    if not _EMOTIONAL_HINT_RE.search(normalized_text):
        return "none"
    if _NON_EMOTIONAL_TOPIC_RE.search(normalized_text):
        # Mixed coding/hardware question that merely mentions a casual word stays non-coaching
        tokens = _content_tokens(normalized_text)
        emo_hits = len(_EMOTIONAL_HINT_RE.findall(normalized_text))
        if emo_hits <= 1 and len(tokens) >= 4:
            return "none"

    query_tokens = _content_tokens(normalized_text)
    query_trigrams = _char_trigrams(normalized_text)
    if not query_tokens or not query_trigrams:
        return "none"

    best_intent: EmotionalIntent = "none"
    best_score = 0.0
    for intent, prototypes in _INTENT_PROTOTYPES.items():
        for proto in prototypes:
            proto_tokens = _content_tokens(proto)
            proto_trigrams = _char_trigrams(proto)
            tok_union = query_tokens | proto_tokens
            tri_union = query_trigrams | proto_trigrams
            tok_sim = len(query_tokens & proto_tokens) / len(tok_union) if tok_union else 0.0
            tri_sim = (
                len(query_trigrams & proto_trigrams) / len(tri_union) if tri_union else 0.0
            )
            score = 0.65 * tok_sim + 0.35 * tri_sim
            if score > best_score:
                best_score = score
                best_intent = intent

    return best_intent if best_score >= 0.24 else "none"

_MOOD_PATTERNS: dict[MoodLabel, tuple[re.Pattern[str], ...]] = {
    "stressed": (
        re.compile(
            r"\b(overwhelmed|stressed|burned out|burnt out|too much|can'?t handle|"
            r"falling behind|giving up|give up|hopeless|feel like a failure|"
            r"nothing works|so behind|anxious|nervous)\b",
            re.IGNORECASE,
        ),
    ),
    "sad": (
        re.compile(
            r"\b(sad|lonely|alone|upset|heartbroken|crying|depressed|empty|"
            r"discouraged|down today|feel awful|miss |hurt me|dislike me|"
            r"left out|ignored|disappointed)\b",
            re.IGNORECASE,
        ),
    ),
    "frustrated": (
        re.compile(
            r"\b(frustrated|annoyed|annoying|angry|mad at|ugh|hate this|"
            r"broken again|stuck forever|sick of|misunderstood)\b",
            re.IGNORECASE,
        ),
    ),
    "confused": (
        re.compile(
            r"\b(confused|lost|makes no sense|don'?t understand|do not understand|"
            r"no clue|clueless|hard to follow)\b",
            re.IGNORECASE,
        ),
    ),
    "excited": (
        re.compile(
            r"\b(it works|finally worked|awesome|amazing|yay|nailed it|"
            r"so excited|stoked|running!!!)\b",
            re.IGNORECASE,
        ),
    ),
}


def detect_safety_risk(text: str) -> list[str]:
    """Return matched safety-risk signal names without relying on an LLM call."""
    hits: list[str] = []
    for label, pattern in _SAFETY_PATTERNS:
        if pattern.search(text):
            hits.append(label)
    return hits


def wants_listening(text: str) -> bool:
    """Detect whether the user explicitly wants listening rather than solutions."""
    return any(pattern.search(text) for pattern in _LISTEN_ONLY_PATTERNS)


def _is_technical_pivot(normalized_text: str) -> bool:
    """Detect when the user clearly switched away from emotional talk to tech/tasks."""
    if _EMOTIONAL_HINT_RE.search(normalized_text):
        return False
    return bool(_NON_EMOTIONAL_TOPIC_RE.search(normalized_text))


def _resolve_coaching_carryover(
    normalized_text: str,
    history: list[ChatMessage] | None,
) -> EmotionalIntent:
    """Keep active multi-turn coaching alive even on longer replies unless user pivots."""
    if not history or _is_technical_pivot(normalized_text):
        return "none"

    recent_window = history[-6:]
    recent_assistant_cue = any(
        _COACHING_ASSISTANT_CUE_RE.search(msg.content)
        for msg in reversed(recent_window)
        if msg.role == "assistant"
    )
    is_short_or_emotional = (
        len(normalized_text.split()) <= 14
        or bool(_EMOTIONAL_HINT_RE.search(normalized_text))
        or recent_assistant_cue
    )
    if not is_short_or_emotional:
        return "none"

    for msg in reversed(recent_window):
        if msg.role != "user":
            continue
        prior_norm = _normalize_casual_text(msg.content)
        if _is_technical_pivot(prior_norm):
            return "none"
        prior_intent = detect_emotional_intent(msg.content)
        if prior_intent in _COACHING_CARRYOVER_INTENTS:
            return prior_intent
    return "none"


def detect_emotional_intent(
    text: str,
    *,
    mood: MoodLabel = "neutral",
    safety_hits: list[str] | None = None,
    listen_requested: bool | None = None,
    semantic_fallback: bool = True,
) -> EmotionalIntent:
    """Identify what the user is actually asking for in an emotional conversation."""
    normalized = _normalize_casual_text(text)
    if safety_hits:
        return "crisis_safety"
    if _AI_FEELINGS_INQUIRY_RE.search(normalized):
        return "ai_identity_inquiry"
    if listen_requested if listen_requested is not None else wants_listening(normalized):
        return "listen_only"
    if _COMMUNICATE_PERSON_RE.search(normalized):
        return "communicate_to_person"
    if _IDENTIFY_EMOTION_RE.search(normalized):
        return "identify_emotion"
    if _EXPRESS_FEELINGS_RE.search(normalized):
        return "express_feelings"
    if _MANAGE_REACTION_RE.search(normalized):
        return "manage_reaction"
    if _UNDERSTAND_EMOTION_RE.search(normalized):
        return "understand_emotion"
    if _UNDERSTAND_SITUATION_RE.search(normalized):
        return "understand_situation"
    if mood in {"sad", "stressed", "frustrated"} and _PRACTICAL_ADVICE_RE.search(normalized):
        return "practical_advice"
    if semantic_fallback:
        return _semantic_intent_fallback(normalized)
    return "none"


def analyze_emotion(
    text: str,
    *,
    history: list[ChatMessage] | None = None,
) -> EmotionalAssessment:
    """Analyze emotional intent and context deterministically with explicit uncertainty."""
    cleaned = text.strip()
    if not cleaned:
        return EmotionalAssessment()

    normalized = _normalize_casual_text(cleaned)
    safety_hits = detect_safety_risk(cleaned) or detect_safety_risk(normalized)
    if safety_hits:
        return EmotionalAssessment(
            mood="distressed",
            intent="crisis_safety",
            confidence=0.9,
            support_mode="safety_escalation",
            wants_listening_over_advice=True,
            safety_escalation=True,
            include_ai_disclaimer=False,
            temporary_state=True,
            signals=safety_hits,
            uncertainty_note="Urgent safety indicators detected; prioritizing human support.",
        )

    matched_moods: list[MoodLabel] = []
    signals: list[str] = []
    for mood, patterns in _MOOD_PATTERNS.items():
        for pattern in patterns:
            match = pattern.search(normalized)
            if match:
                matched_moods.append(mood)
                signals.append(f"{mood}:{match.group(0).lower()}")
                break

    listen_requested = wants_listening(normalized)
    if listen_requested:
        signals.append("explicit_listen_only")

    # Carry over brief emotional context on very short follow-ups
    if not matched_moods and history:
        recent_user = [m.content for m in history[-4:] if m.role == "user"]
        if recent_user and len(cleaned.split()) <= 5:
            last_text = _normalize_casual_text(recent_user[-1])
            for mood, patterns in _MOOD_PATTERNS.items():
                if any(p.search(last_text) for p in patterns):
                    matched_moods.append(mood)
                    signals.append(f"carryover:{mood}")
                    break

    primary_mood: MoodLabel = matched_moods[0] if matched_moods else "neutral"
    regex_intent = detect_emotional_intent(
        normalized,
        mood=primary_mood,
        safety_hits=safety_hits,
        listen_requested=listen_requested,
        semantic_fallback=False,
    )
    intent = regex_intent
    if intent != "none":
        signals.append(f"intent:{intent}")
    else:
        semantic_intent = _semantic_intent_fallback(normalized)
        if semantic_intent != "none":
            intent = semantic_intent
            signals.append(f"semantic_intent:{semantic_intent}")

    # Carry over multi-turn coaching thread (including longer story replies) unless user pivots
    if intent == "none":
        carryover_intent = _resolve_coaching_carryover(normalized, history)
        if carryover_intent != "none":
            intent = carryover_intent
            signals.append(f"carryover_intent:{carryover_intent}")

    support_mode = _select_support_mode(
        primary_mood,
        intent=intent,
        listen_requested=listen_requested,
        text=cleaned,
    )

    if primary_mood == "neutral" and intent == "none" and not listen_requested:
        confidence = 0.35
    elif len(signals) >= 2:
        confidence = 0.8
    else:
        confidence = 0.65

    uncertainty_note = (
        "Emotional reading from text is uncertain; ask gently before assuming."
        if primary_mood != "neutral" or intent != "none" or listen_requested
        else None
    )

    return EmotionalAssessment(
        mood=primary_mood,
        intent=intent,
        confidence=confidence,
        support_mode=support_mode,
        wants_listening_over_advice=listen_requested,
        safety_escalation=False,
        include_ai_disclaimer=(intent == "ai_identity_inquiry"),
        temporary_state=True,
        signals=signals,
        uncertainty_note=uncertainty_note,
    )


def _select_support_mode(
    mood: MoodLabel,
    *,
    intent: EmotionalIntent = "none",
    listen_requested: bool,
    text: str,
) -> SupportMode:
    if listen_requested or intent == "listen_only":
        return "listen_only"
    if intent in {
        "express_feelings",
        "identify_emotion",
        "communicate_to_person",
        "understand_emotion",
        "manage_reaction",
        "understand_situation",
        "practical_advice",
        "ai_identity_inquiry",
    }:
        return "expression_coach"
    if mood == "stressed":
        return "encourage"
    if mood in {"sad", "frustrated"}:
        if re.search(r"\b(giving up|give up|can'?t do|failure|nothing works)\b", text, re.I):
            return "encourage"
        return "reflect_and_cope"
    if mood == "confused":
        return "clarify"
    return "standard"
