import { useState, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import {
  LayoutDashboard, MessageSquare, Files, Upload,
  NotebookPen, Layers, ClipboardList, Settings,
  Search, Bell, Plus, BookOpen, Sparkles,
  FileText, ChevronRight, Menu, Send, Bot, User
} from "lucide-react";

import "./App.css";

const API_URL = "http://127.0.0.1:8000";

const menuItems = [
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "AI Study Chat", icon: MessageSquare },
  { name: "My Documents", icon: Files },
  { name: "AI Notes", icon: NotebookPen },
  { name: "Flashcards", icon: Layers },
  { name: "Quiz Generator", icon: ClipboardList },
];

function App() {
  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem("edumind_dark_mode") === "true";
  });
  useEffect(() => {
    localStorage.setItem("edumind_dark_mode", darkMode);
  }, [darkMode]);
  const [active, setActive] = useState("Dashboard");
  const [files, setFiles] = useState([]);
  const [selectedDocument, setSelectedDocument] = useState("");
  const [search, setSearch] = useState("");
  const [showNotifications, setShowNotifications] = useState(false);
  const [hasUnreadNotifications, setHasUnreadNotifications] = useState(false);
  const [completedQuizzes, setCompletedQuizzes] = useState(() => {
    return Number(localStorage.getItem("completedQuizzes") || 0);
  });
  const [messages, setMessages] = useState([]);

  const [recentActivities, setRecentActivities] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem("edumind_recent_activities") || "[]"
      );
    } catch {
      return [];
    }
  });

  const [chatHistory, setChatHistory] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem("edumind_chat_history") || "[]"
      );
    } catch {
      return [];
    }
  });

  const [currentChatId, setCurrentChatId] = useState(null);

  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);

  // FETCH DOCUMENTS FROM BACKEND

  const loadDocuments = async () => {
  try {
    const response = await fetch(`${API_URL}/documents`);
    const data = await response.json();

    if (!response.ok) {
      throw new Error("Failed to load documents");
    }

    const loadedFiles = data.documents.map(doc => ({
      name: doc.name,
      pages: doc.total_pages
    }));

    setFiles(loadedFiles);

    setSelectedDocument(current =>
      loadedFiles.some(file => file.name === current)
        ? current
        : loadedFiles[0]?.name || ""
    );

  } catch (error) {
    console.error("Failed to load documents", error);
  }
};

  const handleDelete = async (filename) => {
    const confirmDelete = window.confirm(
      `Are you sure you want to delete ${filename}?`
    );

    if (!confirmDelete) return;

    try {
      const response = await fetch(
        `${API_URL}/documents/${encodeURIComponent(filename)}`,
        { method: "DELETE" }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.detail || "Delete failed");
      }

      await loadDocuments();
      alert("Document deleted successfully!");

    } catch (error) {
      alert(error.message);
    }
  };

  useEffect(() => {
    loadDocuments();
  }, []);

  // =====================================
  // PDF UPLOAD
  // =====================================

  const handleUpload = async (e) => {
    const selected = Array.from(e.target.files || []);

    if (!selected.length) return;

    
    setUploading(true);

    for (const file of selected) {
      const formData = new FormData();
      formData.append("file", file);

      try {
        const response = await fetch(`${API_URL}/upload`, {
          method: "POST",
          body: formData,
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.detail || "PDF upload failed");
        }

        setFiles((previous) => [
          ...previous,
          {
            name: result.filename,
            size: file.size,
            pages: result.total_pages,
            chunks: result.total_chunks,
          },
        ]);

        alert(`${result.filename} uploaded successfully!`);
        addRecentActivity("Uploaded a PDF");
        

      } catch (error) {
        alert(`Upload error: ${error.message}`);
      }
    }
    await loadDocuments();

    setUploading(false);
    e.target.value = "";
  };

  // =====================================
  // AI CHAT
  // =====================================

  const saveChatHistory = (updatedMessages, chatId) => {
    const updatedChat = {
      id: chatId,
      title:
        updatedMessages.find(m => m.role === "user")?.text
          ?.slice(0, 35) || "New Chat",
      messages: updatedMessages,
      updatedAt: new Date().toISOString()
    };

    setChatHistory(previous => {
      const updated = [
        updatedChat,
        ...previous.filter(chat => chat.id !== chatId)
      ];

      localStorage.setItem(
        "edumind_chat_history",
        JSON.stringify(updated)
      );

      return updated;
    });
  };

  const startNewChat = () => {
    setMessages([]);
    setCurrentChatId(null);
  };

  const clearChatHistory = () => {
    const confirmClear = window.confirm(
      "Are you sure you want to clear all chat history?"
    );

    if (!confirmClear) return;

    setChatHistory([]);
    setMessages([]);
    setCurrentChatId(null);

    localStorage.removeItem("edumind_chat_history");
  };

  const clearQuizProgress = () => {
    const confirmClear = window.confirm(
      "Are you sure you want to clear quiz progress?"
    );

    if (!confirmClear) return;

    setCompletedQuizzes(0);
    localStorage.removeItem("completedQuizzes");
  };

  const openChat = (chat) => {
    setCurrentChatId(chat.id);
    setMessages(chat.messages);
    setActive("AI Study Chat");
  };

  // =====================================
  const [notes, setNotes] = useState("");
  const [quiz, setQuiz] = useState([]);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [showQuiz, setShowQuiz] = useState(false);
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [generatingNotes, setGeneratingNotes] = useState(false);
  const [flashcards, setFlashcards] = useState("");
  const [currentCard, setCurrentCard] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [generatingFlashcards, setGeneratingFlashcards] = useState(false);

  const cleanText = (text = "") => {
    return String(text)
      .replace(/[#*$`]/g, "")
      .replace(/^\s*[-+]\s/gm, "")
      .trim();
  };

  const addRecentActivity = (activity) => {
    setHasUnreadNotifications(true);
    const newActivity = {
      id: Date.now(),
      title: activity,
      time: new Date().toLocaleString(),
    };

    setRecentActivities((previous) => {
      const updated = [newActivity, ...previous].slice(0, 5);

      localStorage.setItem(
        "edumind_recent_activities",
        JSON.stringify(updated)
      );

      return updated;
    });
  };

  
const generateNotes = async () => {
  if (!selectedDocument) {
    alert("Please select a PDF first!");
    return;
  }

  setGeneratingNotes(true);

  try {
    const response = await fetch(`${API_URL}/generate-notes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        filename: selectedDocument,
      }),
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.detail || "Notes generation failed");
    }

    setNotes(result.notes);
    addRecentActivity("Generated AI Notes");

  } catch (error) {
    alert(error.message);
  } finally {
    setGeneratingNotes(false);
  }
};


  const downloadNotes = () => {
    const blob = new Blob([notes], {
      type: "text/plain",
    });

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = "EduMind_AI_Notes.txt";

    link.click();

    URL.revokeObjectURL(url);
  };

  const generateFlashcards = async () => {
  if (!selectedDocument) {
    alert("Please select a PDF first!");
    return;
  }

  setGeneratingFlashcards(true);

  try {
    const response = await fetch(
      `${API_URL}/generate-flashcards`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filename: selectedDocument,
        }),
      }
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.detail || "Flashcards generation failed"
      );
    }

    setFlashcards(result.flashcards);
    addRecentActivity("Generated Flashcards");
    setCurrentCard(0);
    setShowAnswer(false);

  } catch (error) {
    alert(error.message);
  } finally {
    setGeneratingFlashcards(false);
  }
};

  const generateQuiz = async () => {
  if (!selectedDocument) {
    alert("Please select a PDF first!");
    return;
  }

  setGeneratingQuiz(true);
  setShowQuiz(false);

  try {
    const response = await fetch(`${API_URL}/generate-quiz`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        filename: selectedDocument,
      }),
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.detail || "Quiz generation failed");
    }

    setQuiz(result.quiz);
    addRecentActivity("Generated Quiz");

  } catch (error) {
    alert(error.message);
  } finally {
    setGeneratingQuiz(false);
  }
};

  const handleAnswerSelect = (questionIndex, option) => {
    if (submitted) return;

    setSelectedAnswers((previous) => ({
      ...previous,
      [questionIndex]: option,
    }));
  };

  const handleSubmitQuiz = () => {
    if (submitted) return;
    if (Object.keys(selectedAnswers).length !== quiz.length) {
      alert("Please answer all questions before submitting!");
      return;
    }

    setSubmitted(true);
    addRecentActivity("Completed a Quiz");
    setCompletedQuizzes((previous) => {
      const updatedCount = previous + 1;

      localStorage.setItem("completedQuizzes", updatedCount);

      return updatedCount;
    });
  };

  // FIX 1: restartQuiz is now outside handleChat
  const restartQuiz = () => {
    setSelectedAnswers({});
    setSubmitted(false);
  };

  const score = (quiz || []).reduce((total, question, index) => {
    return total + (
      selectedAnswers[index] === question.correct_answer ? 1 : 0
    );
  }, 0);
  const searchResults = search.trim()
  ? [
      ...files
        .filter((file) =>
          file.name.toLowerCase().includes(search.toLowerCase())
        )
        .map((file) => ({
          title: file.name,
          type: "Document"
        })),

      ...chatHistory
        .filter((chat) =>
          chat.title.toLowerCase().includes(search.toLowerCase())
        )
        .map((chat) => ({
          title: chat.title,
          type: "Chat"
        }))
    ]
  : [];

  const parsedFlashcards =
  typeof flashcards === "string"
    ? flashcards
        .split(/Flashcard\s+\d+:/i)
        .filter((card) => card.trim())
        .map((card) => {
          const question = card.match(
            /Question:\s*([\s\S]*?)(?=Answer:|$)/i
          );

          const answer = card.match(/Answer:\s*([\s\S]*)/i);

          return {
            question: question ? question[1].trim() : "",
            answer: answer ? answer[1].trim() : "",
          };
        })
    : [];

  const handleChat = async (e) => {
    e.preventDefault();

    const userQuestion = question.trim();
    if (!selectedDocument) {
  alert("Please select a PDF first!");
  return;
}
    if (!userQuestion || sending) return;

    const chatId = currentChatId || Date.now();

    const updatedMessages = [
      ...messages,
      {
        role: "user",
        text: userQuestion,
      },
    ];

    setMessages(updatedMessages);
    setCurrentChatId(chatId);
    setQuestion("");
    setSending(true);

    try {
      const response = await fetch(`${API_URL}/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
  question: userQuestion,
  filename: selectedDocument,
}),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.detail || "Chat request failed");
      }

      const finalMessages = [
        ...updatedMessages,
        {
          role: "assistant",
          text: result.answer,
          sources: result.sources || [],
        },
      ];

      setMessages(finalMessages);
      saveChatHistory(finalMessages, chatId);
      addRecentActivity("Used AI Study Chat");
    } catch (error) {
      setMessages((previous) => [
        ...previous,
        {
          role: "assistant",
          text: `Error: ${error.message}`,
          sources: [],
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={`app ${darkMode ? "dark-mode" : ""}`}>

      {/* SIDEBAR */}

      <aside className="sidebar">

        <div className="brand">
          <div className="brand-icon"><Sparkles /></div>
          <div>
            <h2>EduMind AI</h2>
            <span>YOUR SMART STUDY SPACE</span>
          </div>
        </div>

        <p className="menu-label">WORKSPACE</p>

        <nav>
          {menuItems.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.name}
                className={`nav-item ${
                  active === item.name ? "active" : ""
                }`}
                onClick={() => setActive(item.name)}
              >
                <Icon size={19} />
                <span>{item.name}</span>

                {active === item.name && (
                  <ChevronRight size={16} />
                )}
              </button>
            );
          })}
        </nav>

        <div className="chat-history">
          <h3>CHAT HISTORY</h3>

          <button
            className="new-chat-button"
            onClick={startNewChat}
          >
            <Plus size={16} />
            New Chat
          </button>

          {chatHistory.map((chat) => (
            <button
              key={chat.id}
              className="history-item"
              onClick={() => openChat(chat)}
            >
              <MessageSquare size={16} />
              <span>{chat.title}</span>
            </button>
          ))}
        </div>

        <div className="sidebar-bottom">

          <button
            className="nav-item"
            onClick={() => setActive("Settings")}
          >
            <Settings size={19} />
            Settings
          </button>

          <div className="profile">
            <div className="avatar">S</div>
            <div>
              <strong>Student</strong>
              <span>Free Account</span>
            </div>
          </div>

        </div>
      </aside>

      {/* MAIN CONTENT */}

      <main className="main">

        <header className="topbar">

          <div className="breadcrumb">
            <Menu size={19} />
            <span>Workspace</span>
            <ChevronRight size={15} />
            <strong>{active}</strong>
          </div>

          <div className="top-actions">
            <div className="document-selector">
  <label>Select PDF:</label>

  <select
    value={selectedDocument}
    onChange={(e) => {
  setSelectedDocument(e.target.value);
  setNotes("");
  setFlashcards([]);
  setCurrentCard(0);
  setShowAnswer(false);
  setQuiz(null);
  setShowQuiz(false);
}}
  >
    <option value="">Choose a PDF</option>

    {files.map((file, index) => (
      <option key={index} value={file.name}>
        {file.name}
      </option>
    ))}
  </select>
</div>

            <label className="search-box">
              <Search size={17} />

              <input
                placeholder="Search..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            {search.trim() && (
  <div className="search-results">
    {searchResults.length === 0 ? (
      <p>No results found</p>
    ) : (
      searchResults.map((item, index) => (
        <button
          key={index}
          onClick={() => {
            if (item.type === "Document") {
              setActive("My Documents");
            } else {
              openChat(item.chat);
            }
            setSearch("");
          }}
        >
          <span>{item.title}</span>
          <small>{item.type}</small>
        </button>
      ))
    )}
  </div>
)}

            <button
  className="icon-button"
  onClick={() => {
    setShowNotifications(!showNotifications);
    setHasUnreadNotifications(false);
  }}
>
  <Bell size={19} />

  {hasUnreadNotifications && (
    <span className="notification-dot"></span>
  )}
</button>
 
 {showNotifications && (
  <div className="notification-panel">
    <div className="notification-header">
  <h3>Notifications</h3>

  <button
    onClick={() => {
      setRecentActivities([]);
      localStorage.removeItem("edumind_recent_activities");
    }}
  >
    Clear All
  </button>
</div>

    {recentActivities.length === 0 ? (
      <p>No notifications yet.</p>
    ) : (
      recentActivities.slice(0, 5).map((activity, index) => (
        <div className="notification-item" key={index}>
          <strong>{activity.title}</strong>
          <p>{activity.description}</p>
          <small>{activity.time}</small>
        </div>
      ))
    )}
  </div>
)}

          </div>
        </header>

        <section className="content">

          {/* WELCOME */}

          <div className="welcome">

            <div>
              <span className="eyebrow">
                <Sparkles size={15} />
                YOUR AI LEARNING COMPANION
              </span>

              <h1>
                {active === "Dashboard"
                  ? "Welcome to EduMind AI"
                  : active}
              </h1>

              <p>
                Your personal academic assistant.
                Learn smarter, every day.
              </p>
            </div>

            <label className="primary-button">
              <Plus size={18} />
              {uploading ? "Uploading..." : "Upload PDF"}

              <input
                type="file"
                accept=".pdf"
                multiple
                hidden
                disabled={uploading}
                onChange={handleUpload}
              />
            </label>

          </div>

          {/* DASHBOARD */}

          {active === "Dashboard" && (
            <>

              <div className="stats-grid">

                <div className="stat-card">
                  <div className="stat-icon purple">
                    <Files />
                  </div>
                  <span>Uploaded Documents</span>
                  <h2>{files.length}</h2>
                  <small>Your study library</small>
                </div>

                <div className="stat-card">
                  <div className="stat-icon blue">
                    <MessageSquare />
                  </div>
                  <span>AI Conversations</span>
                  <h2>
                    {chatHistory.reduce(
                      (total, chat) =>
                        total + chat.messages.filter(
                          (message) => message.role === "user"
                        ).length,
                      0
                    )}
                  </h2>
                  <small>Study discussions</small>
                </div>

                <div className="stat-card">
                  <div className="stat-icon pink">
                    <Layers />
                  </div>
                  <span>Flashcards</span>
                  <h2>{parsedFlashcards.length}</h2>
                  <small>Ready to practice</small>
                </div>

                <div className="stat-card">
                  <div className="stat-icon orange">
                    <ClipboardList />
                  </div>
                  <span>Quizzes Completed</span>
                  <h2>{completedQuizzes}</h2>
                  <small>Keep learning</small>
                </div>

              </div>

              <div className="section-heading">
                <div>
                  <h2>Get Started</h2>
                  <p>Choose how you want to study today.</p>
                </div>
              </div>

              {/* FIX 2: feature-grid opens here, before the first card */}
              <div className="feature-grid">

                <button
                  className="feature-card"
                  onClick={() => setActive("AI Study Chat")}
                >
                  <div className="feature-icon purple">
                    <MessageSquare />
                  </div>

                  <h3>AI Study Chat</h3>

                  <p>
                    Ask academic questions and learn
                    from your documents.
                  </p>

                  <span>
                    Start chatting <ChevronRight size={16} />
                  </span>
                </button>

                <label className="feature-card">

                  <div className="feature-icon blue">
                    <Upload size={24} />
                  </div>

                  <h3>Upload Documents</h3>

                  <p>
                    Upload multiple PDFs to build
                    your personal knowledge base.
                  </p>

                  <span>
                    Choose PDFs <ChevronRight size={16} />
                  </span>

                  <input
                    type="file"
                    accept=".pdf"
                    multiple
                    hidden
                    disabled={uploading}
                    onChange={handleUpload}
                  />

                </label>

                <button
                  className="feature-card"
                  onClick={() => setActive("AI Notes")}
                >
                  <div className="feature-icon pink">
                    <NotebookPen />
                  </div>

                  <h3>Smart Notes</h3>

                  <p>
                    Create useful study notes from
                    your academic materials.
                  </p>

                  <span>
                    Explore notes <ChevronRight size={16} />
                  </span>
                </button>

                <button
                  className="feature-card"
                  onClick={() => setActive("Quiz Generator")}
                >
                  <div className="feature-icon orange">
                    <BookOpen />
                  </div>

                  <h3>Practice Quiz</h3>

                  <p>
                    Test your knowledge with
                    AI-generated questions.
                  </p>

                  <span>
                    Start quiz <ChevronRight size={16} />
                  </span>
                </button>

              </div>

              <div className="panel recent-activity-panel">
                <h2>Recent Activity</h2>
                <button
  onClick={() => {
  if (window.confirm("Are you sure you want to clear all recent activities?")) {
    setRecentActivities([]);
    localStorage.removeItem("recentActivities");
  }
}}
   style={{
    padding: "9px 18px",
    background: "#6C63FF",
    color: "white",
    border: "none",
    borderRadius: "8px",
    cursor: "pointer",
    fontSize: "13px",
    fontWeight: "600"
  }}
>
  Clear All
</button>
                {recentActivities.length === 0 ? (
                  <p>No recent activity yet. Start studying to see your activity here.</p>
                ) : (
                  recentActivities.map((activity) => (
                    <div className="activity-row" key={activity.id}>
                      <div>
                        <strong>{activity.title}</strong>
                        <small>{activity.time}</small>
                      </div>
                    </div>
                  ))
                )}
              </div>
              
            </>
          )}

          {/* MY DOCUMENTS */}

          {active === "My Documents" && (

            <div className="panel">

              <h2>My Documents</h2>
              <p>Manage your uploaded academic PDFs.</p>
              <button
                className="primary-button"
                onClick={loadDocuments}
              >
                Refresh Documents
              </button>

              <label className="upload-area">

                <Upload size={32} />

                <h3>Upload your study materials</h3>

                <p>
                  Select multiple PDF files
                  from your computer.
                </p>

                <span className="primary-button">
                  {uploading ? "Uploading..." : "Browse PDFs"}
                </span>

                <input
                  type="file"
                  accept=".pdf"
                  multiple
                  hidden
                  disabled={uploading}
                  onChange={handleUpload}
                />

              </label>

              {files
                .filter((file) =>
                  file.name.toLowerCase().includes(search.toLowerCase())
                )
                .map((file, index) => (
                  <div
                    className="file-row"
                    key={`${file.name}-${index}`}
                  >

                    <FileText />

                    <span>{file.name}</span>

                    <small>
                      {file.pages} pages
                    </small>
                    <button
                      onClick={() => handleDelete(file.name)}
                      className="delete-button"
                    >
                      Delete
                    </button>
                  </div>

                ))}

            </div>
          )}

          {/* AI STUDY CHAT */}

          {active === "AI Study Chat" && (

            <div className="panel chat-panel">

              <div className="chat-heading">
                <div className="feature-icon purple">
                  <Bot />
                </div>

                <div>
                  <h2>EduMind AI Assistant</h2>
                  <p>
                    Ask questions from your uploaded PDFs.
                  </p>
                </div>
              </div>

              <div className="chat-messages">

                {messages.length === 0 && (

                  <div className="empty-state">

                    <div className="feature-icon purple">
                      <Sparkles />
                    </div>

                    <h2>How can I help you study?</h2>

                    <p>
                      Upload a PDF and ask questions
                      about your study materials.
                    </p>

                  </div>

                )}

                {messages.map((message, index) => (

                  <div
                    key={index}
                    className={`chat-message ${
                      message.role === "user"
                        ? "user-message"
                        : "bot-message"
                    }`}
                  >

                    <div className="message-icon">
                      {message.role === "user"
                        ? <User size={18} />
                        : <Bot size={18} />}
                    </div>

                    <div className="message-content">

                      <strong>
                        {message.role === "user"
                          ? "You"
                          : "EduMind AI"}
                      </strong>

                      <p>{message.text}</p>

                      {message.sources?.length > 0 && (

                        <div className="sources">

                          <strong>PDF Sources</strong>

                          {message.sources.map((source, i) => (

                            <div key={i}>
                              <FileText size={15} />

                              <span>
                                {source.filename} – Page {source.page}
                              </span>
                            </div>

                          ))}

                        </div>

                      )}

                    </div>

                  </div>

                ))}

                {sending && (
                  <div className="loading-message">
                    <Bot size={18} />
                    EduMind AI is thinking...
                  </div>
                )}

              </div>

              <form
                className="chat-input-area"
                onSubmit={handleChat}
              >

                <input
                  type="text"
                  placeholder="Ask anything about your PDF..."
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  disabled={sending}
                />

                <button
                  type="submit"
                  className="primary-button"
                  disabled={sending || !question.trim()}
                >
                  <Send size={18} />
                  Send
                </button>

              </form>

            </div>
          )}

          {/* AI NOTES */}

          {active === "AI Notes" && (
            <div className="panel">
              <h2>AI Notes Generator</h2>

              <p>Generate study notes from your uploaded PDF.</p>

              <button
                className="primary-button"
                onClick={generateNotes}
                disabled={generatingNotes}
              >
                <Sparkles size={18} />
                {generatingNotes
                  ? "Generating..."
                  : "Generate AI Notes"}
              </button>

              {notes && (
                <div className="notes-output">
                  <h3>Your Study Notes</h3>
                  <button
                    className="primary-button"
                    onClick={downloadNotes}
                  >
                    Download Notes
                  </button>
                  <p className="notes-status">
                    <strong>Status:</strong> Notes generated successfully!
                  </p>
                  <div className="notes-markdown">
  <ReactMarkdown
    remarkPlugins={[remarkMath]}
    rehypePlugins={[rehypeKatex]}
  >
    {notes}
  </ReactMarkdown>
</div>
                </div>
              )}
            </div>
          )}

          {/* FLASHCARDS */}

          {active === "Flashcards" && (
            <div className="panel">
              <h2>AI Flashcards</h2>
              <p>Generate study flashcards from your uploaded PDF.</p>

              <button
                className="primary-button"
                onClick={generateFlashcards}
                disabled={generatingFlashcards}
              >
                <Sparkles size={18} />
                {generatingFlashcards
                  ? "Generating..."
                  : "Generate Flashcards"}
              </button>

              {parsedFlashcards.length > 0 && (
                <div className="flashcard-study">
                  <h3>Your AI Flashcards</h3>

                  <p>
                    Card {currentCard + 1} of {parsedFlashcards.length}
                  </p>

                  <button
                    type="button"
                    className="flashcard-card"
                    onClick={() => setShowAnswer((previous) => !previous)}
                  >
                    <span>{showAnswer ? "ANSWER" : "QUESTION"}</span>

                    <h3>
                      {showAnswer
                        ? cleanText(parsedFlashcards[currentCard].answer)
                        : cleanText(parsedFlashcards[currentCard].question)}
                    </h3>

                    <small>Click to reveal answer / question</small>
                  </button>

                  <div className="flashcard-controls">
                    <button
                      className="primary-button"
                      disabled={currentCard === 0}
                      onClick={() => {
                        setCurrentCard((previous) => previous - 1);
                        setShowAnswer(false);
                      }}
                    >
                      Previous
                    </button>

                    <button
                      className="primary-button"
                      disabled={currentCard === parsedFlashcards.length - 1}
                      onClick={() => {
                        setCurrentCard((previous) => previous + 1);
                        setShowAnswer(false);
                      }}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* QUIZ GENERATOR */}

          {active === "Quiz Generator" && (
            <div className="panel">
              <h2>AI Quiz Generator</h2>

              <p>Test your knowledge using questions from your uploaded PDFs.</p>

              <button
                className="primary-button"
                onClick={generateQuiz}
                disabled={generatingQuiz}
              >
                <Sparkles size={18} />
                {generatingQuiz ? "Generating Quiz..." : "Generate Quiz"}
              </button>

              {!showQuiz && (
                <div className="empty-state">
                  <div className="feature-icon orange">
                    <ClipboardList />
                  </div>
                  <h2>Generate Your Quiz</h2>
                  <p>AI-generated quiz questions will appear here.</p>
                </div>
              )}

              {showQuiz && quiz.length > 0 && (
                <div className="quiz-output">
                  <h3>Your AI-Generated Quiz</h3>

                  {quiz.map((question, index) => (
                    <div className="quiz-question" key={index}>
                      <h4>
                        {index + 1}. {cleanText(question.question)}
                      </h4>

                      {Object.entries(question.options).map(([key, value]) => (
                        <button
                          key={key}
                          className={`quiz-option ${
                            selectedAnswers[index] === key ? "selected" : ""
                          } ${
                            submitted && key === question.correct_answer
                              ? "correct"
                              : submitted && selectedAnswers[index] === key
                              ? "wrong"
                              : ""
                          }`}
                          onClick={() => handleAnswerSelect(index, key)}
                          disabled={submitted}
                        >
                          {key}. {cleanText(value)}
                        </button>
                      ))}

                      {submitted && (
                        <div className="quiz-feedback">
                          <p>
                            Correct Answer: {question.correct_answer}
                          </p>
                          <p>{cleanText(question.explanation)}</p>
                        </div>
                      )}
                    </div>
                  ))}

                  {!submitted ? (
  <div className="quiz-actions">
    <button
      className="primary-button"
      onClick={handleSubmitQuiz}
    >
      Submit Quiz
    </button>

    <button
      className="primary-button"
      onClick={() => {
        setShowQuiz(false);
        setSelectedAnswers({});
        setSubmitted(false);
      }}
    >
      End Quiz
    </button>
  </div>
                  )
                   :(
                    <div className="quiz-result">
                      <h2>Quiz Completed!</h2>

                      <h3>
                        Your Score: {score} / {quiz.length}
                      </h3>

                      <p>
                        Percentage: {Math.round((score / quiz.length) * 100)}%
                      </p>

                      <button
                        className="primary-button"
                        onClick={generateQuiz}
                        disabled={generatingQuiz}
                      >
                        Try Another Quiz
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SETTINGS */}

          {active === "Settings" && (
            <div className="panel">
              <h2>Settings</h2>
              <p>Manage your EduMind AI preferences.</p>

              <div className="settings-section">
                <h3>Appearance</h3>

                <label>
                  <input
                    type="checkbox"
                    checked={darkMode}
                    onChange={(e) => setDarkMode(e.target.checked)}
                  />
                  Enable Dark Mode
                </label>
              </div>

              <div className="settings-section">
                <h3>Profile Information</h3>
                <p>Name: Student</p>
                <p>Account: Free Account</p>
              </div>

              <div className="settings-section">
                <h3>Application</h3>
                <p>EduMind AI - Your Smart Study Space</p>
                <p>Version 1.0</p>
              </div>

              <button
                className="primary-button"
                onClick={clearChatHistory}
              >
                Clear Chat History
              </button>

              {/* FIX 3: stray text removed from here */}
              <button
                className="primary-button"
                onClick={clearQuizProgress}
              >
                Clear Quiz Progress
              </button>
            </div>
          )}

        </section>
      </main>
    </div>
  );
}

export default App;
