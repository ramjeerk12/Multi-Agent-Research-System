"""The website's pipeline. It uses your agents.py and tools.py and does not change any of your files."""
import re
import time

import agents


class PipelineCancelled(Exception):
    """Raised when the user presses Stop."""


def to_text(value) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    if hasattr(value, "content"):
        return to_text(value.content)
    if isinstance(value, list):
        return "".join(v if isinstance(v, str) else v.get("text", "") if isinstance(v, dict) else to_text(v) for v in value)
    if isinstance(value, dict):
        for key in ("text", "output", "report", "feedback", "content"):
            if key in value:
                return to_text(value[key])
    return str(value)


def find_urls(text) -> list:
    urls = []
    for url in re.findall(r"https?://[^\s\"'<>\]\[()]+", text):
        url = url.rstrip(".,;:!?*`\\")
        if url not in urls:
            urls.append(url)
    return urls


def with_retry(action, attempts=4):
    """Wait and try again after temporary errors. A used-up daily limit is not temporary."""
    for attempt in range(1, attempts + 1):
        try:
            return action()
        except Exception as exc:
            message = str(exc)
            daily = re.search(r"per day|\((RPD|TPD)\)", message)
            temporary = re.search(r"429|rate.?limit|timed? ?out|connection|502|503|overloaded|tool_use_failed", message, re.I)
            if daily or attempt == attempts or not temporary:
                raise
            print(f"Temporary error, retrying in {8 * attempt}s: {message[:200]}")
            time.sleep(8 * attempt)


def search(topic) -> str:
    # Call Tavily directly when possible: it is reliable and uses no model requests.
    try:
        import tools
        web_search = getattr(tools, "web_search", None)
    except ImportError:
        web_search = None
    if web_search is not None:
        call = getattr(web_search, "invoke", web_search)
        return to_text(with_retry(lambda: call({"query": topic[:400]})))
    result = with_retry(lambda: agents.build_search_agent().invoke(
        {"messages": [("user", f"Find recent, reliable and detailed information about: {topic}")]}))
    return to_text(result["messages"][-1])


def read(topic, search_results) -> str:
    result = with_retry(lambda: agents.build_reader_agent().invoke({"messages": [("user",
        f"Based on the following search results about '{topic}', "
        f"pick the most relevant URL and scrape it for deeper content.\n\n"
        f"Search Results:\n{search_results[:800]}")]}))
    return to_text(result["messages"][-1])


def run_research_pipeline(topic: str, on_event, should_stop=lambda: False) -> dict:
    state = {}

    def check():
        if should_stop():
            raise PipelineCancelled()

    def start(agent, title):
        check()
        print(f"\n{'=' * 50}\n{title}\n{'=' * 50}")
        on_event({"type": "start", "agent": agent})

    def done(agent, output, **extra):
        on_event({"type": "done", "agent": agent, "output": output, **extra})

    def stream(chain, inputs, agent):
        parts = []
        try:
            for chunk in chain.stream(inputs):
                check()
                text = to_text(chunk)
                parts.append(text)
                on_event({"type": "token", "agent": agent, "text": text})
        except PipelineCancelled:
            raise
        except Exception:
            if parts:
                raise
        return "".join(parts) or to_text(with_retry(lambda: chain.invoke(inputs)))

    start("search", "step 1 - searching")
    state["search_results"] = search(topic)
    state["sources"] = find_urls(state["search_results"])
    done("search", state["search_results"], sources=state["sources"])

    start("reader", "step 2 - reader agent")
    try:
        state["scraped_content"] = read(topic, state["search_results"])
    except Exception as exc:
        # Like your terminal version: carry on with the search results alone.
        print(f"Reader agent failed: {exc}")
        state["scraped_content"] = f"The Reader could not scrape a page, so the report uses search results only.\n\n`{str(exc)[:300]}`"
        done("reader", state["scraped_content"], skipped=True)
    else:
        done("reader", state["scraped_content"])

    start("writer", "step 3 - writer")
    research = f"SEARCH RESULTS:\n{state['search_results']}\n\nDETAILED SCRAPED CONTENT:\n{state['scraped_content']}"
    state["report"] = stream(agents.writer_chain, {"topic": topic, "research": research}, "writer")
    done("writer", state["report"])

    start("critic", "step 4 - critic")
    state["feedback"] = stream(agents.critic_chain, {"report": state["report"]}, "critic")
    done("critic", state["feedback"])
    return state
