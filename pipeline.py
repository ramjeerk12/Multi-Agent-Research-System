
from agents import build_reader_agent, writer_chain, critic_chain
from tools import web_search


def run_research_pipeline(topic: str) -> dict:

    state = {}

    # Validate topic
    if not topic.strip():
        print("Please enter a valid research topic.")
        return state

    # STEP 1 - TAVILY SEARCH
    print("\n" + " =" * 50)
    print("STEP 1 - Tavily is searching...")
    print("=" * 50)

    try:
        search_result = web_search.invoke({
            "query": f"Find recent, reliable and detailed information about: {topic}"
        })

        state["search_results"] = search_result

        print("\nSearch Results:\n", state["search_results"])

        if not state["search_results"].strip():
            print("No search results found. Pipeline stopped.")
            return state

    except Exception as e:
        print(f"Search failed: {e}")
        return state

    # STEP 2 - READER AGENT
    print("\n" + " =" * 50)
    print("STEP 2 - Reader agent is scraping resources...")
    print("=" * 50)

    try:
        reader_agent = build_reader_agent()

        reader_result = reader_agent.invoke({
            "messages": [
                ("user",
                 f"Research topic: {topic}\n\n"
                 "Select the most relevant URL from these search results "
                 "and use the scraping tool to read its content. "
                 "Summarize the important factual information.\n\n"
                 f"Search Results:\n{state['search_results'][:1500]}")
            ]
        })

        state["scraped_content"] = (
            reader_result["messages"][-1].content
        )

        print("\nScraped Content:\n", state["scraped_content"])

    except Exception as e:
        print(f"Reader agent failed: {e}")
        state["scraped_content"] = "No scraped content available."

    # STEP 3 - WRITER CHAIN
    print("\n" + " =" * 50)
    print("STEP 3 - Writer is drafting the report...")
    print("=" * 50)

    research_combined = (
        f"SEARCH RESULTS:\n"
        f"{state['search_results'][:2500]}\n\n"
        f"DETAILED SCRAPED CONTENT:\n"
        f"{state['scraped_content'][:2500]}"
    )

    try:
        state["report"] = writer_chain.invoke({
            "topic": topic,
            "research": research_combined,
        })

        print("\nFinal Report:\n", state["report"])

    except Exception as e:
        print(f"Writer failed: {e}")
        return state

    # STEP 4 - CRITIC CHAIN
    print("\n" + " =" * 50)
    print("STEP 4 - Critic is reviewing the report...")
    print("=" * 50)

    try:
        state["feedback"] = critic_chain.invoke({
            "report": state["report"][:5000]
        })

        print("\nCritic Report:\n", state["feedback"])

    except Exception as e:
        print(f"Critic failed: {e}")
        state["feedback"] = "Critic review unavailable."

    return state


if __name__ == "__main__":

    topic = input("\nEnter a research topic: ")

    result = run_research_pipeline(topic)

    if result.get("report"):
        print("\nResearch pipeline completed.")
    else:
        print("\nResearch pipeline could not complete.")
