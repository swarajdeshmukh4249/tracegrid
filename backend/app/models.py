from typing import Literal

from pydantic import BaseModel, Field, field_validator

Mode = Literal["UPI", "IMPS", "NEFT", "RTGS"]
CaseStatus = Literal["Open", "Investigating", "Resolved"]


class LoginRequest(BaseModel):
    login_id: str = Field(min_length=2, description="Account ID, login ID or email")
    password: str = Field(min_length=1)


class GoogleLoginRequest(BaseModel):
    email: str = Field(min_length=3)
    customer_name: str = Field(min_length=2)


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=80)
    login_id: str = Field(min_length=3, max_length=40, pattern=r"^[a-zA-Z0-9._-]+$")
    email: str | None = None
    account_type: Literal["SAVINGS", "CURRENT"]
    initial_deposit: float = Field(ge=1000)
    password: str = Field(min_length=6)

    @field_validator("full_name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        return " ".join(v.split())


class TransactionCreate(BaseModel):
    sender_id: str
    receiver_id: str
    amount: float = Field(gt=0, le=10_000_000)
    mode: Mode = "UPI"
    note: str | None = Field(default=None, max_length=140)


class CaseStatusUpdate(BaseModel):
    status: CaseStatus
    note: str = Field(min_length=3, max_length=2000)
    analyst: str = Field(default="FIU Analyst", max_length=80)
    current_version: int = Field(ge=0)
