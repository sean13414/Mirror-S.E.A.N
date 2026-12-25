"""Voice output preparation, pluggable TTS backends, and dataset helpers."""

from sean_core.voice.dataset import STARTER_VOICE_PROMPTS, init_voice_dataset
from sean_core.voice.speech import (
    SpeechPayload,
    clean_text_for_speech,
    prepare_speech_payload,
    split_into_sentences,
)
from sean_core.voice.tts import (
    PiperTTSProvider,
    RemoteHTTPTTSProvider,
    TTSError,
    TTSProvider,
    create_tts_provider,
    list_available_piper_models,
)

__all__ = [
    "PiperTTSProvider",
    "RemoteHTTPTTSProvider",
    "STARTER_VOICE_PROMPTS",
    "SpeechPayload",
    "TTSError",
    "TTSProvider",
    "clean_text_for_speech",
    "create_tts_provider",
    "init_voice_dataset",
    "list_available_piper_models",
    "prepare_speech_payload",
    "split_into_sentences",
]
