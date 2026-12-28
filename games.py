"""Extra game content for It Starts With Us: Puzzle night and This or That."""

import re

PUZZLES = [
    # Word scrambles
    {"id": "pz_scramble_01", "kind": "puzzle", "type": "scramble", "text": "Unscramble these letters", "display": "E L O V", "clue": "A warm feeling between two people.", "answer": "LOVE", "aliases": []},
    {"id": "pz_scramble_02", "kind": "puzzle", "type": "scramble", "text": "Unscramble these letters", "display": "T A E D", "clue": "A special outing for two.", "answer": "DATE", "aliases": []},
    {"id": "pz_scramble_03", "kind": "puzzle", "type": "scramble", "text": "Unscramble these letters", "display": "E M I L S", "clue": "It shows on your face when you are happy.", "answer": "SMILE", "aliases": []},
    {"id": "pz_scramble_04", "kind": "puzzle", "type": "scramble", "text": "Unscramble these letters", "display": "T R A E H", "clue": "It beats a little faster when they text you.", "answer": "HEART", "aliases": []},
    {"id": "pz_scramble_05", "kind": "puzzle", "type": "scramble", "text": "Unscramble these letters", "display": "G U H", "clue": "A squeeze that says: I missed you.", "answer": "HUG", "aliases": []},
    {"id": "pz_scramble_06", "kind": "puzzle", "type": "scramble", "text": "Unscramble these letters", "display": "E S S I K", "clue": "A small sign of affection.", "answer": "KISS", "aliases": []},
    {"id": "pz_scramble_07", "kind": "puzzle", "type": "scramble", "text": "Unscramble these letters", "display": "W O B N I R A", "clue": "It appears after the rain.", "answer": "RAINBOW", "aliases": []},
    {"id": "pz_scramble_08", "kind": "puzzle", "type": "scramble", "text": "Unscramble these letters", "display": "R E V E R O F", "clue": "How long you will stay together.", "answer": "FOREVER", "aliases": []},
    {"id": "pz_scramble_09", "kind": "puzzle", "type": "scramble", "text": "Unscramble these letters", "display": "T E S S U N", "clue": "The sky's goodnight show.", "answer": "SUNSET", "aliases": []},
    # Riddles
    {"id": "pz_riddle_01", "kind": "puzzle", "type": "riddle", "text": "Solve the riddle", "display": "What has keys but can't open locks?", "clue": "It has 88 of them.", "answer": "PIANO", "aliases": []},
    {"id": "pz_riddle_02", "kind": "puzzle", "type": "riddle", "text": "Solve the riddle", "display": "What gets wetter the more it dries?", "clue": "You use it after a shower.", "answer": "TOWEL", "aliases": []},
    {"id": "pz_riddle_03", "kind": "puzzle", "type": "riddle", "text": "Solve the riddle", "display": "What has many teeth but never bites?", "clue": "It fixes your hair.", "answer": "COMB", "aliases": []},
    {"id": "pz_riddle_04", "kind": "puzzle", "type": "riddle", "text": "Solve the riddle", "display": "The more you take, the more you leave behind. What are they?", "clue": "Made by your feet.", "answer": "FOOTSTEPS", "aliases": ["footprints", "steps"]},
    {"id": "pz_riddle_05", "kind": "puzzle", "type": "riddle", "text": "Solve the riddle", "display": "What goes up but never comes down?", "clue": "It grows every birthday.", "answer": "AGE", "aliases": []},
    {"id": "pz_riddle_06", "kind": "puzzle", "type": "riddle", "text": "Solve the riddle", "display": "What can travel around the world while staying in a corner?", "clue": "It goes on an envelope.", "answer": "STAMP", "aliases": []},
    {"id": "pz_riddle_07", "kind": "puzzle", "type": "riddle", "text": "Solve the riddle", "display": "I'm full of holes yet I hold water. What am I?", "clue": "It lives by the sink.", "answer": "SPONGE", "aliases": []},
    {"id": "pz_riddle_08", "kind": "puzzle", "type": "riddle", "text": "Solve the riddle", "display": "What invention lets you look right through a wall?", "clue": "You look out of it every day.", "answer": "WINDOW", "aliases": []},
    # Emoji films
    {"id": "pz_emoji_01", "kind": "puzzle", "type": "emoji", "text": "Guess the film from the emoji", "display": "🦁👑", "clue": "A Disney classic about a young king.", "answer": "THE LION KING", "aliases": ["lion king"]},
    {"id": "pz_emoji_02", "kind": "puzzle", "type": "emoji", "text": "Guess the film from the emoji", "display": "🚢🧊💔", "clue": "A famous ship and a sad love story.", "answer": "TITANIC", "aliases": []},
    {"id": "pz_emoji_03", "kind": "puzzle", "type": "emoji", "text": "Guess the film from the emoji", "display": "🕷️👨🕸️", "clue": "A superhero who swings between buildings.", "answer": "SPIDER-MAN", "aliases": ["spiderman", "spider man"]},
    {"id": "pz_emoji_04", "kind": "puzzle", "type": "emoji", "text": "Guess the film from the emoji", "display": "🦖🏞️", "clue": "Dinosaurs in a park that went wrong.", "answer": "JURASSIC PARK", "aliases": []},
    {"id": "pz_emoji_05", "kind": "puzzle", "type": "emoji", "text": "Guess the film from the emoji", "display": "🐠🔍", "clue": "A little fish gets lost in the ocean.", "answer": "FINDING NEMO", "aliases": ["nemo"]},
    # Number puzzles
    {"id": "pz_number_01", "kind": "puzzle", "type": "number", "text": "Number puzzle", "display": "Add 7 to me and you get 20. What number am I?", "clue": "", "answer": "13", "aliases": ["thirteen"]},
    {"id": "pz_number_02", "kind": "puzzle", "type": "number", "text": "Number puzzle", "display": "I am the number of days in two weeks. What am I?", "clue": "", "answer": "14", "aliases": ["fourteen"]},
    {"id": "pz_number_03", "kind": "puzzle", "type": "number", "text": "Number puzzle", "display": "Double me, then add 4, and you get 10. What am I?", "clue": "", "answer": "3", "aliases": ["three"]},
    {"id": "pz_number_04", "kind": "puzzle", "type": "number", "text": "Number puzzle", "display": "A pair of dice have this many sides in total. What number is it?", "clue": "", "answer": "12", "aliases": ["twelve"]},
]

THIS_OR_THAT = [
    {"id": "tt_01", "kind": "thisorthat", "text": "Which one is more you?", "a": "Beach day", "b": "Mountain trip"},
    {"id": "tt_02", "kind": "thisorthat", "text": "Which one is more you?", "a": "Morning person", "b": "Night owl"},
    {"id": "tt_03", "kind": "thisorthat", "text": "Which one is more you?", "a": "Cooking at home", "b": "Eating out"},
    {"id": "tt_04", "kind": "thisorthat", "text": "Which one is more you?", "a": "Coffee", "b": "Tea"},
    {"id": "tt_05", "kind": "thisorthat", "text": "Which one is more you?", "a": "Text all day", "b": "One long call"},
    {"id": "tt_06", "kind": "thisorthat", "text": "Which one is more you?", "a": "Movie night in", "b": "Dancing out"},
    {"id": "tt_07", "kind": "thisorthat", "text": "Which one is more you?", "a": "Plan every detail", "b": "Go with the flow"},
    {"id": "tt_08", "kind": "thisorthat", "text": "Which one is more you?", "a": "Dogs", "b": "Cats"},
    {"id": "tt_09", "kind": "thisorthat", "text": "Which one is more you?", "a": "Sweet breakfast", "b": "Savory breakfast"},
    {"id": "tt_10", "kind": "thisorthat", "text": "Which one is more you?", "a": "Summer", "b": "Winter"},
    {"id": "tt_11", "kind": "thisorthat", "text": "Which one is more you?", "a": "A good book", "b": "A good podcast"},
    {"id": "tt_12", "kind": "thisorthat", "text": "Which one is more you?", "a": "Window seat", "b": "Aisle seat"},
    {"id": "tt_13", "kind": "thisorthat", "text": "Which one is more you?", "a": "Sing in the car", "b": "Quiet ride"},
    {"id": "tt_14", "kind": "thisorthat", "text": "Which one is more you?", "a": "Sunrise", "b": "Sunset"},
    {"id": "tt_15", "kind": "thisorthat", "text": "Which one is more you?", "a": "Pancakes", "b": "Waffles"},
    {"id": "tt_16", "kind": "thisorthat", "text": "Which one is more you?", "a": "City lights", "b": "Starry sky"},
    {"id": "tt_17", "kind": "thisorthat", "text": "Which one is more you?", "a": "Socks on", "b": "Barefoot"},
    {"id": "tt_18", "kind": "thisorthat", "text": "Which one is more you?", "a": "Big party", "b": "Cozy night in"},
]


KNOW_ME = [
    {"id": "km_01", "kind": "knowme", "text": "What is my favorite comfort food?"},
    {"id": "km_02", "kind": "knowme", "text": "What is the first thing I do when I wake up?"},
    {"id": "km_03", "kind": "knowme", "text": "What is my dream travel place?"},
    {"id": "km_04", "kind": "knowme", "text": "What is my go-to late-night snack?"},
    {"id": "km_05", "kind": "knowme", "text": "What is a song that always lifts my mood?"},
    {"id": "km_06", "kind": "knowme", "text": "What is my biggest pet peeve?"},
    {"id": "km_07", "kind": "knowme", "text": "What is the talent I wish I had?"},
    {"id": "km_08", "kind": "knowme", "text": "What is my favorite way to spend a rainy day?"},
    {"id": "km_09", "kind": "knowme", "text": "What is something I am secretly proud of?"},
    {"id": "km_10", "kind": "knowme", "text": "What is my favorite flower or plant?"},
    {"id": "km_11", "kind": "knowme", "text": "What is the drink I always order?"},
    {"id": "km_12", "kind": "knowme", "text": "What is the movie I can watch again and again?"},
    {"id": "km_13", "kind": "knowme", "text": "What is my favorite season?"},
    {"id": "km_14", "kind": "knowme", "text": "What animal would I love to have as a pet?"},
    {"id": "km_15", "kind": "knowme", "text": "What color do I wear the most?"},
    {"id": "km_16", "kind": "knowme", "text": "What is something small that instantly annoys me?"},
    {"id": "km_17", "kind": "knowme", "text": "What is my favorite dessert?"},
    {"id": "km_18", "kind": "knowme", "text": "What sport or exercise would I pick?"},
    {"id": "km_19", "kind": "knowme", "text": "What is the app I open the most?"},
    {"id": "km_20", "kind": "knowme", "text": "What is my idea of a perfect Sunday?"},
    {"id": "km_21", "kind": "knowme", "text": "What is a gift I would love to get?"},
    {"id": "km_22", "kind": "knowme", "text": "What is my favorite time of day?"},
    {"id": "km_23", "kind": "knowme", "text": "What is something I could talk about for hours?"},
    {"id": "km_24", "kind": "knowme", "text": "What ice cream flavor do I always pick?"},
    {"id": "km_25", "kind": "knowme", "text": "What city would I love to live in?"},
    {"id": "km_26", "kind": "knowme", "text": "Who is my favorite fictional character?"},
    {"id": "km_27", "kind": "knowme", "text": "What is the thing I always forget to bring?"},
    {"id": "km_28", "kind": "knowme", "text": "What is the superpower I would choose?"},
    {"id": "km_29", "kind": "knowme", "text": "What is something I want to learn this year?"},
    {"id": "km_30", "kind": "knowme", "text": "What is my favorite meal you make or would make for me?"},
]

TRUTHS = [
    "What is the first thing you thought when you saw my photo?",
    "What is a small habit of mine that you find cute?",
    "Which of my messages do you re-read the most?",
    "What is one thing you want us to do more often?",
    "What is a compliment you have wanted to give me but felt shy about?",
    "What is the moment you felt most proud of me?",
    "What is a tiny thing I do that makes you feel loved?",
    "What is a secret wish you have for us?",
    "What is a song that reminds you of us, and why?",
    "What is one thing you would change about our next date?",
    "What is the nicest thing someone has said about us?",
    "What is a fear you have about us that you want to share?",
    "What is something you want to know more about me?",
    "What is a promise you want me to keep?",
    "What is the last thing that made you smile today?",
    "What would you do if you could teleport to me for one hour?",
    "What is a memory of us that always makes you laugh?",
    "What is something you are looking forward to with me?",
]

DARES = [
    "Send me a selfie right now, no filter.",
    "Say “I miss you” in the silliest voice you can.",
    "Send a voice note singing your favorite line from a love song.",
    "Describe me in three words and send it without explaining.",
    "Change my chat name to something sweet for the rest of the night.",
    "Send me the last photo you took.",
    "Tell me a joke and wait for my laugh.",
    "Type a short poem about me in one minute.",
    "Send one emoji that shows how you feel right now, then explain it.",
    "Show me your favorite thing in your room on camera.",
    "Do your best impression of me.",
    "Send me a message using only emojis. I have to guess what it means.",
    "Give me a compliment about my smile in at least five words.",
    "Make up a nickname for us and use it tonight.",
    "Send me three songs that describe your mood.",
    "Share the last thing you searched for on your phone.",
    "Do a ten-second happy dance on camera.",
    "Tell me your favorite memory of us in one sentence.",
]

TWENTY_WORDS = [
    "Elephant", "Penguin", "Dolphin", "Giraffe", "Butterfly", "Octopus", "Kangaroo", "Hedgehog", "Owl", "Whale",
    "Pizza", "Chocolate", "Strawberry", "Popcorn", "Pancakes", "Spaghetti", "Ice cream", "Sandwich", "Watermelon", "Coffee",
    "Eiffel Tower", "Pyramids", "Lighthouse", "Castle", "Beach", "Volcano", "Rainbow", "Snowman", "Thunderstorm", "Desert",
    "Guitar", "Piano", "Camera", "Umbrella", "Bicycle", "Airplane", "Rocket", "Robot", "Balloon", "Mirror",
    "Pillow", "Toothbrush", "Sunglasses", "Backpack", "Candle", "Fireworks", "Treasure map", "Roller coaster", "Mermaid", "Unicorn",
    "Dinosaur", "Pirate ship", "Christmas tree", "Alarm clock", "Coffee mug", "Headphones", "Submarine", "Hot air balloon", "Windmill", "Treehouse",
    "Bookstore", "Swimming pool",
]

DRAW_WORDS = [
    "Cat", "Dog", "House", "Sun", "Moon", "Star", "Tree", "Flower", "Heart", "Cloud",
    "Snowman", "Boat", "Car", "Airplane", "Rocket", "Balloon", "Cake", "Pizza", "Ice cream", "Coffee cup",
    "Umbrella", "Hat", "Glasses", "Phone", "Key", "Book", "Pencil", "Clock", "Lamp", "Chair",
    "Bed", "Door", "Window", "Ladder", "Bridge", "Mountain", "Beach", "Island", "Fish", "Bird",
    "Butterfly", "Bee", "Spider", "Elephant", "Giraffe", "Penguin", "Whale", "Turtle", "Snake", "Crab",
    "Octopus", "Mushroom", "Cactus", "Rainbow", "Fire", "Crown", "Guitar", "Drum", "Football", "Bicycle",
    "Train", "Bus", "Anchor", "Compass", "Map", "Gift", "Ring", "Candle", "Ghost", "Robot",
    "Castle", "Tent", "Campfire", "Lighthouse", "Smile", "Apple", "Banana", "Strawberry", "Carrot", "Teacup",
    "Kite", "Swing", "Snowflake", "Starfish", "Jellyfish", "Toothbrush", "Backpack", "Sunglasses", "Headphones", "Camera",
]


FINISH_LINES = [
    {"id": "fl_01", "kind": "question", "category": "finish", "text": "The first thing I noticed about you was ___."},
    {"id": "fl_02", "kind": "question", "category": "finish", "text": "The fastest way to make me smile is ___."},
    {"id": "fl_03", "kind": "question", "category": "finish", "text": "If we won a trip for two tomorrow, I would pack ___ first."},
    {"id": "fl_04", "kind": "question", "category": "finish", "text": "The weirdest thing I would do for you is ___."},
    {"id": "fl_05", "kind": "question", "category": "finish", "text": "Our couple superpower should be ___."},
    {"id": "fl_06", "kind": "question", "category": "finish", "text": "A movie about us would be called ___."},
    {"id": "fl_07", "kind": "question", "category": "finish", "text": "If we got a pet together, its name would be ___."},
    {"id": "fl_08", "kind": "question", "category": "finish", "text": "The silliest thing I love about you is ___."},
    {"id": "fl_09", "kind": "question", "category": "finish", "text": "The first thing I would do if I could teleport to you right now is ___."},
    {"id": "fl_10", "kind": "question", "category": "finish", "text": "The most romantic thing we could do with ten dollars is ___."},
    {"id": "fl_11", "kind": "question", "category": "finish", "text": "The biggest trouble we would get into together is ___."},
    {"id": "fl_12", "kind": "question", "category": "finish", "text": "A new holiday just for us would be called ___, and we would celebrate it by ___."},
    {"id": "fl_13", "kind": "question", "category": "finish", "text": "The thing I want to do to you when no one is watching is ___."},
    {"id": "fl_14", "kind": "question", "category": "finish", "text": "If I had to describe your kiss in three words, they would be ___."},
    {"id": "fl_15", "kind": "question", "category": "finish", "text": "One thing I would love to wake up to with you is ___."},
    {"id": "fl_16", "kind": "question", "category": "finish", "text": "The cheesiest line that would totally work on me is ___."},
    {"id": "fl_17", "kind": "question", "category": "finish", "text": "If our love story were a fairy tale, the title would be ___."},
    {"id": "fl_18", "kind": "question", "category": "finish", "text": "The worst gift I could ever give you is ___."},
    {"id": "fl_19", "kind": "question", "category": "finish", "text": "The best surprise I could plan for you is ___."},
    {"id": "fl_20", "kind": "question", "category": "finish", "text": "If we could only eat one meal together forever, I would pick ___."},
    {"id": "fl_21", "kind": "question", "category": "finish", "text": "My favorite sound in the world is ___."},
    {"id": "fl_22", "kind": "question", "category": "finish", "text": "A rule for our relationship that should never change is ___."},
    {"id": "fl_23", "kind": "question", "category": "finish", "text": "The funniest thing that has happened to us is ___."},
    {"id": "fl_24", "kind": "question", "category": "finish", "text": "If someone looked through our chats, the most “us” thing they would find is ___."},
    {"id": "fl_25", "kind": "question", "category": "finish", "text": "Something I want to whisper to you tonight is ___."},
    {"id": "fl_26", "kind": "question", "category": "finish", "text": "The one thing I would grab if our house caught fire is ___ (after you, of course)."},
    {"id": "fl_27", "kind": "question", "category": "finish", "text": "The place I would most like to kiss you right now is ___."},
    {"id": "fl_28", "kind": "question", "category": "finish", "text": "If you opened my phone right now, the most “us” thing on it would be ___."},
    {"id": "fl_29", "kind": "question", "category": "finish", "text": "If I could steal one thing from your place, it would be ___."},
    {"id": "fl_30", "kind": "question", "category": "finish", "text": "The best part of a long call with you is ___."},
]


def answers_match(guess: str, truth: str) -> bool:
    def plain(text: str) -> str:
        words = re.sub(r"[^a-z0-9\s]", " ", (text or "").lower()).split()
        while words and words[0] in ("a", "an", "the", "to", "my"):
            words.pop(0)
        return "".join(words)

    left, right = plain(guess), plain(truth)
    return bool(left and right and left == right)


def normalize_guess(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (text or "").lower())


def check_puzzle(item: dict, guess: str) -> bool:
    plain = normalize_guess(guess)
    if not plain:
        return False
    answers = [item.get("answer", ""), *(item.get("aliases") or [])]
    return any(plain == normalize_guess(answer) for answer in answers)
