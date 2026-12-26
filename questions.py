"""Built-in question packs for It Starts With Us."""

CATEGORY_META = {
    "deep": {"label": "Deep talks"},
    "playful": {"label": "Playful & silly"},
    "memories": {"label": "Our memories"},
    "future": {"label": "Dreams ahead"},
    "littlethings": {"label": "Little things I love"},
    "adventures": {"label": "Dates & adventures"},
    "custom": {"label": "Our own"},
    "puzzle": {"label": "Puzzle"},
    "thisorthat": {"label": "This or That"},
    "knowme": {"label": "Know me"},
}

_QUESTIONS = {
    "deep": [
        "What is something small I do that makes you feel close, even from far away?",
        "When do you miss me the most during your day?",
        "What is one worry you have about us being apart that you would like to talk about more?",
        "What makes you feel most safe and understood when we talk?",
        "What is something you have learned about yourself since we started dating?",
        "Which part of your day do you wish I could see for myself?",
        "What is a promise you want us to keep as a couple?",
        "When you feel overwhelmed, what kind of support from me helps the most?",
        "What is one thing you would like me to understand better about your life right now?",
        "What does a really good ordinary day together look like to you?",
        "What is a moment lately when you felt proud of us?",
        "What is something you have never told me that you would like to share tonight?",
    ],
    "playful": [
        "If we could teleport to each other for just ten minutes, what would we do?",
        "What is the silliest thing you have ever wanted to buy for me?",
        "If our relationship were a movie, what would its title be?",
        "What is a tiny habit of mine that always makes you smile?",
        "If we adopted a pet together tomorrow, what would we name it and why?",
        "What is the most ridiculous argument we would have if we shared a kitchen?",
        "If I won a small prize and had to share it with you, what should it be?",
        "What emoji describes your mood right now, and why?",
        "If you could give me one superpower for our next video call, what would it be?",
        "What is a food you would happily eat every day if I cooked it for you?",
        "What is the cheesiest line you would use to flirt with me if we just met?",
        "If we started a two-person band, what would we be called and what instrument would you play?",
    ],
    "memories": [
        "What is your favorite memory of one of our early conversations?",
        "What was the first moment you thought, 'I really like this person'?",
        "What is a funny moment we still laugh about?",
        "What is a photo of us, or a moment we shared, that you would keep forever?",
        "When did you first realize we could make long distance work?",
        "What is something I did for you that you have never forgotten?",
        "What is the best surprise we have ever planned for each other?",
        "What was our most memorable goodbye or reunion?",
        "What is a song, show, or inside joke that instantly reminds you of us?",
        "What is a small moment from a call that you still think about?",
        "What did you think of me before we first spoke, and how has that changed?",
        "If we made a scrapbook of us, what would be on the first page?",
    ],
    "future": [
        "Where should we go on our next trip together, and what is the first thing we would do?",
        "What is one thing you want us to try together this year?",
        "What does our ideal slow Sunday look like once we are in the same place?",
        "What is a dream you have that you would like me to be part of?",
        "What is a small routine you want us to have when we live closer?",
        "If we planned a surprise date for each other, what would yours look like?",
        "What is a goal we could cheer each other toward in the next six months?",
        "Where would you want to wake up together on a special morning?",
        "What is one skill you would love us to learn as a team?",
        "What would make our next reunion feel really special?",
        "What is something you look forward to about growing older with me?",
        "If we could make one tradition just for us, what would it be?",
    ],
    "littlethings": [
        "What is something small I do that you find adorable?",
        "What is your favorite sound I make?",
        "What is a tiny thing I said that stayed with you?",
        "What part of my voice or laugh do you like the most?",
        "What is a small habit of mine you would miss the most?",
        "What is something I wear that you secretly love?",
        "What is the cutest thing I do without noticing?",
        "What is a little thing I do that makes you feel cared for?",
        "What is a smell or food that reminds you of me?",
        "What is something I love that you now love too?",
        "What is a small thing you noticed about me the first time we met?",
        "What is one tiny thing I could do more of that would make your day better?",
    ],
    "adventures": [
        "What is a fun date we could do over video call this week?",
        "What is a place you want us to explore together first?",
        "What is a hobby you would like us to try as a pair?",
        "What is the most adventurous thing you would do with me?",
        "What is a food we should cook together for the first time?",
        "What is a road trip you would love us to take?",
        "What is a concert, show, or event you want us to see together?",
        "What is a seasonal tradition you want us to start?",
        "What is a day trip we could plan near either of us?",
        "What is a game or sport you would love to play with me?",
        "What is a surprise date you would love to receive?",
        "What is one thing on your bucket list we can tick off together?",
    ],
}

BUILTIN = [
    {"id": f"{category}_{index:02d}", "text": text, "category": category}
    for category, texts in _QUESTIONS.items()
    for index, text in enumerate(texts, start=1)
]

BUILTIN_COUNTS = {category: len(texts) for category, texts in _QUESTIONS.items()}
PACK_KEYS = ("mixed", "deep", "playful", "memories", "future", "littlethings", "adventures", "custom")
