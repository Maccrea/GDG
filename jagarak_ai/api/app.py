from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from typing import Literal
import os

from ..chat.responder import reply


class ChatRequest(BaseModel):
    agent_id: Literal["ino", "wiro", "prima", "tari"]
    message: str = Field(min_length=1, max_length=500)


bearer = HTTPBearer()

app = FastAPI(title="JagaRak AI")
app.add_middleware(
    CORSMiddleware,
        allow_origins=os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(","),
    allow_methods=["POST"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.post("/chat")
def chat(request: ChatRequest, credentials: HTTPAuthorizationCredentials = Depends(bearer)):
    return reply(request.agent_id, request.message, credentials.credentials)