from collections import Counter
from math import log

from .tokenizer import tokenize
from .training_data import INTENT_EXAMPLES


class IntentClassifier:
    def __init__(self, examples: dict[str, list[str]] = INTENT_EXAMPLES) -> None:
        self.counts = {
            intent: Counter(word for text in texts for word in tokenize(text))
            for intent, texts in examples.items()
        }
        self.vocabulary = set().union(*self.counts.values())

    def predict(self, text: str) -> str | None:
        tokens = tokenize(text)
        words = [word for word in tokens if word in self.vocabulary]
        if not words or len(words) / len(tokens) < 0.5:
            return None
        return max(self.counts, key=lambda intent: self._score(intent, words))

    def _score(self, intent: str, words: list[str]) -> float:
        counts = self.counts[intent]
        total = sum(counts.values()) + len(self.vocabulary)
        return sum(log((counts[word] + 1) / total) for word in words)