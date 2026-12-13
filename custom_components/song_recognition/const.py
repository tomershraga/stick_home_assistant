"""Constants for the Song Recognition (Shazam) integration."""

DOMAIN = "song_recognition"

CONF_LISTEN_SECONDS = "listen_seconds"
CONF_SAVE_CLIP = "save_last_clip"
DEFAULT_LISTEN_SECONDS = 8
MIN_LISTEN_SECONDS = 4
MAX_LISTEN_SECONDS = 15

# Dispatcher signal (STT entity -> sensor) and bus event fired on every attempt.
SIGNAL_RESULT = f"{DOMAIN}_result"
EVENT_RESULT = "song_recognition_result"

# The text the STT engine hands to the conversation agent. The stick parses the
# same format (see esphome/m5stick-s3-voice.yaml, on_stt_end), so keep them in sync.
TEXT_PREFIX = "שיר:"
TEXT_ARTIST_SEP = " | אמן: "
TEXT_NOT_FOUND = "שיר: לא זוהה"
TEXT_ERROR = "שיר: שגיאה בשירות הזיהוי"

LAST_CLIP_FILE = "song_recognition_last.wav"
