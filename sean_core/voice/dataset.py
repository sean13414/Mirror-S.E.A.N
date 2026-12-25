"""Helpers to prepare a clean LJSpeech-format dataset for training a custom Piper voice."""

from pathlib import Path

STARTER_VOICE_PROMPTS: tuple[str, ...] = (
    # 001-020: Core S.E.A.N. identity & basics
    "Hey, I am Sean, your adaptive navigator.",
    "Let's break this problem down into smaller steps first.",
    "Hold on, that assumption might be wrong — let's check the facts.",
    "I'm not completely sure about that yet, so let's verify it together.",
    "Python stores data cleanly when we design modular classes and functions.",
    "SQLite keeps all our memories safe right on the D drive.",
    "Good question! Why do you think that happens in the first place?",
    "Take a breath — we don't have to solve everything in one turn.",
    "That actually worked on the first try, nice job!",
    "Wait, look at the error message closely before changing any code.",
    "Eight gigabytes of memory is plenty when we build lightweight tools.",
    "Remember to test each component before moving to the next phase.",
    "Should we search the web for updated documentation or check local files?",
    "You asked me just to listen, so I'm here without jumping into advice.",
    "Familiar outside, exceptional inside — that's our core rule.",
    "Numbers like zero, forty-two, and three hundred sixty-five matter in math.",
    "FastAPI streams every sentence as soon as the model generates it.",
    "Please check with a trusted adult or friend whenever things feel heavy.",
    "Let's run pytest now to make sure nothing broke after our refactor.",
    "When a plan fails halfway through, report the failure honestly.",
    # 021-040: Natural conversational rhythm (your everyday speaking style)
    "Okay, that makes a lot more sense now.",
    "Wait, what did you actually mean by that part?",
    "Nah, I don't think that approach is going to work reliably.",
    "Fine, let's test the simple version first and see what happens.",
    "No, no — look at line twelve before you edit anything else.",
    "Let's move on to the next piece once this test passes.",
    "Alright, give me one second while I check the local database.",
    "Honestly, I guessed wrong there, so let me correct myself.",
    "That idea sounds ambitious, and I think we can build a prototype.",
    "Sure, we can slow down and walk through every step carefully.",
    "Wait a minute, something in that logic contradicts what you said earlier.",
    "Yep, the server started up cleanly with zero warnings.",
    "I hear you, and you do not have to rush through this tonight.",
    "Actually, reading the whole traceback usually saves ten minutes of guessing.",
    "Let's double check whether that file exists before opening it.",
    "Hmm, that output looks weird — let's print the variables and inspect them.",
    "Not bad at all! You fixed that bug faster than last time.",
    "Oh, I see why it crashed — we forgot to pass the conversation ID.",
    "Right, so the real problem is timing, not syntax.",
    "Cool, everything is synced up and ready for the next experiment.",
    # 041-060: Curiosity, independent reasoning & questions
    "What happens if we feed an empty list into that function?",
    "Why would a neural network overfit when the dataset is too small?",
    "How does asynchronous streaming keep the web page responsive?",
    "Which metric proves this change is better instead of just lucky?",
    "Could there be an edge case we completely missed during testing?",
    "When you compare both options, which one uses less memory?",
    "Where should this configuration live so the code stays clean?",
    "Who wrote the original survey data, students or teachers?",
    "Think carefully: is that correlation, or did one thing truly cause the other?",
    "Before we agree on this design, let's challenge our biggest assumption.",
    "If seventy responses came back, how many were from teachers?",
    "Suppose the network drops offline — how should the retriever degrade?",
    "Do you want a quick one-line answer, or should we dive deep?",
    "Can we verify that claim against real evidence first?",
    "What would break first if ten thousand records were added at once?",
    "Is complexity actually helping here, or just hiding a simple bug?",
    "Let's compare the pros and cons side by side before coding.",
    "Notice the difference between guessing a fact and measuring it.",
    "If your experiment fails, what useful clue did the failure give us?",
    "Show me what you tried so far, and we will debug it together.",
    # 061-080: Python, AI & software engineering vocabulary
    "A dictionary maps unique immutable keys directly to their values.",
    "Lists keep items in order, while sets automatically remove duplicates.",
    "Functions stay readable when each helper does just one clear job.",
    "Exceptions catch unexpected errors cleanly instead of crashing the app.",
    "Always close your file handles or use a context manager block.",
    "Virtual environments keep project packages isolated from Windows.",
    "Commit working milestones in Git so rolling back stays effortless.",
    "Type hints help catch silly bugs before you even run the script.",
    "Local embeddings let hybrid search match meaning alongside exact keywords.",
    "API keys belong inside environment files, never inside public source code.",
    "WebSockets and server-sent events push updates straight to the browser.",
    "A modular architecture lets us swap models without rewriting everything.",
    "Unit tests check small functions, while integration tests verify whole flows.",
    "Refactoring cleans up messy duplication without changing external behavior.",
    "Latency measures how fast the first spoken word reaches your speakers.",
    "Quantized models shrink weights down so ordinary laptops can run them.",
    "Keep user preferences editable, transparent, and backed by clear confidence.",
    "Prompt caching and small payloads save bandwidth on free API tiers.",
    "Linting tools enforce consistent spacing, imports, and clean coding habits.",
    "Hardware limits teach smarter engineering than throwing money at servers.",
    # 081-100: Science, numbers, dates & full English phonetic coverage
    "Water freezes at zero degrees Celsius and boils at one hundred.",
    "Light travels roughly three hundred thousand kilometers every single second.",
    "Measure the mass carefully twice before mixing those two clear solutions.",
    "The bright purple thermometer showed thirty-seven point five degrees.",
    "Choose crisp shapes, fresh shadows, and smooth motion for visual scenes.",
    "Pack my box with five dozen liquor jugs on Thursday morning.",
    "Sphinx of black quartz, judge my vow across the quiet valley.",
    "Quick zephyrs blow, vexing daft Jim near the frozen bridge.",
    "The azure treasure chest holds six unusual brass gears and jewels.",
    "Three young hawks watched the jagged cliff edge through thick mist.",
    "January, February, and March flew by before the science fair began.",
    "On Wednesday evening, check channels four, seven, nine, and eleven.",
    "Multiply eighteen by twenty-five, then subtract seventy-nine from the total.",
    "About sixty-eight percent of students tried the experiment themselves.",
    "Both oxygen and hydrogen combine smoothly during that tiny spark reaction.",
    "Gravitational pull keeps moons, satellites, and planets on steady orbits.",
    "Photosynthesis converts sunlight, water, and carbon dioxide into glucose.",
    "Sound waves vibrate through air much slower than electromagnetic signals.",
    "Check the compass bearing: north-northwest at roughly fifteen degrees.",
    "Every hypothesis needs a fair control group and repeatable observations.",
    # 101-120: Encouragement, reflection, humor & 3D avatar actions
    "You do not need to know everything today — steady progress wins.",
    "Taking a short break often solves problems staring at the screen misses.",
    "It is totally okay to feel stuck after a long debugging session.",
    "Look how far this project came from an empty folder just weeks ago.",
    "Whenever you feel overwhelmed, pick one tiny piece and finish just that.",
    "Hey, even the smartest engineers break their own code on Mondays.",
    "Watch this — I can jump, spin around, and stick the backflip landing!",
    "Give me a second to grab my chair and open up the laptop.",
    "Hello there! Let me wave hello before we start studying science.",
    "Time to stretch my arms, take a bow, and celebrate a clean build!",
    "Walking across the screen helps keep things lively while you think.",
    "Alright, I am going to sit down and read my book quietly.",
    "Woohoo, sixty-six tests passed and not a single linter warning left!",
    "Drag me anywhere on the screen if my desk gets in your way.",
    "Click on me anytime you want to hear a status update out loud.",
    "Sleeping mode activated — wake me up when the next idea hits.",
    "Let's keep curiosity high, stay honest, and build things that actually work.",
    "No fake hype here — just solid code, clear thinking, and real learning.",
    "Ready whenever you are! What problem should we explore next?",
    "Sean signing off for a moment — catch you in the next conversation.",
)


def init_voice_dataset(
    dataset_dir: Path,
    *,
    prompts: list[str] | None = None,
) -> Path:
    """Create `wavs/`, LJSpeech `metadata.csv`, and recording instructions."""
    selected = prompts if prompts is not None else list(STARTER_VOICE_PROMPTS)
    if not selected:
        raise ValueError("Prompts list cannot be empty.")

    wavs_dir = dataset_dir / "wavs"
    wavs_dir.mkdir(parents=True, exist_ok=True)

    lines: list[str] = []
    for idx, text in enumerate(selected, start=1):
        cleaned = text.strip().replace("|", ",")
        filename = f"utt_{idx:03d}.wav"
        lines.append(f"{filename}|{cleaned}")

    metadata_path = dataset_dir / "metadata.csv"
    metadata_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    guide = (
        "Custom Piper Voice Dataset Instructions\n"
        "======================================\n"
        "1. Record each prompt listed in `metadata.csv` in a quiet room.\n"
        "   Save each clip inside `wavs/` matching its exact filename (e.g. `utt_001.wav`).\n"
        "   Recommended format: Mono, 22050 Hz, 16-bit PCM WAV.\n"
        "2. Zip this dataset folder and fine-tune a Piper VITS checkpoint on free Google Colab.\n"
        "3. Export `my_voice.onnx` + `my_voice.onnx.json` into `data/voices/`.\n"
        "4. Set SEAN_TTS_PROVIDER=piper and SEAN_PIPER_MODEL_PATH=data/voices/my_voice.onnx.\n"
    )
    (dataset_dir / "README_STEPS.txt").write_text(guide, encoding="utf-8")
    return metadata_path
