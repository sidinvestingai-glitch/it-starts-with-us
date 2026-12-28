"""It Starts With Us — a live question game for long-distance couples.

Run: python app.py  (default: http://127.0.0.1:5080)
Set PORT and HOST to change the address. Data is stored in ./data.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import math
import mimetypes
import os
import random
import re
import secrets
import sqlite3
from contextlib import closing
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from flask import Flask, abort, jsonify, render_template, request, send_from_directory

from games import (
    DARES, DRAW_WORDS, FINISH_LINES, KNOW_ME, PUZZLES, THIS_OR_THAT, TRUTHS, TWENTY_WORDS,
    answers_match, check_puzzle,
)
from questions import BUILTIN, BUILTIN_COUNTS, CATEGORY_META, PACK_KEYS

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get("BETWEEN_US_DATA_DIR") or os.path.join(BASE_DIR, "data")
DB_PATH = os.environ.get("BETWEEN_US_DB") or os.path.join(DATA_DIR, "between_us.sqlite3")

MAX_PLAYERS = 2
MAX_CUSTOM_QUESTIONS = 30
MAX_NAME_LEN = 24
MAX_QUESTION_LEN = 180
MAX_ANSWER_LEN = 300
MAX_LABEL_LEN = 48
ROUND_CHOICES = (5, 8, 10)
ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
ROOM_CODE_LEN = 6
ONLINE_WINDOW_SECONDS = 20
ROOM_TTL_DAYS = 30
GAME_KINDS = ("questions", "puzzles", "thisorthat", "knowme", "finish")
TTT_LINES = ((0, 1, 2), (3, 4, 5), (6, 7, 8), (0, 3, 6), (1, 4, 7), (2, 5, 8), (0, 4, 8), (2, 4, 6))
MAX_DATE_IDEA_LEN = 90
MAX_DATE_IDEAS = 60
MAX_TWENTY_QUESTIONS = 20
MAX_TWENTY_QUESTION_LEN = 160
MAX_TWENTY_GUESS_LEN = 80
MAX_TWENTY_LOG = 60
TWENTY_ANSWERS = ("Yes", "No", "Kind of")
MAX_DRAW_STROKES = 250
MAX_DRAW_STROKE_POINTS = 120
MAX_DRAW_POINTS = 2500
MAX_DRAW_GUESSES = 12
MAX_DRAW_GUESS_LEN = 80
MAX_PUZZLE_ANSWER_LEN = 80
MAX_NOTE_LEN = 200
MAX_NOTES = 60
MAX_CAPTION_LEN = 160
MAX_MEMORIES = 40
MAX_IMAGE_BYTES = 3 * 1024 * 1024
PHOTO_PUZZLE_SIZE = 3
PHOTO_NAME_RE = re.compile(r"^[a-f0-9]{24}\.(?:jpg|png|gif|webp)$")
UPLOAD_DIR = os.path.join(DATA_DIR, "uploads")

SCHEMA = """
CREATE TABLE IF NOT EXISTS rooms (
    code TEXT PRIMARY KEY,
    host_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'lobby',
    game_kind TEXT NOT NULL DEFAULT 'questions',
    ttt TEXT NOT NULL DEFAULT '',
    tod TEXT NOT NULL DEFAULT '',
    date_pick TEXT NOT NULL DEFAULT '',
    twenty TEXT NOT NULL DEFAULT '',
    draw TEXT NOT NULL DEFAULT '',
    photo_puzzle TEXT NOT NULL DEFAULT '',
    pack TEXT NOT NULL DEFAULT 'mixed',
    question_count INTEGER NOT NULL DEFAULT 8,
    game_questions TEXT NOT NULL DEFAULT '[]',
    current_index INTEGER NOT NULL DEFAULT 0,
    round_state TEXT NOT NULL DEFAULT 'answering',
    ready_next TEXT NOT NULL DEFAULT '[]',
    scores TEXT NOT NULL DEFAULT '{}',
    timezone TEXT NOT NULL DEFAULT 'UTC',
    meeting_at TEXT,
    meeting_label TEXT NOT NULL DEFAULT '',
    streak INTEGER NOT NULL DEFAULT 0,
    last_game_date TEXT,
    total_games INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    slot INTEGER NOT NULL,
    name TEXT NOT NULL,
    token TEXT NOT NULL,
    joined_at TEXT NOT NULL,
    last_seen TEXT NOT NULL,
    UNIQUE (room_code, slot)
);
CREATE INDEX IF NOT EXISTS idx_players_room ON players(room_code);
CREATE TABLE IF NOT EXISTS custom_questions (
    id TEXT PRIMARY KEY,
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_custom_room ON custom_questions(room_code);
CREATE TABLE IF NOT EXISTS answers (
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    round_index INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    answer_text TEXT NOT NULL,
    submitted_at TEXT NOT NULL,
    hearted INTEGER NOT NULL DEFAULT 0,
    hearted_at TEXT,
    PRIMARY KEY (room_code, round_index, player_id)
);
CREATE TABLE IF NOT EXISTS daily_answers (
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    day TEXT NOT NULL,
    player_id TEXT NOT NULL,
    answer_text TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (room_code, day, player_id)
);
CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_room ON notes(room_code);
CREATE TABLE IF NOT EXISTS memories (
    id TEXT PRIMARY KEY,
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    image TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memories_room ON memories(room_code);
CREATE TABLE IF NOT EXISTS date_ideas (
    id TEXT PRIMARY KEY,
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_date_ideas_room ON date_ideas(room_code);
"""

app = Flask(__name__)
# Some Windows machines map .js to text/plain in the registry. Force safe types.
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")
app.config["MAX_CONTENT_LENGTH"] = MAX_IMAGE_BYTES + 512 * 1024
app.json.ensure_ascii = False


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.message = message
        self.status = status


@app.errorhandler(ApiError)
def handle_api_error(error: ApiError):
    return jsonify({"error": error.message}), error.status


@app.errorhandler(413)
def handle_too_large(_error):
    if request.path.startswith("/api/"):
        return jsonify({"error": "That request is too large."}), 413
    return "Request too large", 413


@app.after_request
def security_headers(response):
    if request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "same-origin")
    return response


# ---------------------------------------------------------------------------
# Database helpers
# ---------------------------------------------------------------------------

def connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    os.makedirs(os.path.dirname(DB_PATH) or ".", exist_ok=True)
    with closing(connect()) as conn:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript(SCHEMA)
        columns = {row["name"] for row in conn.execute("PRAGMA table_info(rooms)")}
        if "game_kind" not in columns:
            conn.execute("ALTER TABLE rooms ADD COLUMN game_kind TEXT NOT NULL DEFAULT 'questions'")
        for column in ("ttt", "tod", "date_pick", "twenty", "draw", "photo_puzzle"):
            if column not in columns:
                conn.execute(f"ALTER TABLE rooms ADD COLUMN {column} TEXT NOT NULL DEFAULT ''")
        conn.commit()


def cleanup_expired_rooms() -> None:
    cutoff = iso(utc_now() - dt.timedelta(days=ROOM_TTL_DAYS))
    with closing(connect()) as conn:
        files = [
            row["image"]
            for row in conn.execute(
                "SELECT image FROM memories WHERE image != '' "
                "AND room_code IN (SELECT code FROM rooms WHERE updated_at < ?)",
                (cutoff,),
            ).fetchall()
        ]
        conn.execute("DELETE FROM rooms WHERE updated_at < ?", (cutoff,))
        conn.commit()
    for name in files:
        remove_upload(name)


# ---------------------------------------------------------------------------
# Small utilities
# ---------------------------------------------------------------------------

def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def iso(value: dt.datetime) -> str:
    return value.astimezone(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def now_iso() -> str:
    return iso(utc_now())


def parse_iso(value) -> dt.datetime | None:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        parsed = dt.datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except (ValueError, TypeError):
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=dt.timezone.utc)
    return parsed.astimezone(dt.timezone.utc)


def clean_room_code(raw: str) -> str:
    return (raw or "").strip().upper()


def clean_name(raw) -> str:
    if not isinstance(raw, str):
        raise ApiError("Please tell us your name first.")
    cleaned = re.sub(r"\s+", " ", "".join(ch for ch in raw if ch.isprintable())).strip()
    if not cleaned:
        raise ApiError("Please tell us your name first.")
    if len(cleaned) > MAX_NAME_LEN:
        raise ApiError(f"Please keep your name to {MAX_NAME_LEN} characters or fewer.")
    return cleaned


def clean_question_text(raw) -> str:
    if not isinstance(raw, str):
        raise ApiError("Write a question first.")
    cleaned = re.sub(r"\s+", " ", "".join(ch for ch in raw if ch.isprintable())).strip()
    if not cleaned:
        raise ApiError("Write a question first.")
    if len(cleaned) > MAX_QUESTION_LEN:
        raise ApiError(f"Please keep your question to {MAX_QUESTION_LEN} characters or fewer.")
    return cleaned


def clean_answer_text(raw) -> str:
    if not isinstance(raw, str):
        raise ApiError("Write an answer first.")
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    text = "".join(ch for ch in text if ch == "\n" or ch == "\t" or ch.isprintable())
    text = text.strip()
    if not text:
        raise ApiError("Write an answer first.")
    if len(text) > MAX_ANSWER_LEN:
        raise ApiError(f"Please keep your answer to {MAX_ANSWER_LEN} characters or fewer.")
    return text


def clean_short_text(raw, max_len: int, empty_msg: str, long_msg: str) -> str:
    if not isinstance(raw, str):
        raise ApiError(empty_msg)
    cleaned = re.sub(r"\s+", " ", "".join(ch for ch in raw if ch.isprintable())).strip()
    if not cleaned:
        raise ApiError(empty_msg)
    if len(cleaned) > max_len:
        raise ApiError(long_msg)
    return cleaned


def detect_image_ext(data: bytes) -> str | None:
    for signature, ext in (
        (b"\xff\xd8\xff", ".jpg"),
        (b"\x89PNG\r\n\x1a\n", ".png"),
        (b"GIF87a", ".gif"),
        (b"GIF89a", ".gif"),
    ):
        if data.startswith(signature):
            return ext
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    return None


def remove_upload(name: str) -> None:
    if not name or not PHOTO_NAME_RE.fullmatch(name):
        return
    try:
        os.remove(os.path.join(UPLOAD_DIR, name))
    except OSError:
        pass


def clean_timezone(raw) -> str:
    if isinstance(raw, str) and 0 < len(raw.strip()) <= 64:
        name = raw.strip()
        try:
            ZoneInfo(name)
            return name
        except (ZoneInfoNotFoundError, ValueError, KeyError):
            pass
    return "UTC"


def json_list(value) -> list:
    try:
        data = json.loads(value or "[]")
        return data if isinstance(data, list) else []
    except (ValueError, TypeError):
        return []


def json_dict(value) -> dict:
    try:
        data = json.loads(value or "{}")
        return data if isinstance(data, dict) else {}
    except (ValueError, TypeError):
        return {}


def meta_for(question: dict) -> dict:
    category = question.get("category", "custom")
    label = CATEGORY_META.get(category, {}).get("label", "Our own")
    return {**question, "category_label": label}


def get_room(conn: sqlite3.Connection, code: str) -> sqlite3.Row:
    code = clean_room_code(code)
    room = conn.execute("SELECT * FROM rooms WHERE code = ?", (code,)).fetchone()
    if room is None:
        raise ApiError("We couldn't find that room. Check the code and try again.", 404)
    return room


def get_players(conn: sqlite3.Connection, code: str) -> list[sqlite3.Row]:
    return conn.execute(
        "SELECT * FROM players WHERE room_code = ? ORDER BY slot", (code,)
    ).fetchall()


def auth_player(conn: sqlite3.Connection, room: sqlite3.Row, token: str | None) -> sqlite3.Row:
    if not token:
        raise ApiError("Your seat in this room was not found. Please join again.", 401)
    player = conn.execute(
        "SELECT * FROM players WHERE room_code = ? AND token = ?", (room["code"], token)
    ).fetchone()
    if player is None:
        raise ApiError("Your seat in this room was not found. Please join again.", 401)
    conn.execute("UPDATE players SET last_seen = ? WHERE id = ?", (now_iso(), player["id"]))
    return player


def require_token() -> str:
    return (request.headers.get("X-Player-Token") or "").strip()


def body_json() -> dict:
    if request.content_length and request.content_length > 64 * 1024:
        raise ApiError("That request is too large.", 413)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError("Please send a valid request.")
    return data


def new_room_code(conn: sqlite3.Connection) -> str:
    for _ in range(30):
        code = "".join(secrets.choice(ROOM_ALPHABET) for _ in range(ROOM_CODE_LEN))
        if conn.execute("SELECT 1 FROM rooms WHERE code = ?", (code,)).fetchone() is None:
            return code
    raise ApiError("Could not create a room right now. Please try again.", 503)


def offline_or_online(player: sqlite3.Row, now: dt.datetime) -> bool:
    last_seen = parse_iso(player["last_seen"])
    return bool(last_seen and (now - last_seen).total_seconds() <= ONLINE_WINDOW_SECONDS)


def custom_questions_for(conn: sqlite3.Connection, code: str) -> list[sqlite3.Row]:
    return conn.execute(
        "SELECT * FROM custom_questions WHERE room_code = ? ORDER BY created_at ASC, rowid ASC",
        (code,),
    ).fetchall()


def daily_question_for(room, day: str) -> dict:
    digest = hashlib.sha256(f"{room['code']}:{day}".encode()).hexdigest()
    return BUILTIN[int(digest, 16) % len(BUILTIN)]


def build_daily(conn: sqlite3.Connection, room, player_id: str, partner, today: dt.date) -> dict:
    day = today.isoformat()
    rows = conn.execute(
        "SELECT * FROM daily_answers WHERE room_code = ? AND day = ?", (room["code"], day)
    ).fetchall()
    by_player = {row["player_id"]: row for row in rows}
    mine = by_player.get(player_id)
    theirs = by_player.get(partner["id"]) if partner else None
    history = []
    if partner:
        past = conn.execute(
            "SELECT * FROM daily_answers WHERE room_code = ? AND day < ? ORDER BY day DESC",
            (room["code"], day),
        ).fetchall()
        grouped: dict[str, dict[str, str]] = {}
        for row in past:
            grouped.setdefault(row["day"], {})[row["player_id"]] = row["answer_text"]
        for past_day, entries in grouped.items():
            if player_id in entries and partner["id"] in entries:
                history.append(
                    {
                        "day": past_day,
                        "question": meta_for(daily_question_for(room, past_day)),
                        "you": entries[player_id],
                        "partner": entries[partner["id"]],
                    }
                )
            if len(history) >= 7:
                break
    return {
        "day": day,
        "question": meta_for(daily_question_for(room, day)),
        "you": {"text": mine["answer_text"]} if mine else None,
        "partner_answered": theirs is not None,
        "partner": {"text": theirs["answer_text"]} if (mine and theirs) else None,
        "history": history,
    }


def list_notes(conn: sqlite3.Connection, code: str, player_id: str, names: dict) -> list[dict]:
    rows = conn.execute(
        "SELECT * FROM notes WHERE room_code = ? ORDER BY created_at DESC, rowid DESC", (code,)
    ).fetchall()
    return [
        {
            "id": row["id"],
            "text": row["text"],
            "mine": row["player_id"] == player_id,
            "author_name": names.get(row["player_id"], "Someone"),
            "created_at": row["created_at"],
        }
        for row in rows
    ]


def list_memories(conn: sqlite3.Connection, code: str, player_id: str, names: dict) -> list[dict]:
    rows = conn.execute(
        "SELECT * FROM memories WHERE room_code = ? ORDER BY created_at DESC, rowid DESC", (code,)
    ).fetchall()
    return [
        {
            "id": row["id"],
            "caption": row["caption"],
            "image_url": f"/photos/{row['image']}" if row["image"] else "",
            "mine": row["player_id"] == player_id,
            "author_name": names.get(row["player_id"], "Someone"),
            "created_at": row["created_at"],
        }
        for row in rows
    ]


def default_ttt() -> dict:
    return {"board": [""] * 9, "next": "X", "winner": None, "wins": {"X": 0, "O": 0}}


def load_ttt(room) -> dict:
    data = json_dict(room["ttt"]) if room["ttt"] else {}
    board = data.get("board")
    if not (
        isinstance(board, list) and len(board) == 9
        and all(isinstance(cell, str) and cell in ("", "X", "O") for cell in board)
    ):
        return default_ttt()
    wins_raw = data.get("wins") if isinstance(data.get("wins"), dict) else {}
    winner = data.get("winner")
    return {
        "board": board,
        "next": data.get("next") if data.get("next") in ("X", "O") else "X",
        "winner": winner if winner in ("X", "O", "draw") else None,
        "wins": {"X": int(wins_raw.get("X", 0) or 0), "O": int(wins_raw.get("O", 0) or 0)},
    }


def has_ttt_winner(board: list, mark: str) -> bool:
    return any(all(board[cell] == mark for cell in line) for line in TTT_LINES)


def ttt_public(room, players: list, player_id: str) -> dict:
    game = load_ttt(room)
    my_mark = None
    if len(players) >= MAX_PLAYERS:
        my_mark = "X" if players[0]["id"] == player_id else "O"
    partner_mark = {"X": "O", "O": "X"}.get(my_mark)
    return {
        "board": game["board"],
        "next": game["next"],
        "winner": game["winner"],
        "your_mark": my_mark,
        "your_turn": bool(my_mark and not game["winner"] and game["next"] == my_mark),
        "can_play": bool(my_mark),
        "your_wins": game["wins"].get(my_mark, 0) if my_mark else 0,
        "partner_wins": game["wins"].get(partner_mark, 0) if partner_mark else 0,
    }


def load_photo_puzzle(room):
    data = json_dict(room["photo_puzzle"]) if room["photo_puzzle"] else {}
    order = data.get("order")
    memory_id = data.get("memory_id")
    total = PHOTO_PUZZLE_SIZE * PHOTO_PUZZLE_SIZE
    if not isinstance(memory_id, str) or not memory_id:
        return None
    if not isinstance(order, list) or len(order) != total:
        return None
    if not all(isinstance(piece, int) and not isinstance(piece, bool) and 0 <= piece < total for piece in order):
        return None
    if sorted(order) != list(range(total)):
        return None
    return {
        "memory_id": memory_id,
        "size": PHOTO_PUZZLE_SIZE,
        "order": order,
        "moves": safe_int(data.get("moves"), 0),
        "solved": all(piece == index for index, piece in enumerate(order)),
    }


def scrambled_puzzle_order() -> list[int]:
    total = PHOTO_PUZZLE_SIZE * PHOTO_PUZZLE_SIZE
    while True:
        order = list(range(total))
        random.shuffle(order)
        misplaced = sum(1 for index, piece in enumerate(order) if index != piece)
        if misplaced >= total - 2:
            return order


def photo_puzzle_public(conn: sqlite3.Connection, room, player_id: str):
    game = load_photo_puzzle(room)
    if not game:
        return None
    row = conn.execute(
        "SELECT * FROM memories WHERE id = ? AND room_code = ?", (game["memory_id"], room["code"])
    ).fetchone()
    if row is None or not row["image"]:
        return None
    return {
        "memory_id": row["id"],
        "image_url": f"/photos/{row['image']}",
        "caption": row["caption"],
        "size": game["size"],
        "order": game["order"],
        "moves": game["moves"],
        "solved": game["solved"],
    }


def tod_public(room, names: dict, player_id: str):
    data = json_dict(room["tod"]) if room["tod"] else {}
    if not data.get("text"):
        return None
    return {
        "who": names.get(data.get("player_id"), "Someone"),
        "mine": data.get("player_id") == player_id,
        "type": data.get("type", "truth"),
        "text": data["text"],
        "at": data.get("at", ""),
    }


def list_date_ideas(conn: sqlite3.Connection, code: str, player_id: str, names: dict) -> list[dict]:
    rows = conn.execute(
        "SELECT * FROM date_ideas WHERE room_code = ? ORDER BY created_at DESC, rowid DESC", (code,)
    ).fetchall()
    return [
        {
            "id": row["id"],
            "text": row["text"],
            "mine": row["player_id"] == player_id,
            "author_name": names.get(row["player_id"], "Someone"),
        }
        for row in rows
    ]


def date_pick_public(room):
    data = json_dict(room["date_pick"]) if room["date_pick"] else {}
    if not data.get("text"):
        return None
    return {"text": data["text"], "at": data.get("at", "")}


def knowme_subject(players: list, index: int):
    if len(players) < MAX_PLAYERS:
        return None
    return players[index % len(players)]["id"]


def safe_int(value, low: int = 0, high: int | None = None) -> int:
    try:
        number = int(value)
    except (TypeError, ValueError):
        return low
    number = max(low, number)
    if high is not None:
        number = min(high, number)
    return number


def award_win(wins: dict, player_id: str) -> None:
    wins[player_id] = wins.get(player_id, 0) + 1


def finish_twenty(game: dict, status: str, winner_id: str) -> None:
    game["status"] = status
    game["winner_id"] = winner_id
    award_win(game["wins"], winner_id)


def load_twenty(room):
    data = json_dict(room["twenty"]) if room["twenty"] else {}
    picker_id = data.get("picker_id")
    secret = data.get("secret")
    status = data.get("status")
    if not isinstance(picker_id, str) or not picker_id or not isinstance(secret, str) or not secret:
        return None
    if status not in ("asking", "answering", "won", "lost"):
        return None
    log = []
    raw_log = data.get("log") if isinstance(data.get("log"), list) else []
    for entry in raw_log[-MAX_TWENTY_LOG:]:
        if isinstance(entry, dict) and isinstance(entry.get("text"), str):
            kind = entry.get("kind")
            log.append({
                "who": entry.get("who") if isinstance(entry.get("who"), str) else "",
                "text": entry["text"][:300],
                "kind": kind if kind in ("q", "a", "wrong", "win") else "wrong",
            })
    wins = {}
    raw_wins = data.get("wins") if isinstance(data.get("wins"), dict) else {}
    for key, value in raw_wins.items():
        if isinstance(key, str):
            wins[key] = safe_int(value, 0, 9999)
    winner_id = data.get("winner_id")
    return {
        "picker_id": picker_id,
        "secret": secret[:80],
        "status": status,
        "used": safe_int(data.get("used"), 0, MAX_TWENTY_QUESTIONS),
        "log": log,
        "winner_id": winner_id if isinstance(winner_id, str) else None,
        "wins": wins,
    }


def twenty_public(room, players: list, player_id: str) -> dict:
    game = load_twenty(room)
    partner = next((p for p in players if p["id"] != player_id), None)
    names = {p["id"]: p["name"] for p in players}
    if game is None:
        return {
            "started": False,
            "can_play": len(players) >= MAX_PLAYERS,
            "your_wins": 0,
            "partner_wins": 0,
        }
    picker_id = game["picker_id"]
    is_picker = picker_id == player_id
    guesser = next((p for p in players if p["id"] != picker_id), None)
    pending = ""
    if game["status"] == "answering":
        for entry in reversed(game["log"]):
            if entry["kind"] == "q":
                pending = entry["text"]
                break
    winner_id = game["winner_id"]
    return {
        "started": True,
        "can_play": len(players) >= MAX_PLAYERS,
        "you_are_picker": is_picker,
        "picker_name": names.get(picker_id, "Your person"),
        "guesser_name": names.get(guesser["id"], "Your person") if guesser else "Your person",
        "secret": game["secret"] if (is_picker or game["status"] in ("won", "lost")) else "",
        "word_len": len(game["secret"]),
        "status": game["status"],
        "used": game["used"],
        "left": MAX_TWENTY_QUESTIONS - game["used"],
        "pending": pending,
        "log": [
            {
                "mine": entry["who"] == player_id,
                "who_name": names.get(entry["who"], ""),
                "text": entry["text"],
                "kind": entry["kind"],
            }
            for entry in game["log"]
        ],
        "winner": "you" if winner_id == player_id else ("partner" if winner_id else None),
        "your_wins": game["wins"].get(player_id, 0),
        "partner_wins": game["wins"].get(partner["id"], 0) if partner else 0,
    }


def load_draw(room):
    data = json_dict(room["draw"]) if room["draw"] else {}
    drawer_id = data.get("drawer_id")
    word = data.get("word")
    if not isinstance(drawer_id, str) or not drawer_id or not isinstance(word, str) or not word:
        return None
    strokes = []
    raw_strokes = data.get("strokes") if isinstance(data.get("strokes"), list) else []
    for stroke in raw_strokes[:MAX_DRAW_STROKES]:
        if not isinstance(stroke, list):
            continue
        points = []
        for point in stroke[:MAX_DRAW_STROKE_POINTS]:
            if isinstance(point, (list, tuple)) and len(point) == 2:
                try:
                    x, y = float(point[0]), float(point[1])
                except (TypeError, ValueError):
                    continue
                if math.isfinite(x) and math.isfinite(y):
                    points.append([
                        round(max(0.0, min(1000.0, x)), 1),
                        round(max(0.0, min(1000.0, y)), 1),
                    ])
        if points:
            strokes.append(points)
    guesses = []
    raw_guesses = data.get("guesses") if isinstance(data.get("guesses"), list) else []
    for guess in raw_guesses[-MAX_DRAW_GUESSES:]:
        if isinstance(guess, dict) and isinstance(guess.get("text"), str):
            guesses.append({
                "who": guess.get("who") if isinstance(guess.get("who"), str) else "",
                "text": guess["text"][:MAX_DRAW_GUESS_LEN],
                "ok": bool(guess.get("ok")),
            })
    wins = {}
    raw_wins = data.get("wins") if isinstance(data.get("wins"), dict) else {}
    for key, value in raw_wins.items():
        if isinstance(key, str):
            wins[key] = safe_int(value, 0, 9999)
    status = data.get("status") if data.get("status") in ("drawing", "guessed") else "drawing"
    winner_id = data.get("winner_id")
    return {
        "drawer_id": drawer_id,
        "word": word[:60],
        "strokes": strokes,
        "guesses": guesses,
        "status": status,
        "winner_id": winner_id if isinstance(winner_id, str) else None,
        "wins": wins,
    }


def draw_public(room, players: list, player_id: str) -> dict:
    game = load_draw(room)
    partner = next((p for p in players if p["id"] != player_id), None)
    names = {p["id"]: p["name"] for p in players}
    if game is None:
        return {
            "started": False,
            "can_play": len(players) >= MAX_PLAYERS,
            "your_wins": 0,
            "partner_wins": 0,
        }
    drawer_id = game["drawer_id"]
    is_drawer = drawer_id == player_id
    guesser = next((p for p in players if p["id"] != drawer_id), None)
    total_points = sum(len(stroke) for stroke in game["strokes"])
    can_add = bool(
        is_drawer and game["status"] == "drawing"
        and len(game["strokes"]) < MAX_DRAW_STROKES
        and total_points < MAX_DRAW_POINTS
    )
    show_word = is_drawer or game["status"] == "guessed"
    winner_id = game["winner_id"]
    return {
        "started": True,
        "can_play": len(players) >= MAX_PLAYERS,
        "you_are_drawer": is_drawer,
        "drawer_name": names.get(drawer_id, "Your person"),
        "guesser_name": names.get(guesser["id"], "Your person") if guesser else "Your person",
        "word": game["word"] if show_word else "",
        "word_len": len(game["word"]),
        "status": game["status"],
        "strokes": game["strokes"],
        "guesses": [
            {
                "mine": guess["who"] == player_id,
                "who_name": names.get(guess["who"], "Someone"),
                "text": guess["text"],
                "ok": guess["ok"],
            }
            for guess in game["guesses"]
        ],
        "winner": "you" if winner_id == player_id else ("partner" if winner_id else None),
        "your_wins": game["wins"].get(player_id, 0),
        "partner_wins": game["wins"].get(partner["id"], 0) if partner else 0,
        "can_add": can_add,
        "full": bool(is_drawer and game["status"] == "drawing" and not can_add),
    }


def game_item_public(item: dict, reveal: bool = False) -> dict:
    kind = item.get("kind", "question")
    if kind == "puzzle":
        public = {
            "id": item["id"],
            "kind": "puzzle",
            "type": item["type"],
            "text": item["text"],
            "display": item["display"],
            "clue": item.get("clue", ""),
            "category": "puzzle",
            "category_label": CATEGORY_META["puzzle"]["label"],
        }
        if reveal:
            public["answer"] = item["answer"]
        return public
    if kind == "thisorthat":
        return {
            "id": item["id"],
            "kind": "thisorthat",
            "text": item["text"],
            "a": item["a"],
            "b": item["b"],
            "category": "thisorthat",
            "category_label": CATEGORY_META["thisorthat"]["label"],
        }
    if kind == "knowme":
        return {
            "id": item["id"],
            "kind": "knowme",
            "text": item["text"],
            "category": "knowme",
            "category_label": CATEGORY_META["knowme"]["label"],
        }
    return meta_for(item)


def option_label(item: dict, text: str) -> str:
    if item.get("kind") == "thisorthat":
        return item.get("a", "") if text == "A" else item.get("b", "")
    return text


def answer_public(item: dict, row, reveal: bool = False) -> dict:
    kind = item.get("kind", "question")
    text = row["answer_text"] if row else ""
    data = {"text": text, "hearted_by_other": bool(row["hearted"]) if row else False}
    if kind == "puzzle":
        data["correct"] = bool(check_puzzle(item, text)) if row else False
    elif kind == "thisorthat":
        data["label"] = option_label(item, text) if row else ""
    return data


# ---------------------------------------------------------------------------
# State builder
# ---------------------------------------------------------------------------

def build_state(conn: sqlite3.Connection, code: str, player_id: str) -> dict:
    room = conn.execute("SELECT * FROM rooms WHERE code = ?", (code,)).fetchone()
    if room is None:
        raise ApiError("We couldn't find that room. Check the code and try again.", 404)
    players = get_players(conn, code)
    me = next((p for p in players if p["id"] == player_id), None)
    if me is None:
        raise ApiError("Your seat in this room was not found. Please join again.", 401)
    partner = next((p for p in players if p["id"] != player_id), None)
    now = utc_now()
    names = {p["id"]: p["name"] for p in players}

    def public_player(player: sqlite3.Row) -> dict:
        return {
            "id": player["id"],
            "name": player["name"],
            "slot": player["slot"],
            "online": offline_or_online(player, now),
        }

    custom_rows = custom_questions_for(conn, code)
    custom_public = [
        {
            "id": row["id"],
            "text": row["text"],
            "mine": row["player_id"] == player_id,
            "author_name": names.get(row["player_id"], "Someone"),
        }
        for row in custom_rows
    ]
    pack_counts = {
        key: len(BUILTIN) + len(custom_rows) if key == "mixed"
        else len(custom_rows) if key == "custom"
        else BUILTIN_COUNTS[key]
        for key in PACK_KEYS
    }

    scores_raw = json_dict(room["scores"])
    scores = {
        "you": int(scores_raw.get(player_id, 0) or 0),
        "partner": int(scores_raw.get(partner["id"], 0) or 0) if partner else 0,
    }

    kind = room["game_kind"]
    game_questions = json_list(room["game_questions"])
    round_data = None
    recap = None

    if room["status"] == "playing" and game_questions:
        index = max(0, min(int(room["current_index"]), len(game_questions) - 1))
        item = game_questions[index]
        answer_rows = conn.execute(
            "SELECT * FROM answers WHERE room_code = ? AND round_index = ?",
            (code, index),
        ).fetchall()
        by_player = {row["player_id"]: row for row in answer_rows}
        my_row = by_player.get(player_id)
        partner_row = by_player.get(partner["id"]) if partner else None
        ready = json_list(room["ready_next"])
        total = len(game_questions)

        if room["round_state"] == "revealed":
            round_data = {
                "index": index,
                "number": index + 1,
                "total": total,
                "state": "revealed",
                "question": game_item_public(item, reveal=True),
                "answers": {
                    "you": answer_public(item, my_row),
                    "partner": answer_public(item, partner_row) if partner else None,
                },
                "you_ready": player_id in ready,
                "partner_ready": bool(partner and partner["id"] in ready),
                "is_last": index + 1 >= total,
            }
            if item.get("kind") == "thisorthat":
                round_data["matched"] = bool(
                    partner and my_row and partner_row
                    and my_row["answer_text"] == partner_row["answer_text"]
                )
            elif item.get("kind") == "knowme":
                subject_id = knowme_subject(players, index)
                if subject_id:
                    subject_row = by_player.get(subject_id)
                    guesser = next((p for p in players if p["id"] != subject_id), None)
                    guesser_row = by_player.get(guesser["id"]) if guesser else None
                    round_data["subject_id"] = subject_id
                    round_data["guesser_correct"] = bool(
                        subject_row and guesser_row
                        and answers_match(guesser_row["answer_text"], subject_row["answer_text"])
                    )
        else:
            my_answer = None
            if my_row:
                my_answer = {"text": my_row["answer_text"]}
                if item.get("kind") == "thisorthat":
                    my_answer["label"] = option_label(item, my_row["answer_text"])
            round_data = {
                "index": index,
                "number": index + 1,
                "total": total,
                "state": "answering",
                "question": game_item_public(item),
                "my_answer": my_answer,
                "partner_answered": partner_row is not None,
            }
            if item.get("kind") == "knowme" and partner:
                subject_id = knowme_subject(players, index)
                round_data["role"] = "subject" if subject_id == player_id else "guesser"
                round_data["subject_id"] = subject_id
                round_data["subject_name"] = names.get(subject_id, "")
                round_data["guesser_name"] = names.get(
                    partner["id"] if subject_id == player_id else player_id, ""
                )

    if room["status"] == "finished":
        answer_rows = conn.execute(
            "SELECT * FROM answers WHERE room_code = ?", (code,)
        ).fetchall()
        lookup = {(row["round_index"], row["player_id"]): row for row in answer_rows}
        recap = []
        for index, item in enumerate(game_questions):
            mine_row = lookup.get((index, player_id))
            their_row = lookup.get((index, partner["id"])) if partner else None
            entry = {
                "number": index + 1,
                "question": game_item_public(item, reveal=True),
                "you": answer_public(item, mine_row),
                "partner": answer_public(item, their_row) if partner else None,
            }
            if item.get("kind") == "thisorthat" and partner:
                entry["matched"] = bool(
                    mine_row and their_row and mine_row["answer_text"] == their_row["answer_text"]
                )
            elif item.get("kind") == "knowme":
                subject_id = knowme_subject(players, index)
                if subject_id:
                    subject_row = lookup.get((index, subject_id))
                    guesser_id = next((p["id"] for p in players if p["id"] != subject_id), None)
                    guesser_row = lookup.get((index, guesser_id)) if guesser_id else None
                    entry["subject_id"] = subject_id
                    entry["guesser_correct"] = bool(
                        subject_row and guesser_row
                        and answers_match(guesser_row["answer_text"], subject_row["answer_text"])
                    )
            recap.append(entry)

    today = next_room_day(room)
    return {
        "code": room["code"],
        "status": room["status"],
        "is_host": room["host_id"] == player_id,
        "you": public_player(me),
        "partner": public_player(partner) if partner else None,
        "players_count": len(players),
        "game_kind": kind,
        "choice_counts": {
            "puzzles": len(PUZZLES),
            "thisorthat": len(THIS_OR_THAT),
            "knowme": len(KNOW_ME),
            "finish": len(FINISH_LINES),
        },
        "pack": room["pack"],
        "question_count": int(room["question_count"]),
        "pack_counts": pack_counts,
        "custom_questions": custom_public,
        "streak": int(room["streak"]),
        "total_games": int(room["total_games"]),
        "scores": scores,
        "meeting": {"at": room["meeting_at"], "label": room["meeting_label"] or ""},
        "round": round_data,
        "recap": recap,
        "daily": build_daily(conn, room, player_id, partner, today),
        "notes": list_notes(conn, code, player_id, names),
        "memories": list_memories(conn, code, player_id, names),
        "ttt": ttt_public(room, players, player_id),
        "tod": tod_public(room, names, player_id),
        "date_ideas": list_date_ideas(conn, code, player_id, names),
        "date_pick": date_pick_public(room),
        "twenty": twenty_public(room, players, player_id),
        "draw": draw_public(room, players, player_id),
        "photo_puzzle": photo_puzzle_public(conn, room, player_id),
        "server_now": iso(now),
    }


def fresh_credentials(code: str, player_id: str, token: str, name: str) -> dict:
    return {"code": code, "player_id": player_id, "token": token, "name": name}


def make_player(
    conn: sqlite3.Connection, code: str, slot: int, name: str, player_id: str | None = None
) -> tuple[str, str]:
    player_id = player_id or ("p_" + secrets.token_hex(8))
    token = secrets.token_urlsafe(24)
    stamp = now_iso()
    conn.execute(
        "INSERT INTO players (id, room_code, slot, name, token, joined_at, last_seen) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (player_id, code, slot, name, token, stamp, stamp),
    )
    return player_id, token


# ---------------------------------------------------------------------------
# Pages and API
# ---------------------------------------------------------------------------

@app.get("/")
def index():
    return render_template("index.html")


@app.get("/api/health")
def health():
    return jsonify({"ok": True})


@app.post("/api/rooms")
def create_room():
    data = body_json()
    name = clean_name(data.get("name"))
    timezone = clean_timezone(data.get("timezone"))
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            code = new_room_code(conn)
            host_id = "p_" + secrets.token_hex(8)
            stamp = now_iso()
            conn.execute(
                "INSERT INTO rooms (code, host_id, status, pack, question_count, timezone, created_at, updated_at) "
                "VALUES (?, ?, 'lobby', 'mixed', 8, ?, ?, ?)",
                (code, host_id, timezone, stamp, stamp),
            )
            player_id, token = make_player(conn, code, 1, name, host_id)
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, code, player_id)
    return jsonify({**fresh_credentials(code, player_id, token, name), "state": state}), 201


@app.post("/api/rooms/<room_code>/join")
def join_room(room_code: str):
    data = body_json()
    name = clean_name(data.get("name"))
    code = clean_room_code(room_code)
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, code)
            players = get_players(conn, room["code"])
            if len(players) >= MAX_PLAYERS:
                raise ApiError(
                    "This room already has two players. Ask your partner for a new room code.",
                    409,
                )
            if room["status"] != "lobby":
                raise ApiError("This game has already started. Ask your partner for a new room.", 409)
            taken = {p["slot"] for p in players}
            slot = 1 if 1 not in taken else 2
            player_id, token = make_player(conn, room["code"], slot, name)
            stamp = now_iso()
            conn.execute("UPDATE rooms SET updated_at = ? WHERE code = ?", (stamp, room["code"]))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player_id)
    return jsonify(
        {**fresh_credentials(room["code"], player_id, token, name), "state": state}
    ), 201


@app.get("/api/rooms/<room_code>/state")
def room_state(room_code: str):
    code = clean_room_code(room_code)
    token = require_token()
    with closing(connect()) as conn:
        room = get_room(conn, code)
        player = auth_player(conn, room, token)
        conn.commit()
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/settings")
def update_settings(room_code: str):
    data = body_json()
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            if room["status"] != "lobby":
                raise ApiError("The game has already started.", 409)
            pack = room["pack"]
            count = int(room["question_count"])
            if "pack" in data:
                if data["pack"] not in PACK_KEYS:
                    raise ApiError("Please pick a valid question pack.")
                pack = data["pack"]
            if "question_count" in data:
                try:
                    new_count = int(data["question_count"])
                except (TypeError, ValueError):
                    raise ApiError("Please pick 5, 8, or 10 questions.")
                if new_count not in ROUND_CHOICES:
                    raise ApiError("Please pick 5, 8, or 10 questions.")
                count = new_count
            conn.execute(
                "UPDATE rooms SET pack = ?, question_count = ?, updated_at = ? WHERE code = ?",
                (pack, count, now_iso(), room["code"]),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/questions")
def add_question(room_code: str):
    data = body_json()
    text = clean_question_text(data.get("text"))
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            if room["status"] != "lobby":
                raise ApiError("You can add your own questions in the waiting room.", 409)
            current = conn.execute(
                "SELECT COUNT(*) AS n FROM custom_questions WHERE room_code = ?",
                (room["code"],),
            ).fetchone()["n"]
            if current >= MAX_CUSTOM_QUESTIONS:
                raise ApiError(
                    f"This room already has {MAX_CUSTOM_QUESTIONS} custom questions.", 409
                )
            conn.execute(
                "INSERT INTO custom_questions (id, room_code, player_id, text, created_at) "
                "VALUES (?, ?, ?, ?, ?)",
                ("c_" + secrets.token_hex(6), room["code"], player["id"], text, now_iso()),
            )
            conn.execute("UPDATE rooms SET updated_at = ? WHERE code = ?", (now_iso(), room["code"]))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state), 201


@app.delete("/api/rooms/<room_code>/questions/<question_id>")
def delete_question(room_code: str, question_id: str):
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            if room["status"] != "lobby":
                raise ApiError("You can remove custom questions in the waiting room.", 409)
            row = conn.execute(
                "SELECT * FROM custom_questions WHERE id = ? AND room_code = ?",
                (question_id, room["code"]),
            ).fetchone()
            if row is None:
                raise ApiError("That question was already removed.", 404)
            if row["player_id"] != player["id"]:
                raise ApiError("You can only remove questions you added.", 403)
            conn.execute("DELETE FROM custom_questions WHERE id = ?", (question_id,))
            conn.execute("UPDATE rooms SET updated_at = ? WHERE code = ?", (now_iso(), room["code"]))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/mode")
def pick_game_kind(room_code: str):
    data = body_json()
    kind = data.get("kind")
    if kind not in GAME_KINDS:
        raise ApiError("Please pick a valid game.")
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            if room["status"] != "lobby":
                raise ApiError("You can pick a game in the waiting room.", 409)
            conn.execute(
                "UPDATE rooms SET game_kind = ?, updated_at = ? WHERE code = ?",
                (kind, now_iso(), room["code"]),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/ttt")
def tic_tac_toe(room_code: str):
    data = body_json()
    action = data.get("action")
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            players = get_players(conn, room["code"])
            if len(players) < MAX_PLAYERS:
                raise ApiError("Your partner has not joined yet.", 409)
            game = load_ttt(room)
            if action == "reset":
                wins = game["wins"]
                game = default_ttt()
                game["wins"] = wins
            elif action == "move":
                mark = "X" if players[0]["id"] == player["id"] else "O"
                if game["winner"]:
                    raise ApiError("This board is finished. Start a new game first.", 409)
                if game["next"] != mark:
                    raise ApiError("It is your partner's turn.", 409)
                try:
                    cell = int(data.get("cell"))
                except (TypeError, ValueError):
                    raise ApiError("Please pick a valid square.")
                if cell < 0 or cell > 8:
                    raise ApiError("Please pick a valid square.")
                if game["board"][cell]:
                    raise ApiError("That square is already taken.", 409)
                game["board"][cell] = mark
                if has_ttt_winner(game["board"], mark):
                    game["winner"] = mark
                    game["wins"][mark] = int(game["wins"].get(mark, 0) or 0) + 1
                elif all(game["board"]):
                    game["winner"] = "draw"
                else:
                    game["next"] = "O" if mark == "X" else "X"
            else:
                raise ApiError("Please send a valid move.")
            conn.execute(
                "UPDATE rooms SET ttt = ?, updated_at = ? WHERE code = ?",
                (json.dumps(game), now_iso(), room["code"]),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/tod")
def truth_or_dare(room_code: str):
    data = body_json()
    kind = data.get("type")
    if kind not in ("truth", "dare"):
        raise ApiError("Please pick Truth or Dare.")
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            pool = TRUTHS if kind == "truth" else DARES
            current = json_dict(room["tod"]).get("text")
            choices = [text for text in pool if text != current] or pool
            prompt = random.choice(choices)
            payload = {
                "player_id": player["id"],
                "type": kind,
                "text": prompt,
                "at": now_iso(),
            }
            conn.execute(
                "UPDATE rooms SET tod = ?, updated_at = ? WHERE code = ?",
                (json.dumps(payload, ensure_ascii=False), now_iso(), room["code"]),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/dates")
def add_date_idea(room_code: str):
    data = body_json()
    text = clean_short_text(
        data.get("text"), MAX_DATE_IDEA_LEN,
        "Write a date idea first.",
        f"Please keep the date idea to {MAX_DATE_IDEA_LEN} characters or fewer.",
    )
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            count = conn.execute(
                "SELECT COUNT(*) AS n FROM date_ideas WHERE room_code = ?", (room["code"],)
            ).fetchone()["n"]
            if count >= MAX_DATE_IDEAS:
                raise ApiError("The date jar is full. Remove an idea to add a new one.", 409)
            conn.execute(
                "INSERT INTO date_ideas (id, room_code, player_id, text, created_at) VALUES (?, ?, ?, ?, ?)",
                ("d_" + secrets.token_hex(6), room["code"], player["id"], text, now_iso()),
            )
            conn.execute("UPDATE rooms SET updated_at = ? WHERE code = ?", (now_iso(), room["code"]))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state), 201


@app.delete("/api/rooms/<room_code>/dates/<idea_id>")
def delete_date_idea(room_code: str, idea_id: str):
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            row = conn.execute(
                "SELECT * FROM date_ideas WHERE id = ? AND room_code = ?", (idea_id, room["code"])
            ).fetchone()
            if row is None:
                raise ApiError("That date idea was already removed.", 404)
            if row["player_id"] != player["id"]:
                raise ApiError("You can only remove date ideas you added.", 403)
            conn.execute("DELETE FROM date_ideas WHERE id = ?", (idea_id,))
            conn.execute("UPDATE rooms SET updated_at = ? WHERE code = ?", (now_iso(), room["code"]))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/dates/pick")
def pick_date_idea(room_code: str):
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            rows = conn.execute(
                "SELECT * FROM date_ideas WHERE room_code = ?", (room["code"],)
            ).fetchall()
            if not rows:
                raise ApiError("Add at least one date idea first.", 409)
            chosen = random.choice(rows)
            payload = {"text": chosen["text"], "at": now_iso()}
            conn.execute(
                "UPDATE rooms SET date_pick = ?, updated_at = ? WHERE code = ?",
                (json.dumps(payload, ensure_ascii=False), now_iso(), room["code"]),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/twenty")
def twenty_questions(room_code: str):
    data = body_json()
    action = data.get("action")
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            players = get_players(conn, room["code"])
            game = load_twenty(room)
            if action == "start":
                if len(players) < MAX_PLAYERS:
                    raise ApiError("Your partner has not joined yet.", 409)
                if game is not None and game["status"] in ("asking", "answering"):
                    raise ApiError("Finish this game first.", 409)
                wins = game["wins"] if game else {}
                picker_id = players[0]["id"]
                if game is not None:
                    picker_id = next(p["id"] for p in players if p["id"] != game["picker_id"])
                game = {
                    "picker_id": picker_id,
                    "secret": random.choice(TWENTY_WORDS),
                    "status": "asking",
                    "used": 0,
                    "log": [],
                    "winner_id": None,
                    "wins": wins,
                }
            elif action in ("ask", "answer", "guess"):
                if game is None:
                    raise ApiError("Start a game of 20 Questions first.", 409)
                if game["status"] in ("won", "lost"):
                    raise ApiError("This game is finished. Start a new one.", 409)
                if action == "ask":
                    if player["id"] == game["picker_id"]:
                        raise ApiError("You are the picker. Wait for the question.", 409)
                    if game["status"] != "asking":
                        raise ApiError("Answer the pending question first.", 409)
                    if game["used"] >= MAX_TWENTY_QUESTIONS:
                        raise ApiError("No questions left. Make a guess or start a new game.", 409)
                    text = clean_short_text(
                        data.get("text"), MAX_TWENTY_QUESTION_LEN,
                        "Write a yes or no question first.",
                        f"Please keep the question to {MAX_TWENTY_QUESTION_LEN} characters or fewer.",
                    )
                    game["log"].append({"who": player["id"], "text": text, "kind": "q"})
                    game["used"] += 1
                    game["status"] = "answering"
                elif action == "answer":
                    if game["status"] != "answering":
                        raise ApiError("There is no question to answer right now.", 409)
                    if player["id"] != game["picker_id"]:
                        raise ApiError("Only the picker can answer.", 409)
                    choice = data.get("text")
                    if choice not in TWENTY_ANSWERS:
                        raise ApiError("Pick Yes, No, or Kind of.")
                    game["log"].append({"who": player["id"], "text": choice, "kind": "a"})
                    if game["used"] >= MAX_TWENTY_QUESTIONS:
                        finish_twenty(game, "lost", game["picker_id"])
                    else:
                        game["status"] = "asking"
                else:
                    if game["status"] != "asking":
                        raise ApiError("Wait for the answer first.", 409)
                    if player["id"] == game["picker_id"]:
                        raise ApiError("You are the picker. It is your partner's turn to guess.", 409)
                    text = clean_short_text(
                        data.get("text"), MAX_TWENTY_GUESS_LEN,
                        "Type your guess first.",
                        f"Please keep the guess to {MAX_TWENTY_GUESS_LEN} characters or fewer.",
                    )
                    if answers_match(text, game["secret"]):
                        game["log"].append({"who": player["id"], "text": f"Guessed “{text}” — correct!", "kind": "win"})
                        finish_twenty(game, "won", player["id"])
                    else:
                        game["used"] += 1
                        game["log"].append({"who": player["id"], "text": f"Guessed “{text}” — no", "kind": "wrong"})
                        if game["used"] >= MAX_TWENTY_QUESTIONS:
                            finish_twenty(game, "lost", game["picker_id"])
                game["log"] = game["log"][-MAX_TWENTY_LOG:]
            else:
                raise ApiError("Please send a valid action.")
            conn.execute(
                "UPDATE rooms SET twenty = ?, updated_at = ? WHERE code = ?",
                (json.dumps(game, ensure_ascii=False), now_iso(), room["code"]),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/draw")
def draw_and_guess(room_code: str):
    data = body_json()
    action = data.get("action")
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            players = get_players(conn, room["code"])
            game = load_draw(room)
            if action == "start":
                if len(players) < MAX_PLAYERS:
                    raise ApiError("Your partner has not joined yet.", 409)
                if game is not None and game["status"] == "drawing":
                    raise ApiError("Finish this picture first.", 409)
                wins = game["wins"] if game else {}
                drawer_id = players[0]["id"]
                if game is not None:
                    drawer_id = next(p["id"] for p in players if p["id"] != game["drawer_id"])
                game = {
                    "drawer_id": drawer_id,
                    "word": random.choice(DRAW_WORDS),
                    "strokes": [],
                    "guesses": [],
                    "status": "drawing",
                    "winner_id": None,
                    "wins": wins,
                }
            elif action in ("stroke", "undo", "clear", "skip", "guess"):
                if game is None:
                    raise ApiError("Start a drawing game first.", 409)
                if game["status"] != "drawing":
                    raise ApiError("This picture is finished. Start a new one.", 409)
                if action in ("stroke", "undo", "clear", "skip") and player["id"] != game["drawer_id"]:
                    raise ApiError("Only the drawer can change the picture.", 409)
                if action == "guess" and player["id"] == game["drawer_id"]:
                    raise ApiError("You are the drawer. It is your partner's turn to guess.", 409)
                if action == "stroke":
                    raw = data.get("points")
                    if not isinstance(raw, list) or not raw:
                        raise ApiError("That stroke is empty.")
                    if len(raw) > MAX_DRAW_STROKE_POINTS:
                        raise ApiError("That stroke is too long.")
                    points = []
                    for point in raw:
                        if not (isinstance(point, (list, tuple)) and len(point) == 2):
                            raise ApiError("That stroke is not valid.")
                        try:
                            x, y = float(point[0]), float(point[1])
                        except (TypeError, ValueError):
                            raise ApiError("That stroke is not valid.")
                        if not (math.isfinite(x) and math.isfinite(y)):
                            raise ApiError("That stroke is not valid.")
                        points.append([
                            round(max(0.0, min(1000.0, x)), 1),
                            round(max(0.0, min(1000.0, y)), 1),
                        ])
                    total_points = sum(len(stroke) for stroke in game["strokes"])
                    if len(game["strokes"]) >= MAX_DRAW_STROKES or total_points + len(points) > MAX_DRAW_POINTS:
                        raise ApiError("The canvas is full. Clear it or start a new picture.", 409)
                    game["strokes"].append(points)
                elif action == "undo":
                    if game["strokes"]:
                        game["strokes"].pop()
                elif action == "clear":
                    game["strokes"] = []
                elif action == "skip":
                    game["word"] = random.choice(DRAW_WORDS)
                    game["strokes"] = []
                    game["guesses"] = []
                else:
                    text = clean_short_text(
                        data.get("text"), MAX_DRAW_GUESS_LEN,
                        "Type your guess first.",
                        f"Please keep the guess to {MAX_DRAW_GUESS_LEN} characters or fewer.",
                    )
                    if answers_match(text, game["word"]):
                        game["guesses"].append({"who": player["id"], "text": text, "ok": True})
                        game["status"] = "guessed"
                        game["winner_id"] = player["id"]
                        award_win(game["wins"], player["id"])
                    else:
                        game["guesses"].append({"who": player["id"], "text": text, "ok": False})
                    game["guesses"] = game["guesses"][-MAX_DRAW_GUESSES:]
            else:
                raise ApiError("Please send a valid action.")
            conn.execute(
                "UPDATE rooms SET draw = ?, updated_at = ? WHERE code = ?",
                (json.dumps(game, ensure_ascii=False), now_iso(), room["code"]),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/photo-puzzle")
def photo_puzzle(room_code: str):
    data = body_json()
    action = data.get("action")
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            stamp = now_iso()
            if action == "start":
                memory_id = str(data.get("memory_id") or "")
                row = conn.execute(
                    "SELECT * FROM memories WHERE id = ? AND room_code = ?", (memory_id, room["code"])
                ).fetchone()
                if row is None or not row["image"]:
                    raise ApiError("Pick a photo from your memory wall first.", 404)
                game = {
                    "memory_id": row["id"],
                    "size": PHOTO_PUZZLE_SIZE,
                    "order": scrambled_puzzle_order(),
                    "moves": 0,
                }
            elif action in ("swap", "new"):
                game = load_photo_puzzle(room)
                if not game:
                    raise ApiError("Pick a photo to start a puzzle first.", 409)
                row = conn.execute(
                    "SELECT image FROM memories WHERE id = ? AND room_code = ?",
                    (game["memory_id"], room["code"]),
                ).fetchone()
                if row is None or not row["image"]:
                    raise ApiError("That photo is no longer on your memory wall.", 409)
                if action == "new":
                    game = {
                        "memory_id": game["memory_id"],
                        "size": PHOTO_PUZZLE_SIZE,
                        "order": scrambled_puzzle_order(),
                        "moves": 0,
                    }
                else:
                    if game["solved"]:
                        raise ApiError("This puzzle is already complete. Shuffle it for a new one.", 409)
                    try:
                        first, second = int(data.get("a")), int(data.get("b"))
                    except (TypeError, ValueError):
                        raise ApiError("Please pick two pieces to swap.")
                    total = PHOTO_PUZZLE_SIZE * PHOTO_PUZZLE_SIZE
                    if not (0 <= first < total and 0 <= second < total) or first == second:
                        raise ApiError("Please pick two different pieces.")
                    order = game["order"]
                    order[first], order[second] = order[second], order[first]
                    game["order"] = order
                    game["moves"] = int(game.get("moves", 0)) + 1
                    game["solved"] = all(piece == index for index, piece in enumerate(order))
            else:
                raise ApiError("Please send a valid puzzle move.")
            conn.execute(
                "UPDATE rooms SET photo_puzzle = ?, updated_at = ? WHERE code = ?",
                (json.dumps(game), stamp, room["code"]),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/daily")
def answer_daily(room_code: str):
    data = body_json()
    text = clean_answer_text(data.get("text"))
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            day = next_room_day(room).isoformat()
            existing = conn.execute(
                "SELECT 1 FROM daily_answers WHERE room_code = ? AND day = ? AND player_id = ?",
                (room["code"], day, player["id"]),
            ).fetchone()
            if existing is not None:
                raise ApiError("You already answered today's question.", 409)
            conn.execute(
                "INSERT INTO daily_answers (room_code, day, player_id, answer_text, created_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (room["code"], day, player["id"], text, now_iso()),
            )
            conn.execute("UPDATE rooms SET updated_at = ? WHERE code = ?", (now_iso(), room["code"]))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state), 201


@app.post("/api/rooms/<room_code>/notes")
def add_note(room_code: str):
    data = body_json()
    text = clean_short_text(
        data.get("text"), MAX_NOTE_LEN,
        "Write a short note first.", f"Please keep the note to {MAX_NOTE_LEN} characters or fewer.",
    )
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            count = conn.execute(
                "SELECT COUNT(*) AS n FROM notes WHERE room_code = ?", (room["code"],)
            ).fetchone()["n"]
            if count >= MAX_NOTES:
                raise ApiError("The note wall is full. Remove a note to add a new one.", 409)
            conn.execute(
                "INSERT INTO notes (id, room_code, player_id, text, created_at) VALUES (?, ?, ?, ?, ?)",
                ("n_" + secrets.token_hex(6), room["code"], player["id"], text, now_iso()),
            )
            conn.execute("UPDATE rooms SET updated_at = ? WHERE code = ?", (now_iso(), room["code"]))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state), 201


@app.delete("/api/rooms/<room_code>/notes/<note_id>")
def delete_note(room_code: str, note_id: str):
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            row = conn.execute(
                "SELECT * FROM notes WHERE id = ? AND room_code = ?", (note_id, room["code"])
            ).fetchone()
            if row is None:
                raise ApiError("That note was already removed.", 404)
            if row["player_id"] != player["id"]:
                raise ApiError("You can only remove notes you wrote.", 403)
            conn.execute("DELETE FROM notes WHERE id = ?", (note_id,))
            conn.execute("UPDATE rooms SET updated_at = ? WHERE code = ?", (now_iso(), room["code"]))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/memories")
def add_memory(room_code: str):
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        saved_name = ""
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            raw_caption = request.form.get("caption", "")
            caption = ""
            if isinstance(raw_caption, str) and raw_caption.strip():
                caption = clean_short_text(
                    raw_caption, MAX_CAPTION_LEN,
                    "Write a caption first.",
                    f"Please keep the caption to {MAX_CAPTION_LEN} characters or fewer.",
                )
            upload = request.files.get("image")
            image_data = b""
            if upload is not None and upload.filename:
                image_data = upload.read(MAX_IMAGE_BYTES + 1)
                if len(image_data) > MAX_IMAGE_BYTES:
                    raise ApiError("That photo is too large. Please pick one under 3 MB.")
            if not caption and not image_data:
                raise ApiError("Add a photo or a caption first.")
            count = conn.execute(
                "SELECT COUNT(*) AS n FROM memories WHERE room_code = ?", (room["code"],)
            ).fetchone()["n"]
            if count >= MAX_MEMORIES:
                raise ApiError("The memory wall is full. Remove one to add another.", 409)
            if image_data:
                ext = detect_image_ext(image_data)
                if ext is None:
                    raise ApiError("Please add a JPG, PNG, GIF, or WebP photo.")
                saved_name = secrets.token_hex(12) + ext
                os.makedirs(UPLOAD_DIR, exist_ok=True)
                with open(os.path.join(UPLOAD_DIR, saved_name), "wb") as handle:
                    handle.write(image_data)
            conn.execute(
                "INSERT INTO memories (id, room_code, player_id, caption, image, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                ("m_" + secrets.token_hex(6), room["code"], player["id"], caption, saved_name, now_iso()),
            )
            conn.execute("UPDATE rooms SET updated_at = ? WHERE code = ?", (now_iso(), room["code"]))
            conn.commit()
        except Exception:
            conn.rollback()
            remove_upload(saved_name)
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state), 201


@app.delete("/api/rooms/<room_code>/memories/<memory_id>")
def delete_memory(room_code: str, memory_id: str):
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            row = conn.execute(
                "SELECT * FROM memories WHERE id = ? AND room_code = ?", (memory_id, room["code"])
            ).fetchone()
            if row is None:
                raise ApiError("That memory was already removed.", 404)
            if row["player_id"] != player["id"]:
                raise ApiError("You can only remove memories you added.", 403)
            conn.execute("DELETE FROM memories WHERE id = ?", (memory_id,))
            puzzle = load_photo_puzzle(room)
            if puzzle and puzzle["memory_id"] == memory_id:
                conn.execute("UPDATE rooms SET photo_puzzle = '' WHERE code = ?", (room["code"],))
            conn.execute("UPDATE rooms SET updated_at = ? WHERE code = ?", (now_iso(), room["code"]))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        remove_upload(row["image"])
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.get("/photos/<filename>")
def serve_photo(filename: str):
    if not PHOTO_NAME_RE.fullmatch(filename):
        abort(404)
    return send_from_directory(UPLOAD_DIR, filename, max_age=31536000)


@app.post("/api/rooms/<room_code>/meeting")
def set_meeting(room_code: str):
    data = body_json()
    raw_at = data.get("at")
    raw_label = data.get("label", "")
    if raw_label is None:
        raw_label = ""
    if not isinstance(raw_label, str):
        raise ApiError("Please use a short label for your countdown.")
    label = re.sub(r"\s+", " ", "".join(ch for ch in raw_label if ch.isprintable())).strip()
    if len(label) > MAX_LABEL_LEN:
        raise ApiError(f"Please keep the label to {MAX_LABEL_LEN} characters or fewer.")
    meeting_at = None
    if raw_at not in (None, ""):
        parsed = parse_iso(raw_at)
        if parsed is None:
            raise ApiError("Please pick a valid date and time.")
        meeting_at = iso(parsed)
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            conn.execute(
                "UPDATE rooms SET meeting_at = ?, meeting_label = ?, updated_at = ? WHERE code = ?",
                (meeting_at, label if meeting_at else "", now_iso(), room["code"]),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/start")
def start_game(room_code: str):
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            if room["status"] == "playing":
                conn.commit()
                return jsonify(build_state(conn, room["code"], player["id"]))
            if room["status"] != "lobby":
                raise ApiError("Start a new round from the results screen first.", 409)
            players = get_players(conn, room["code"])
            if len(players) < MAX_PLAYERS:
                raise ApiError("Your partner has not joined yet. Share the room code first.", 409)
            names = {p["id"]: p["name"] for p in players}
            custom = [
                {
                    "id": row["id"],
                    "text": row["text"],
                    "category": "custom",
                    "author_id": row["player_id"],
                    "author_name": names.get(row["player_id"], "Someone"),
                }
                for row in custom_questions_for(conn, room["code"])
            ]
            kind = room["game_kind"]
            if kind == "puzzles":
                pool = [dict(p) for p in PUZZLES]
            elif kind == "thisorthat":
                pool = [dict(t) for t in THIS_OR_THAT]
            elif kind == "knowme":
                pool = [dict(k) for k in KNOW_ME]
            elif kind == "finish":
                pool = [dict(line) for line in FINISH_LINES]
            else:
                pack = room["pack"]
                if pack == "mixed":
                    pool = [*BUILTIN, *custom]
                elif pack == "custom":
                    pool = custom
                else:
                    pool = [q for q in BUILTIN if q["category"] == pack]
                if not pool:
                    raise ApiError("Add at least one of your own questions first.", 400)
            size = min(int(room["question_count"]), len(pool))
            picked = [dict(q) for q in random.sample(pool, size)]
            scores = {p["id"]: 0 for p in players}
            conn.execute("DELETE FROM answers WHERE room_code = ?", (room["code"],))
            conn.execute(
                "UPDATE rooms SET status = 'playing', game_questions = ?, current_index = 0, "
                "round_state = 'answering', ready_next = '[]', scores = ?, updated_at = ? WHERE code = ?",
                (json.dumps(picked, ensure_ascii=False), json.dumps(scores), now_iso(), room["code"]),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/answer")
def submit_answer(room_code: str):
    data = body_json()
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            if room["status"] != "playing":
                raise ApiError("There is no question to answer right now.", 409)
            game = json_list(room["game_questions"])
            if not game:
                raise ApiError("There is no question to answer right now.", 409)
            if room["round_state"] != "answering":
                raise ApiError("This answer is already revealed.", 409)
            index = int(room["current_index"])
            item = game[min(index, len(game) - 1)]
            kind = room["game_kind"]
            raw = data.get("text")
            if kind == "thisorthat":
                if raw not in ("A", "B"):
                    raise ApiError("Please pick one of the two options.")
                text = raw
            elif kind == "puzzles":
                text = clean_short_text(
                    raw, MAX_PUZZLE_ANSWER_LEN,
                    "Type your answer first.",
                    f"Please keep your answer to {MAX_PUZZLE_ANSWER_LEN} characters or fewer.",
                )
            else:
                text = clean_answer_text(raw)
            existing = conn.execute(
                "SELECT 1 FROM answers WHERE room_code = ? AND round_index = ? AND player_id = ?",
                (room["code"], index, player["id"]),
            ).fetchone()
            if existing is not None:
                raise ApiError("You already locked in an answer for this question.", 409)
            conn.execute(
                "INSERT INTO answers (room_code, round_index, player_id, answer_text, submitted_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (room["code"], index, player["id"], text, now_iso()),
            )
            scores = json_dict(room["scores"])
            gained = 10 if kind in ("questions", "knowme", "finish") else 0
            if kind == "puzzles" and check_puzzle(item, text):
                gained += 10
            scores[player["id"]] = int(scores.get(player["id"], 0) or 0) + gained
            answered_rows = conn.execute(
                "SELECT * FROM answers WHERE room_code = ? AND round_index = ?",
                (room["code"], index),
            ).fetchall()
            revealed = len(answered_rows) >= MAX_PLAYERS
            if revealed and kind == "thisorthat":
                picks = {row["answer_text"] for row in answered_rows}
                if len(picks) == 1:
                    for row in answered_rows:
                        pid = row["player_id"]
                        scores[pid] = int(scores.get(pid, 0) or 0) + 10
            if revealed and kind == "knowme":
                players = get_players(conn, room["code"])
                subject_id = knowme_subject(players, index)
                if subject_id:
                    rows_by_player = {row["player_id"]: row for row in answered_rows}
                    subject_row = rows_by_player.get(subject_id)
                    guesser_id = next((p["id"] for p in players if p["id"] != subject_id), None)
                    guesser_row = rows_by_player.get(guesser_id) if guesser_id else None
                    if (
                        subject_row and guesser_row
                        and answers_match(guesser_row["answer_text"], subject_row["answer_text"])
                    ):
                        scores[guesser_id] = int(scores.get(guesser_id, 0) or 0) + 10
            conn.execute(
                "UPDATE rooms SET scores = ?, round_state = ?, ready_next = ?, updated_at = ? WHERE code = ?",
                (
                    json.dumps(scores),
                    "revealed" if revealed else "answering",
                    "[]",
                    now_iso(),
                    room["code"],
                ),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/heart")
def toggle_heart(room_code: str):
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            if room["status"] != "playing" or room["round_state"] != "revealed":
                raise ApiError("Hearts can be sent after you both reveal your answers.", 409)
            if room["game_kind"] not in ("questions", "finish"):
                raise ApiError("Hearts are only for question night and Finish the line.", 409)
            partner = next(
                (p for p in get_players(conn, room["code"]) if p["id"] != player["id"]), None
            )
            if partner is None:
                raise ApiError("Your partner is not in the room yet.", 409)
            index = int(room["current_index"])
            target = conn.execute(
                "SELECT * FROM answers WHERE room_code = ? AND round_index = ? AND player_id = ?",
                (room["code"], index, partner["id"]),
            ).fetchone()
            if target is None:
                raise ApiError("That answer is not ready yet.", 409)
            new_value = 0 if target["hearted"] else 1
            scores = json_dict(room["scores"])
            delta = 5 if new_value else -5
            scores[partner["id"]] = max(0, int(scores.get(partner["id"], 0) or 0) + delta)
            conn.execute(
                "UPDATE answers SET hearted = ?, hearted_at = ? WHERE room_code = ? AND round_index = ? AND player_id = ?",
                (new_value, now_iso() if new_value else None, room["code"], index, partner["id"]),
            )
            conn.execute(
                "UPDATE rooms SET scores = ?, updated_at = ? WHERE code = ?",
                (json.dumps(scores), now_iso(), room["code"]),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


def next_room_day(room: sqlite3.Row) -> dt.date:
    try:
        return dt.datetime.now(ZoneInfo(room["timezone"])).date()
    except (ZoneInfoNotFoundError, ValueError, KeyError):
        return dt.datetime.now(dt.timezone.utc).date()


def updated_streak(room: sqlite3.Row, today: dt.date) -> tuple[int, str]:
    last = None
    if room["last_game_date"]:
        try:
            last = dt.date.fromisoformat(room["last_game_date"])
        except ValueError:
            last = None
    current = int(room["streak"])
    if last == today:
        return max(1, current), today.isoformat()
    if last == today - dt.timedelta(days=1):
        return current + 1, today.isoformat()
    return 1, today.isoformat()


@app.post("/api/rooms/<room_code>/next")
def next_question(room_code: str):
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            if room["status"] != "playing" or room["round_state"] != "revealed":
                raise ApiError("There is nothing to move on to right now.", 409)
            players = get_players(conn, room["code"])
            ready = json_list(room["ready_next"])
            if player["id"] not in ready:
                ready.append(player["id"])
            all_ready = len(players) >= MAX_PLAYERS and all(p["id"] in ready for p in players)
            stamp = now_iso()
            if not all_ready:
                conn.execute(
                    "UPDATE rooms SET ready_next = ?, updated_at = ? WHERE code = ?",
                    (json.dumps(ready), stamp, room["code"]),
                )
            else:
                game = json_list(room["game_questions"])
                index = int(room["current_index"])
                if index + 1 >= len(game):
                    today = next_room_day(room)
                    streak, last_date = updated_streak(room, today)
                    conn.execute(
                        "UPDATE rooms SET status = 'finished', ready_next = '[]', streak = ?, "
                        "last_game_date = ?, total_games = total_games + 1, updated_at = ? WHERE code = ?",
                        (streak, last_date, stamp, room["code"]),
                    )
                else:
                    conn.execute(
                        "UPDATE rooms SET current_index = ?, round_state = 'answering', "
                        "ready_next = '[]', updated_at = ? WHERE code = ?",
                        (index + 1, stamp, room["code"]),
                    )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/rematch")
def rematch(room_code: str):
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            if room["status"] == "lobby":
                conn.commit()
                return jsonify(build_state(conn, room["code"], player["id"]))
            if room["status"] != "finished":
                raise ApiError("Finish this round before starting another one.", 409)
            conn.execute("DELETE FROM answers WHERE room_code = ?", (room["code"],))
            conn.execute(
                "UPDATE rooms SET status = 'lobby', game_questions = '[]', current_index = 0, "
                "round_state = 'answering', ready_next = '[]', scores = '{}', updated_at = ? WHERE code = ?",
                (now_iso(), room["code"]),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        state = build_state(conn, room["code"], player["id"])
    return jsonify(state)


@app.post("/api/rooms/<room_code>/close")
def close_room(room_code: str):
    with closing(connect()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            room = get_room(conn, room_code)
            player = auth_player(conn, room, require_token())
            if room["host_id"] != player["id"]:
                raise ApiError("Only the person who created this room can close it.", 403)
            files = [
                row["image"]
                for row in conn.execute(
                    "SELECT image FROM memories WHERE room_code = ? AND image != ''", (room["code"],)
                ).fetchall()
            ]
            conn.execute("DELETE FROM rooms WHERE code = ?", (room["code"],))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        for name in files:
            remove_upload(name)
    return jsonify({"closed": True})


init_db()
try:
    cleanup_expired_rooms()
except sqlite3.Error:
    pass


def configured_port() -> int:
    raw = (os.environ.get("PORT") or "").strip()
    try:
        port = int(raw)
        if 1 <= port <= 65535:
            return port
    except ValueError:
        pass
    return 5080


if __name__ == "__main__":
    host = (os.environ.get("HOST") or "127.0.0.1").strip() or "127.0.0.1"
    port = configured_port()
    print(f"It Starts With Us is running at http://{host}:{port}", flush=True)
    app.run(host=host, port=port, threaded=True, use_reloader=False)
