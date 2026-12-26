"""Practice agents used only by demo mode. No API keys, no internet, no real research."""
import time


class DemoAgent:
    def __init__(self, text):
        self.text = text

    def invoke(self, _):
        time.sleep(2)
        return {"messages": [self.text]}


class DemoChain:
    def __init__(self, text):
        self.text = text

    def stream(self, _):
        for word in self.text.split(" "):
            time.sleep(0.04)
            yield word + " "

    def invoke(self, inputs):
        return "".join(self.stream(inputs))


def build_search_agent():
    return DemoAgent("**Demo data.** Example links: https://example.com/article and https://example.org/study")


def build_reader_agent():
    return DemoAgent("**Demo data.** This stands in for the text scraped from a web page.")


writer_chain = DemoChain(
    "## Demo report\n\nThis is **sample text**, not real research. It shows how your report will appear "
    "while the Writer agent types it.\n\n## Key points\n\n- The four agents run in order\n- The report streams live\n"
    "- History, export and charts all work\n\n## Next step\n\nStart the app without demo mode to use your own agents."
)
critic_chain = DemoChain("Score: 8/10\n\n**Demo review.** Your Critic agent's feedback will appear here.")
