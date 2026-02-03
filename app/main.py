import os
import re
from datetime import date, datetime, timedelta
from typing import List, Dict, Any

from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, Field

from .db import db, init_db

APP_NAME = os.getenv("APP_NAME", "Agenda • Studio de Beleza")

# Configure seus horários aqui:
TIME_SLOTS = os.getenv(
    "TIME_SLOTS",
    "09:00,10:00,11:00,14:00,15:00,16:00,17:00"
).split(",")

# Dias fechados (0=segunda ... 6=domingo). Ex.: fechado domingo:
CLOSED_WEEKDAYS = os.getenv("CLOSED_WEEKDAYS", "6")  # default: domingo
CLOSED_WEEKDAYS = {int(x.strip()) for x in CLOSED_WEEKDAYS.split(",") if x.strip() != ""}

PHONE_RE = re.compile(r"^[0-9()+\-\s]{8,20}$")

app = FastAPI(title=APP_NAME)

app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")


class BookingIn(BaseModel):
    date: str = Field(..., examples=["2026-02-20"])
    time: str = Field(..., examples=["14:00"])
    service_id: int
    name: str = Field(..., min_length=2, max_length=60)
    phone: str = Field(..., min_length=8, max_length=20)
    notes: str | None = Field(default=None, max_length=200)


@app.on_event("startup")
def startup():
    init_db()
    seed_services()


def seed_services():
    services = [
        ("Sobrancelha designer", 3500, 40),
        ("Sobrancelha designer + rena", 5000, 60),
        ("Unha em gel", 7000, 90),
        ("Unha em gel alongamento", 10000, 120),
    ]
    with db() as conn:
        for name, price_cents, duration_min in services:
            conn.execute(
                "INSERT OR IGNORE INTO services(name, price_cents, duration_min) VALUES (?, ?, ?)",
                (name, price_cents, duration_min),
            )


@app.get("/", response_class=HTMLResponse)
def index(request: Request):
    return templates.TemplateResponse(
        "index.html",
        {"request": request, "app_name": APP_NAME},
    )

@app.get("/admin", response_class=HTMLResponse)
def admin_page(request: Request):
    # Página para a dona visualizar agendamentos (exige ADMIN_TOKEN configurado no servidor)
    return templates.TemplateResponse(
        "admin.html",
        {"request": request, "app_name": APP_NAME},
    )



@app.get("/healthz")
def health():
    return {"ok": True}


@app.get("/api/services")
def get_services():
    with db() as conn:
        rows = conn.execute("SELECT id, name, price_cents, duration_min FROM services ORDER BY id").fetchall()
    return [
        {
            "id": r["id"],
            "name": r["name"],
            "price": f"R$ {r['price_cents']/100:.2f}".replace(".", ","),
            "price_cents": r["price_cents"],
            "duration_min": r["duration_min"],
        }
        for r in rows
    ]


def _date_range(start: date, end: date) -> List[date]:
    days = []
    cur = start
    while cur < end:
        days.append(cur)
        cur += timedelta(days=1)
    return days


def _is_closed(d: date) -> bool:
    return d.weekday() in CLOSED_WEEKDAYS


@app.get("/api/availability")
def availability(start: str, end: str):
    """
    Retorna status por dia no intervalo [start, end).
    - green: há horários disponíveis
    - red: dia lotado
    - gray: dia fechado
    """
    try:
        d0 = date.fromisoformat(start)
        d1 = date.fromisoformat(end)
    except ValueError:
        raise HTTPException(status_code=400, detail="Formato de data inválido. Use YYYY-MM-DD.")

    total = len(TIME_SLOTS)

    with db() as conn:
        out = []
        for d in _date_range(d0, d1):
            ds = d.isoformat()

            if _is_closed(d):
                out.append({"date": ds, "status": "gray", "available": 0, "total": total})
                continue

            booked = conn.execute(
                "SELECT COUNT(*) AS c FROM bookings WHERE date = ?",
                (ds,),
            ).fetchone()["c"]

            available = max(total - booked, 0)
            status = "red" if available == 0 else "green"
            out.append({"date": ds, "status": status, "available": available, "total": total})

    return out


@app.get("/api/slots")
def slots(date_str: str):
    """
    Lista os horários do dia, marcando os ocupados.
    """
    try:
        d = date.fromisoformat(date_str)
    except ValueError:
        raise HTTPException(status_code=400, detail="Formato de data inválido. Use YYYY-MM-DD.")

    if _is_closed(d):
        return {"date": date_str, "closed": True, "slots": []}

    with db() as conn:
        booked = {
            r["time"]
            for r in conn.execute("SELECT time FROM bookings WHERE date = ?", (date_str,)).fetchall()
        }

    slots = [{"time": t, "available": (t not in booked)} for t in TIME_SLOTS]
    return {"date": date_str, "closed": False, "slots": slots}


@app.post("/api/book")
def book(payload: BookingIn):
    # validações
    try:
        d = date.fromisoformat(payload.date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Data inválida.")

    if d < date.today():
        raise HTTPException(status_code=400, detail="Não é possível agendar no passado.")

    if _is_closed(d):
        raise HTTPException(status_code=400, detail="Este dia está fechado para agendamentos.")

    if payload.time not in TIME_SLOTS:
        raise HTTPException(status_code=400, detail="Horário inválido.")

    phone = payload.phone.strip()
    if not PHONE_RE.match(phone):
        raise HTTPException(status_code=400, detail="Telefone/WhatsApp inválido.")

    now = datetime.utcnow().isoformat(timespec="seconds") + "Z"

    try:
        with db() as conn:
            # garante que o serviço exista
            svc = conn.execute("SELECT id, name, price_cents FROM services WHERE id=?", (payload.service_id,)).fetchone()
            if not svc:
                raise HTTPException(status_code=400, detail="Serviço inválido.")

            conn.execute(
                """
                INSERT INTO bookings(date, time, service_id, customer_name, customer_phone, notes, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (payload.date, payload.time, payload.service_id, payload.name.strip(), phone, payload.notes, now),
            )
            booking_id = conn.execute("SELECT last_insert_rowid() AS id").fetchone()["id"]
    except Exception as e:
        # Conflito de horário (UNIQUE(date,time))
        msg = str(e).lower()
        if "unique" in msg or "constraint" in msg:
            raise HTTPException(status_code=409, detail="Esse horário acabou de ser reservado. Escolha outro.")
        raise

    return {
        "ok": True,
        "booking_id": booking_id,
        "date": payload.date,
        "time": payload.time,
        "service": {"id": svc["id"], "name": svc["name"], "price_cents": svc["price_cents"]},
    }


# Admin simples (opcional): lista agendamentos por dia
ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "")

@app.get("/api/admin/bookings")
def admin_bookings(date_str: str, token: str):
    if not ADMIN_TOKEN or token != ADMIN_TOKEN:
        raise HTTPException(status_code=401, detail="Não autorizado.")

    with db() as conn:
        rows = conn.execute(
            """
            SELECT b.id, b.date, b.time, s.name AS service, b.customer_name, b.customer_phone, b.notes, b.created_at
            FROM bookings b
            JOIN services s ON s.id = b.service_id
            WHERE b.date = ?
            ORDER BY b.time
            """,
            (date_str,),
        ).fetchall()

    return [{"id": r["id"], "date": r["date"], "time": r["time"], "service": r["service"],
             "name": r["customer_name"], "phone": r["customer_phone"], "notes": r["notes"], "created_at": r["created_at"]}
            for r in rows]
