
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sentence_transformers import SentenceTransformer
from google import genai
from dotenv import load_dotenv
from pydantic import BaseModel

import chromadb
import fitz
import uuid
import os


# ==========================================
# 1. FASTAPI SETUP
# ==========================================

app = FastAPI(title="EduMind AI")

load_dotenv()

api_key = os.getenv("GEMINI_API_KEY")

if not api_key:
    raise ValueError("GEMINI_API_KEY not found")

api_key = api_key.strip()

print("Gemini API Key Loaded:", bool(api_key))

client_gemini = genai.Client(api_key=api_key)


# ==========================================
# 2. CORS SETUP
# ==========================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ==========================================
# 3. LOAD EMBEDDING MODEL
# ==========================================

model = SentenceTransformer("all-MiniLM-L6-v2")


# ==========================================
# 4. CHROMADB SETUP
# ==========================================

client = chromadb.PersistentClient(
    path="../vector_db"
)

collection = client.get_or_create_collection(
    name="edumind_documents"
)


# ==========================================
# 5. TEXT CHUNKING FUNCTION
# ==========================================

def split_text(text, chunk_size=500, overlap=50):

    words = text.split()

    chunks = []

    for i in range(0, len(words), chunk_size - overlap):

        chunk = " ".join(words[i:i + chunk_size])

        if chunk.strip():
            chunks.append(chunk)

    return chunks


# ==========================================
# 6. HOME API
# ==========================================

@app.get("/")
def home():

    return {
        "message": "EduMind AI Backend Running",
        "status": "success"
    }


# ==========================================
# 7. PDF UPLOAD API
# ==========================================


@app.post("/upload")
async def upload_pdf(file: UploadFile = File(...)):

    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=400,
            detail="Only PDF files are allowed"
        )

    content = await file.read()

    if not content:
        raise HTTPException(
            status_code=400,
            detail="Uploaded PDF is empty"
        )

    try:
        # Save uploaded PDF
        upload_dir = os.path.join(
            os.path.dirname(os.path.abspath(__file__)),
            "uploads"
        )

        os.makedirs(upload_dir, exist_ok=True)

        file_path = os.path.join(
            upload_dir,
            os.path.basename(file.filename)
        )

        with open(file_path, "wb") as f:
            f.write(content)

        # Open PDF
        pdf = fitz.open(
            stream=content,
            filetype="pdf"
        )

        all_chunks = []
        metadatas = []
        ids = []

        total_pages = len(pdf)

        # Extract text
        for page_number, page in enumerate(pdf, start=1):

            page_text = page.get_text()

            chunks = split_text(page_text)

            for chunk in chunks:

                all_chunks.append(chunk)

                metadatas.append({
                    "filename": file.filename,
                    "page": page_number
                })

                ids.append(str(uuid.uuid4()))

        pdf.close()

        if not all_chunks:
            raise HTTPException(
                status_code=400,
                detail="No readable text found in PDF"
            )

        # Generate embeddings
        embeddings = model.encode(
            all_chunks
        ).tolist()

        # Store in ChromaDB
        collection.add(
            ids=ids,
            documents=all_chunks,
            embeddings=embeddings,
            metadatas=metadatas
        )

        return {
            "message": "PDF processed and stored successfully",
            "filename": file.filename,
            "total_pages": total_pages,
            "total_chunks": len(all_chunks)
        }

    except HTTPException:
        raise

    except Exception as error:

        print("UPLOAD ERROR:", repr(error))

        raise HTTPException(
            status_code=500,
            detail=str(error)
        )


# ==========================================
# 8. CHAT REQUEST MODEL
# ==========================================

class ChatRequest(BaseModel):

    question: str
    filename: str

class DocumentRequest(BaseModel):
    filename: str


# ==========================================
# 9. RAG CHAT API
# ==========================================





@app.post("/chat")
async def chat(request: ChatRequest):

    try:
        question = request.question.strip()

        if not question:
            raise HTTPException(
                status_code=400,
                detail="Question cannot be empty"
            )

        if not request.filename:
            raise HTTPException(
                status_code=400,
                detail="Please select a PDF"
            )

        total_documents = collection.count(
            where={"filename": request.filename}
        )

        if total_documents == 0:
            raise HTTPException(
                status_code=404,
                detail="Selected PDF not found"
            )

        context_parts = []
        sources = []

        question_embedding = model.encode(
            question
        ).tolist()

        results = collection.query(
            query_embeddings=[question_embedding],
            n_results=min(10, total_documents),
            where={"filename": request.filename},
            include=["documents", "metadatas", "embeddings"]
        )

        documents = results.get("documents", [[]])[0]
        metadatas = results.get("metadatas", [[]])[0]
        embeddings = results.get("embeddings", [[]])[0]

        query_norm = sum(
            x * x for x in question_embedding
        ) ** 0.5

        for document, metadata, embedding in zip(
            documents, metadatas, embeddings
        ):

            doc_embedding = embedding.tolist() if hasattr(
                embedding, "tolist"
            ) else embedding

            doc_norm = sum(
                x * x for x in doc_embedding
            ) ** 0.5

            if query_norm == 0 or doc_norm == 0:
                continue

            similarity = sum(
                a * b for a, b in zip(
                    question_embedding, doc_embedding
                )
            ) / (query_norm * doc_norm)

            if similarity >= 0.35:

                filename = metadata.get("filename")
                page = metadata.get("page")

                context_parts.append(
                    f"Source: {filename}, Page: {page}\n"
                    f"Content: {document}"
                )

                source = {
                    "filename": filename,
                    "page": page
                }

                if source not in sources:
                    sources.append(source)

        context = "\n\n".join(context_parts)

        prompt = f"""
You are EduMind AI, an intelligent academic assistant.

Answer questions related to education, learning,
academics, science, technology and general knowledge.

Use the selected PDF context when relevant.
Never invent information from the PDF.
If PDF information is unavailable, use general academic knowledge.

If the question is unrelated to academics, reply:

Sorry! I can only answer academic-related questions.
Please ask me something related to your studies.

Explain clearly using simple language.
Do not use Markdown formatting.

Selected PDF: {request.filename}

Relevant PDF Context:
{context if context else "No relevant PDF information found. Use general academic knowledge."}

Student Question:
{question}

Answer:
"""

        response = client_gemini.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=prompt
        )

        return {
            "answer": response.text,
            "sources": sources
        }

    except HTTPException:
        raise

    except Exception as error:

        print("CHAT ERROR:", repr(error))

        raise HTTPException(
            status_code=500,
            detail=str(error)
        )



@app.get("/test-gemini")
async def test_gemini():

    try:

        response = client_gemini.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents="Say Hello"
        )

        return {
            "status": "success",
            "answer": response.text
        }

    except Exception as error:

        print("GEMINI ERROR:", repr(error))

        raise HTTPException(
            status_code=500,
            detail=f"Gemini API connection failed: {error}"
        )



# 8. GET ALL DOCUMENTS API

@app.get("/documents")
async def get_documents():

    try:
        results = collection.get(
            include=["metadatas"]
        )

        metadatas = results.get("metadatas") or []

        document_pages = {}

        for metadata in metadatas:

            filename = metadata.get("filename")
            page = metadata.get("page")

            if filename:
                if filename not in document_pages:
                    document_pages[filename] = set()

                if page is not None:
                    document_pages[filename].add(page)

        documents = []

        for filename, pages in document_pages.items():
            documents.append({
                "name": filename,
                "total_pages": len(pages)
            })

        return {
            "status": "success",
            "count": len(documents),
            "documents": documents
        }

    except Exception as error:

        print("DOCUMENT ERROR:", repr(error))

        raise HTTPException(
            status_code=500,
            detail=str(error)
        )


# 9. DELETE DOCUMENT API

@app.delete("/documents/{filename}")
async def delete_document(filename: str):

    try:
        collection.delete(
            where={"filename": filename}
        )

        return {
            "status": "success",
            "message": f"{filename} deleted successfully"
        }

    except Exception as error:

        raise HTTPException(
            status_code=500,
            detail=str(error)
        )
# ==========================================
# 10. AI NOTES GENERATOR API
# ==========================================

@app.post("/generate-notes")
async def generate_notes(request: DocumentRequest):

    try:
        results = collection.get(
            where={"filename": request.filename},
            include=["documents"]
        )

        documents = results.get("documents") or []

        if not documents:
            raise HTTPException(
                status_code=404,
                detail="Selected PDF not found"
            )

        context = "\n\n".join(documents)

        prompt = f"""
You are EduMind AI.

Generate clear and detailed study notes
from the following selected PDF content.

Include:
1. Main topics
2. Important definitions
3. Key points
4. Examples
5. Summary

PDF Content:
{context}
"""

        response = client_gemini.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=prompt
        )

        return {
            "status": "success",
            "notes": response.text
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=str(error)
        )
@app.post("/generate-flashcards")
async def generate_flashcards(request: DocumentRequest):

    try:
        results = collection.get(
            where={"filename": request.filename},
            include=["documents"]
        )

        documents = results.get("documents") or []

        if not documents:
            raise HTTPException(
                status_code=404,
                detail="Selected PDF not found"
            )

        context = "\n\n".join(documents)

        prompt = f"""
You are EduMind AI.

Generate 10 useful study flashcards
from the following selected PDF content.

Each flashcard must contain:
1. A clear question
2. A short and accurate answer

Return the result in this format:

Flashcard 1:
Question: ...
Answer: ...

PDF Content:
{context}
"""

        response = client_gemini.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=prompt
        )

        return {
            "status": "success",
            "flashcards": response.text
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=str(error)
        )
@app.post("/generate-quiz")
async def generate_quiz(request: DocumentRequest):

    try:
        results = collection.get(
            where={"filename": request.filename},
            include=["documents"]
        )

        documents = results.get("documents") or []

        if not documents:
            raise HTTPException(
                status_code=404,
                detail="Selected PDF not found"
            )

        context = "\n\n".join(documents)

        prompt = f"""
Based on the following selected PDF study material,
generate exactly 5 multiple-choice questions.

Return ONLY a valid JSON object in this format:

{{
  "questions": [
    {{
      "question": "Question text",
      "options": {{
        "A": "Option A",
        "B": "Option B",
        "C": "Option C",
        "D": "Option D"
      }},
      "correct_answer": "A",
      "explanation": "Short explanation"
    }}
  ]
}}

Do not include Markdown code fences.
Ensure all 5 questions are included.

Study Material:
{context}
"""

        response = client_gemini.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=prompt
        )

        import json

        quiz_data = json.loads(response.text)

        return {
            "quiz": quiz_data
        }

    except HTTPException:
        raise

    except Exception as error:
        print("QUIZ ERROR:", repr(error))

        raise HTTPException(
            status_code=500,
            detail=str(error)
        )
