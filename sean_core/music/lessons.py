"""Progressive Guitar & Piano curriculum definitions for Music Helper."""

from typing import Any, Literal

from pydantic import BaseModel, Field

InstrumentKind = Literal["guitar", "piano"]
SkillLevel = Literal["beginner", "intermediate", "advanced"]


class MusicLessonSpec(BaseModel):
    """Structured definition for one progressive Guitar or Piano lesson."""

    id: str
    instrument: InstrumentKind
    level: SkillLevel
    order: int
    title: str
    summary: str
    focus_points: list[str] = Field(default_factory=list)
    target_notes: list[str] = Field(default_factory=list)
    expected_chord: str | None = None
    diagram_config: dict[str, Any] = Field(default_factory=dict)
    intro_prompt: str
    demonstration_steps: list[str] = Field(default_factory=list)
    practice_instruction: str


INSTRUMENT_OVERVIEW: dict[InstrumentKind, dict[str, Any]] = {
    "guitar": {
        "id": "guitar",
        "name": "Guitar",
        "tagline": "Acoustic & electric fretboard, chords, strumming, and timing.",
        "capabilities": [
            "Acoustic/electric guitar learning",
            "Chords and scales",
            "Strumming and picking",
            "Finger positioning",
            "Rhythm and timing",
        ],
    },
    "piano": {
        "id": "piano",
        "name": "Piano",
        "tagline": "Keyboard layout, notes, chords, inversions, and hand coordination.",
        "capabilities": [
            "Keyboard identification",
            "Notes and scales",
            "Chords",
            "Finger positioning",
            "Rhythm and melodies",
        ],
    },
}


_LESSONS: tuple[MusicLessonSpec, ...] = (
    # ---------------- GUITAR: BEGINNER ----------------
    MusicLessonSpec(
        id="guitar-beg-anatomy",
        instrument="guitar",
        level="beginner",
        order=1,
        title="Guitar Anatomy & Holding Posture",
        summary="Learn the body, neck, frets, sound hole/pickups, and relaxed posture.",
        focus_points=[
            "Headstock, tuning pegs, nut, fretboard, and body",
            "Relaxed fretting-hand wrist without grabbing tightly",
            "Balanced resting posture before touching chords",
        ],
        target_notes=["E2", "A2", "D3", "G3", "B3", "E4"],
        diagram_config={"type": "guitar_open_strings", "highlight_strings": [6, 5, 4, 3, 2, 1]},
        intro_prompt=(
            "Let's get comfortable holding the guitar and knowing what every main part does."
        ),
        demonstration_steps=[
            "Spot the tuning pegs on the headstock, the metal fret wires along the neck, "
            "and the picking zone over the body.",
            "Rest your thumb gently behind the neck around fret 2 so your fingertips can arch.",
        ],
        practice_instruction="Pluck any two open strings gently and check your posture.",
    ),
    MusicLessonSpec(
        id="guitar-beg-strings-tuning",
        instrument="guitar",
        level="beginner",
        order=2,
        title="String Names & Standard Tuning (E-A-D-G-B-E)",
        summary="Identify all 6 strings thick-to-thin and check standard tuning pitches.",
        focus_points=[
            "6th (thickest) to 1st (thinnest): E A D G B E",
            "Hear low E2 vs high E4 cleanly",
            "Check string pitch one string at a time",
        ],
        target_notes=["E2", "A2", "D3", "G3", "B3", "E4"],
        diagram_config={"type": "guitar_open_strings", "labels": ["E", "A", "D", "G", "B", "e"]},
        intro_prompt=(
            "Before playing songs, let's lock in the 6 string names: E-A-D-G-B-e."
        ),
        demonstration_steps=[
            "Listen from lowest (6th E) up to highest (1st e).",
            "Pluck one string cleanly and let it ring before moving on.",
        ],
        practice_instruction="Pluck the 6th string (low E), then 5th (A), then 1st (high e).",
    ),
    MusicLessonSpec(
        id="guitar-beg-finger-placement",
        instrument="guitar",
        level="beginner",
        order=3,
        title="Clean Finger Placement & Fret Buzz Check",
        summary="Press just behind the fret wire with curved fingertips for crisp notes.",
        focus_points=[
            "Finger numbers 1 (index) through 4 (pinky)",
            "Place fingertips right behind the metal fret, not on top",
            "Avoid muting neighbouring open strings",
        ],
        target_notes=["F2", "F#2", "G2"],
        diagram_config={
            "type": "guitar_chord",
            "frets": [1, -1, -1, -1, -1, -1],
            "fingers": [1, 0, 0, 0, 0, 0],
        },
        intro_prompt=(
            "Most beginner fret buzz happens because fingers land too far back from the fret wire."
        ),
        demonstration_steps=[
            "Press string 6 fret 1 right behind the first metal wire using finger 1's tip.",
            "Walk fret 1 -> fret 2 -> fret 3 cleanly with fingers 1, 2, 3.",
        ],
        practice_instruction="Play fret 1, then fret 3 on the 6th string cleanly without buzz.",
    ),
    MusicLessonSpec(
        id="guitar-beg-open-chords",
        instrument="guitar",
        level="beginner",
        order=4,
        title="Open Chords: Em, C & G Major",
        summary="Build your first full open chords without muted strings.",
        focus_points=[
            "G major shape across strings 6, 5, and 1",
            "Em two-finger shape for fast confidence",
            "Pluck string-by-string first to catch any dead/muted string",
        ],
        target_notes=["G", "B", "D"],
        expected_chord="G major",
        diagram_config={
            "type": "guitar_chord",
            "chord_name": "G Major",
            "frets": [3, 2, 0, 0, 0, 3],
            "fingers": [2, 1, 0, 0, 0, 3],
        },
        intro_prompt="Let's tackle the G major open chord and get every string ringing clearly.",
        demonstration_steps=[
            "Put finger 2 on string 6 fret 3, finger 1 on string 5 fret 2, and finger 3 on "
            "string 1 fret 3.",
            "Keep strings 4, 3, and 2 completely open and unmuted.",
        ],
        practice_instruction=(
            "Hold the G major shape and strum down once slowly across all 6 strings."
        ),
    ),
    MusicLessonSpec(
        id="guitar-beg-strumming",
        instrument="guitar",
        level="beginner",
        order=5,
        title="Basic Down-Up Strumming & Steady Beat",
        summary="Keep your strumming wrist loose in a steady 4-beat groove.",
        focus_points=[
            "Steady 1 - 2 - 3 - 4 downstrums first",
            "Down-Down-Up-Up-Down-Up wrist motion",
            "Keep the right hand moving even on missed air-strokes",
        ],
        target_notes=["E", "G", "B"],
        expected_chord="Em",
        diagram_config={
            "type": "guitar_chord",
            "chord_name": "E Minor",
            "frets": [0, 2, 2, 0, 0, 0],
            "fingers": [0, 2, 3, 0, 0, 0],
        },
        intro_prompt="Rhythm comes from your strumming wrist staying relaxed like a pendulum.",
        demonstration_steps=[
            "Hold an easy E minor chord.",
            "Count steady 1 - 2 - 3 - 4 and brush all 6 strings evenly.",
        ],
        practice_instruction="Strum Em four even beats in a row with consistent volume.",
    ),
    # ---------------- GUITAR: INTERMEDIATE ----------------
    MusicLessonSpec(
        id="guitar-int-barre",
        instrument="guitar",
        level="intermediate",
        order=1,
        title="First Barre Chord (F Major / Rolling Index)",
        summary="Use the bony side of finger 1 and thumb counterweight for clean barres.",
        focus_points=[
            "Roll index finger slightly toward its thumb-side edge",
            "Pull gently from the shoulder rather than squeezing only the thumb",
            "Test strings 6, 2, and 1 under the barre",
        ],
        target_notes=["F", "A", "C"],
        expected_chord="F major",
        diagram_config={
            "type": "guitar_chord",
            "chord_name": "F Major (Barre 1)",
            "frets": [1, 3, 3, 2, 1, 1],
            "fingers": [1, 3, 4, 2, 1, 1],
        },
        intro_prompt="Barre chords feel tough at first because people squeeze instead of rolling.",
        demonstration_steps=[
            "Lay finger 1 slightly on its outer edge across fret 1.",
            "Add fingers 3, 4, and 2 in the E-shape below it.",
        ],
        practice_instruction="Press the F barre chord once and check whether strings 1 and 2 ring.",
    ),
    MusicLessonSpec(
        id="guitar-int-transitions",
        instrument="guitar",
        level="intermediate",
        order=2,
        title="Smooth Chord Transitions (G -> C -> D)",
        summary="Pivot fingers and land bass notes first so transitions stay in time.",
        focus_points=[
            "Look ahead during beat 4 before switching",
            "Land root/bass finger a split second early",
            "Keep rhythm hand moving smoothly",
        ],
        target_notes=["G", "C", "D"],
        expected_chord="G -> C -> D",
        diagram_config={
            "type": "guitar_chord",
            "chord_name": "C Major",
            "frets": [-1, 3, 2, 0, 1, 0],
            "fingers": [0, 3, 2, 0, 1, 0],
        },
        intro_prompt=(
            "Fast chord changes aren't about frantic fingers — they're about moving together."
        ),
        demonstration_steps=[
            "Play 2 beats on G, switch calmly to C for 2 beats, then D.",
        ],
        practice_instruction="Play G for 2 beats then switch into C on beat 3.",
    ),
    MusicLessonSpec(
        id="guitar-int-scales-picking",
        instrument="guitar",
        level="intermediate",
        order=3,
        title="A Minor Pentatonic Scale & Alternate Picking",
        summary="Play clean two-notes-per-string patterns with down-up picking.",
        focus_points=[
            "Frets 5-8 on string 6, 5-7 on strings 5-3",
            "Strict Down-Up-Down-Up pick motion",
            "Cut unwanted open-string hum with palm rest",
        ],
        target_notes=["A3", "C4", "D4", "E4", "G4"],
        diagram_config={
            "type": "guitar_scale",
            "chord_name": "Am Pentatonic (Pos 1)",
            "frets": [5, 5, 5, 5, 5, 5],
            "fingers": [1, 1, 1, 1, 1, 1],
        },
        intro_prompt="This five-note box unlocks most rock, blues, and pop guitar solos.",
        demonstration_steps=[
            "Start string 6 fret 5 -> fret 8 using fingers 1 and 4 with Down then Up picking.",
        ],
        practice_instruction="Walk the first 5 notes of the Am pentatonic cleanly using Down-Up.",
    ),
    MusicLessonSpec(
        id="guitar-int-rhythm-patterns",
        instrument="guitar",
        level="intermediate",
        order=4,
        title="Syncopated Rhythm & Palm Muting",
        summary="Add percussive mute hits and off-beat upstrokes to bring chords alive.",
        focus_points=[
            "Light edge-of-palm rest near the bridge",
            "Accent beats 2 and 4",
            "Keep subdivision timing steady",
        ],
        target_notes=["D", "F#", "A"],
        expected_chord="D major",
        diagram_config={
            "type": "guitar_chord",
            "chord_name": "D Major",
            "frets": [-1, -1, 0, 2, 3, 2],
            "fingers": [0, 0, 0, 1, 3, 2],
        },
        intro_prompt="Dynamics and light palm mutes separate flat strumming from a real groove.",
        demonstration_steps=[
            "Mute lightly on beat 1 and let D major ring open on beat 2.",
        ],
        practice_instruction="Play a palm-muted pulse followed by an open D major accent.",
    ),
    # ---------------- GUITAR: ADVANCED ----------------
    MusicLessonSpec(
        id="guitar-adv-complex-chords",
        instrument="guitar",
        level="advanced",
        order=1,
        title="Extended Voicings (Maj7, Add9 & Sus4)",
        summary="Swap standard triads for rich open and movable 7th/9th chord voicings.",
        focus_points=[
            "Cmaj7 vs Cadd9 colour tones",
            "Balance treble ring against clean bass notes",
            "Avoid flattening adjacent high strings",
        ],
        target_notes=["C", "E", "G", "B"],
        expected_chord="Cmaj7",
        diagram_config={
            "type": "guitar_chord",
            "chord_name": "Cmaj7",
            "frets": [-1, 3, 2, 0, 0, 0],
            "fingers": [0, 3, 2, 0, 0, 0],
        },
        intro_prompt="Just lifting one finger on C major turns it into a dreamy Cmaj7 voicing.",
        demonstration_steps=[
            "Form C major, then lift finger 1 off string 2 so B rings open.",
        ],
        practice_instruction="Play C major then lift finger 1 to let Cmaj7 ring clearly.",
    ),
    MusicLessonSpec(
        id="guitar-adv-fingerstyle",
        instrument="guitar",
        level="advanced",
        order=2,
        title="Travis Fingerstyle & Alternating Thumb",
        summary="Split thumb bass notes from independent index/middle melody plucks.",
        focus_points=[
            "Thumb (p) alternates bass strings on beats 1-2-3-4",
            "Index (i) & Middle (m) pluck treble strings cleanly",
            "Keep plucking hand floating stably without anchoring hard",
        ],
        target_notes=["C3", "E3", "G3", "B3"],
        expected_chord="C major",
        diagram_config={
            "type": "guitar_chord",
            "chord_name": "Fingerstyle C",
            "frets": [-1, 3, 2, 0, 1, 0],
            "fingers": [0, 3, 2, 0, 1, 0],
        },
        intro_prompt="Your thumb acts like the bass player while your fingers play the melody.",
        demonstration_steps=[
            "Thumb alternates string 5 and string 4 steady; middle/index answer between.",
        ],
        practice_instruction="Play one slow 4-beat fingerstyle pattern over C major.",
    ),
    MusicLessonSpec(
        id="guitar-adv-improv",
        instrument="guitar",
        level="advanced",
        order=3,
        title="Melodic Phrasing & Improvisation",
        summary="Build call-and-response phrases with slides, bends, and space.",
        focus_points=[
            "Leave rhythmic breathing room between phrases",
            "Resolve phrases cleanly onto chord tones (root/3rd/5th)",
            "Intentional vibrato or subtle half-step slide",
        ],
        target_notes=["A3", "C4", "D4", "E4", "G4"],
        diagram_config={
            "type": "guitar_scale",
            "chord_name": "Am Phrasing Targets",
            "frets": [5, 5, 5, 5, 5, 5],
            "fingers": [1, 1, 1, 1, 1, 1],
        },
        intro_prompt="Great solos sound like singing — leave space and aim for chord tones.",
        demonstration_steps=[
            "Play a 3-note phrase landing firmly on A, pause one beat, then answer it.",
        ],
        practice_instruction="Improvise a short 4-note phrase and end cleanly on a target note.",
    ),
    # ---------------- PIANO: BEGINNER ----------------
    MusicLessonSpec(
        id="piano-beg-layout-middle-c",
        instrument="piano",
        level="beginner",
        order=1,
        title="Keyboard Layout, Black Key Groups & Middle C",
        summary="Spot 2-black and 3-black key groups to locate Middle C effortlessly.",
        focus_points=[
            "White keys sit around repeating groups of 2 and 3 black keys",
            "C is always immediately to the left of the 2-black-key group",
            "Middle C sits near the center of the keyboard",
        ],
        target_notes=["C4"],
        diagram_config={
            "type": "piano_keys",
            "start_midi": 60,
            "active_notes": ["C4"],
            "fingers": {"C4": 1},
        },
        intro_prompt="Once you see the 2-and-3 black key pattern, you'll never get lost on piano.",
        demonstration_steps=[
            "Find a group of two black keys near the middle.",
            "Slide onto the white key right to the left of the first black key: that's Middle C!",
        ],
        practice_instruction="Find and press Middle C (C4) cleanly and let it ring.",
    ),
    MusicLessonSpec(
        id="piano-beg-notes-fingers",
        instrument="piano",
        level="beginner",
        order=2,
        title="Musical Notes (C-D-E-F-G) & Finger Numbering 1–5",
        summary="Map thumb (1) through pinky (5) across the 5-finger C position.",
        focus_points=[
            "Thumb = 1, Index = 2, Middle = 3, Ring = 4, Pinky = 5",
            "Curve fingers softly like holding a small bubble",
            "Place 1-2-3-4-5 on C4-D4-E4-F4-G4",
        ],
        target_notes=["C4", "D4", "E4", "F4", "G4"],
        diagram_config={
            "type": "piano_keys",
            "start_midi": 60,
            "active_notes": ["C4", "D4", "E4", "F4", "G4"],
            "fingers": {"C4": 1, "D4": 2, "E4": 3, "F4": 4, "G4": 5},
        },
        intro_prompt="Good finger numbering stops awkward hand twists before they start.",
        demonstration_steps=[
            "Place your right hand gently with thumb (1) on C4 and pinky (5) on G4.",
            "Play C-D-E-F-G evenly without dropping your wrist.",
        ],
        practice_instruction="Play C4 -> D4 -> E4 -> F4 -> G4 slowly with fingers 1 to 5.",
    ),
    MusicLessonSpec(
        id="piano-beg-simple-melody",
        instrument="piano",
        level="beginner",
        order=3,
        title="First Simple Melody & Timing Control",
        summary="Play a clean 5-note melody keeping note length and timing even.",
        focus_points=[
            "Smooth legato connection from one key to the next",
            "Count steady 4-beat bar lines",
            "Hold the final note cleanly for two beats",
        ],
        target_notes=["E4", "D4", "C4", "D4", "E4"],
        diagram_config={
            "type": "piano_keys",
            "start_midi": 60,
            "active_notes": ["C4", "D4", "E4"],
            "fingers": {"C4": 1, "D4": 2, "E4": 3},
        },
        intro_prompt=(
            "Let's turn those first notes into an actual smooth melody with steady timing."
        ),
        demonstration_steps=[
            "Listen to E - D - C - D - E played evenly.",
        ],
        practice_instruction="Play E4 - D4 - C4 - D4 - E4 steadily with even spacing.",
    ),
    MusicLessonSpec(
        id="piano-beg-basic-chords",
        instrument="piano",
        level="beginner",
        order=4,
        title="Basic Triads: C Major, G Major & A Minor",
        summary="Press three simultaneous keys together with fingers 1-3-5.",
        focus_points=[
            "C major triad = C4 + E4 + G4 (skip one white key between each)",
            "Land all three fingers simultaneously cleanly",
            "Keep unused fingers (2 and 4) relaxed",
        ],
        target_notes=["C4", "E4", "G4"],
        expected_chord="C major",
        diagram_config={
            "type": "piano_keys",
            "start_midi": 60,
            "active_notes": ["C4", "E4", "G4"],
            "fingers": {"C4": 1, "E4": 3, "G4": 5},
        },
        intro_prompt="Piano chords are super visual: skip a white key between fingers 1, 3, and 5.",
        demonstration_steps=[
            "Place 1 on C4, 3 on E4, 5 on G4 and press all three together cleanly.",
        ],
        practice_instruction="Play C4 + E4 + G4 simultaneously once and hold it for two beats.",
    ),
    # ---------------- PIANO: INTERMEDIATE ----------------
    MusicLessonSpec(
        id="piano-int-scales",
        instrument="piano",
        level="intermediate",
        order=1,
        title="C Major & A Minor Scales (Thumb Tuck)",
        summary="Use the 1-2-3 thumb-under-4 shift for smooth full-octave scales.",
        focus_points=[
            "Right hand ascending: 1-2-3, tuck thumb (1) smoothly under onto F, 2-3-4-5",
            "Keep forearm level — avoid twisting the elbow outward",
            "Even volume across the thumb tuck",
        ],
        target_notes=["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5"],
        diagram_config={
            "type": "piano_keys",
            "start_midi": 60,
            "active_notes": ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5"],
            "fingers": {"C4": 1, "D4": 2, "E4": 3, "F4": 1, "G4": 2},
        },
        intro_prompt="The thumb tuck lets 5 fingers glide across an entire 8-note octave smoothly.",
        demonstration_steps=[
            "Play C-D-E with 1-2-3, sneak thumb quietly under finger 3 onto F, finish G-A-B-C.",
        ],
        practice_instruction="Play C4 up to G4 or the full C major octave smoothly.",
    ),
    MusicLessonSpec(
        id="piano-int-inversions",
        instrument="piano",
        level="intermediate",
        order=2,
        title="Chord Inversions (Root, 1st & 2nd)",
        summary="Rearrange C-E-G notes to connect chord progressions smoothly.",
        focus_points=[
            "Root: C-E-G | 1st Inversion: E-G-C | 2nd Inversion: G-C-E",
            "Minimize large hand jumps across the keyboard",
            "Finger 1-2-5 on 1st inversion, 1-3-5 on 2nd inversion",
        ],
        target_notes=["E4", "G4", "C5"],
        expected_chord="C major (1st inversion)",
        diagram_config={
            "type": "piano_keys",
            "start_midi": 60,
            "active_notes": ["E4", "G4", "C5"],
            "fingers": {"E4": 1, "G4": 2, "C5": 5},
        },
        intro_prompt="Same 3 notes, new order — inversions let your hand stay near one spot.",
        demonstration_steps=[
            "Play E4 + G4 + C5 together cleanly using fingers 1, 2, 5.",
        ],
        practice_instruction="Play C major in 1st inversion (E4 + G4 + C5) simultaneously.",
    ),
    MusicLessonSpec(
        id="piano-int-coordination",
        instrument="piano",
        level="intermediate",
        order=3,
        title="Two-Hand Coordination & Beginner Staff Rhythm",
        summary="Combine left-hand bass roots with right-hand melody or triads.",
        focus_points=[
            "Left hand holds steady bass root (C3) on beat 1",
            "Right hand answers with steady chord pulses or melody",
            "Read treble beats alongside bass pulse",
        ],
        target_notes=["C3", "C4", "E4", "G4"],
        expected_chord="C major (two hands)",
        diagram_config={
            "type": "piano_keys",
            "start_midi": 48,
            "active_notes": ["C3", "C4", "E4", "G4"],
            "fingers": {"C3": 5, "C4": 1, "E4": 3, "G4": 5},
        },
        intro_prompt="Splitting left bass and right harmony slowly builds hand independence.",
        demonstration_steps=[
            "Strike low C root with left hand on beat 1 while right hand plays C-E-G.",
        ],
        practice_instruction="Play a steady bass note followed by a clean C major triad.",
    ),
    # ---------------- PIANO: ADVANCED ----------------
    MusicLessonSpec(
        id="piano-adv-complex-arpeggios",
        instrument="piano",
        level="advanced",
        order=1,
        title="7th Chords & Flowing Broken Arpeggios",
        summary="Roll Maj7 and Min7 arpeggios cleanly using wrist rotation.",
        focus_points=[
            "Cmaj7 = C4 - E4 - G4 - B4 with subtle horizontal wrist carry",
            "Control sustain clarity without blurring harmonies",
            "Consistent tone across weak fingers 4 and 5",
        ],
        target_notes=["C4", "E4", "G4", "B4"],
        expected_chord="Cmaj7",
        diagram_config={
            "type": "piano_keys",
            "start_midi": 60,
            "active_notes": ["C4", "E4", "G4", "B4"],
            "fingers": {"C4": 1, "E4": 2, "G4": 3, "B4": 5},
        },
        intro_prompt="7th arpeggios give ballads and film music that wide, cinematic shimmer.",
        demonstration_steps=[
            "Roll smoothly up C4 -> E4 -> G4 -> B4 and let the chord bloom.",
        ],
        practice_instruction="Arpeggiate C4 - E4 - G4 - B4 smoothly in one flowing wrist gesture.",
    ),
    MusicLessonSpec(
        id="piano-adv-interpretation-improv",
        instrument="piano",
        level="advanced",
        order=2,
        title="Dynamic Interpretation & Two-Hand Improvisation",
        summary="Shape soft-to-loud expression and improvise freely over A minor.",
        focus_points=[
            "Left-hand open fifths/root pulse while right hand improvises on white keys",
            "Expressive crescendo and gentle resolution",
            "Balanced listening between accompaniment and melody",
        ],
        target_notes=["A3", "E4", "A4", "C5", "E5"],
        expected_chord="Am",
        diagram_config={
            "type": "piano_keys",
            "start_midi": 57,
            "active_notes": ["A3", "E4", "A4", "C5"],
            "fingers": {"A3": 5, "E4": 2, "A4": 1, "C5": 3},
        },
        intro_prompt=(
            "Real musicianship lives in dynamics — soft phrasing makes accents hit harder."
        ),
        demonstration_steps=[
            "Pulse A minor softly in the bass while crafting a simple 4-note melody on top.",
        ],
        practice_instruction="Play a soft-to-strong 4-note melodic phrase over A minor.",
    ),
)

_LESSON_INDEX: dict[str, MusicLessonSpec] = {lesson.id: lesson for lesson in _LESSONS}


def list_lessons(
    *,
    instrument: InstrumentKind | None = None,
    level: SkillLevel | None = None,
) -> list[MusicLessonSpec]:
    """Return ordered Music Helper lessons, optionally filtered by instrument and skill level."""
    return [
        lesson
        for lesson in _LESSONS
        if (instrument is None or lesson.instrument == instrument)
        and (level is None or lesson.level == level)
    ]


def get_lesson(lesson_id: str) -> MusicLessonSpec | None:
    """Look up a single Music Helper lesson by unique ID."""
    return _LESSON_INDEX.get(lesson_id.strip())
