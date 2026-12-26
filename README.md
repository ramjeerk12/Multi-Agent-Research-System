# 🤖 Multi-Agent Research System

An AI-powered multi-agent research application that searches the web, reads relevant sources, generates detailed research reports, and reviews the final output.

## ✨ Features

- 🔍 **Search Agent:** Searches the web using Tavily.
- 📖 **Reader Agent:** Reads and extracts useful information from web pages.
- ✍️ **Writer Agent:** Generates structured research reports.
- 🧠 **Critic Agent:** Reviews the generated report and provides feedback.
- ⚡ **Live Progress:** Displays research progress through the web interface.
- 🗂️ **Research History:** Saves previous reports using SQLite.
- 🧪 **Demo Mode:** Run with sample data without API keys.

## 📁 Project Structure

    Multi-Agent-Research-System/
    │
    ├── static/
    │   ├── vendor/
    │   ├── app.js
    │   ├── index.html
    │   └── style.css
    │
    ├── agents.py
    ├── demo_agents.py
    ├── pipeline.py
    ├── web_pipeline.py
    ├── tools.py
    ├── server.py
    ├── run.py
    ├── requirements.txt
    ├── README.md
    └── .gitignore

## 🛠️ Requirements

- Python 3.10 or newer
- Groq API key
- Tavily API key

## 🚀 Installation

### 1. Clone the Repository

    git clone https://github.com/ramjeerk12/Multi-Agent-Research-System.git
    cd Multi-Agent-Research-System

### 2. Create a Virtual Environment

**Windows PowerShell:**

    python -m venv venv
    venv\Scripts\Activate.ps1

### 3. Install Dependencies

    python -m pip install --upgrade pip
    pip install -r requirements.txt

### 4. Configure Environment Variables

Create a `.env` file in the project root directory.

    GROQ_API_KEY=your_groq_api_key
    TAVILY_API_KEY=your_tavily_api_key

> [!IMPORTANT]
> Never upload your `.env` file or expose your API keys publicly.

## ▶️ Run the Application

### Normal Mode

    python run.py

Starts the application using your configured AI agents and API keys.

### Demo Mode

    python run.py --demo

Runs the application with sample data without requiring API keys.

Open the local URL displayed in your terminal.

Press `Ctrl+C` to stop the server.

## 🔄 Four-Agent Research Pipeline

| Stage | Agent | Responsibility |
|---|---|---|
| 1 | 🔍 Search Agent | Searches the web and finds relevant information using Tavily. |
| 2 | 📖 Reader Agent | Reads web pages and extracts useful information. |
| 3 | ✍️ Writer Agent | Creates a detailed and structured research report. |
| 4 | 🧠 Critic Agent | Reviews the generated report and provides feedback. |

All four agents and all four pipeline stages are retained.

## 🗂️ Research History

Research reports are stored locally using SQLite.

The database file `history.db` is generated automatically when needed.

## 💻 Technology Stack

| Technology | Purpose |
|---|---|
| Python | Core application |
| FastAPI | Backend web framework |
| LangChain | Agent and LLM integration |
| LangGraph | Agent orchestration |
| Groq | LLM inference |
| Tavily | Web search |
| BeautifulSoup | Web scraping |
| SQLite | Research history |
| HTML, CSS, JavaScript | Frontend |

## ☁️ Deployment

The application can be deployed on a Python-compatible hosting platform.

Configure the required API keys as environment variables on the hosting platform.

### Production Start Command

    uvicorn server:app --host 0.0.0.0 --port $PORT

## 🔐 Security

- Keep API keys inside environment variables.
- Do not commit `.env` files.
- Keep local virtual environments and database files out of Git.

## 📜 License

Add your preferred license before distributing the project publicly.