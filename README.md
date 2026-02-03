# Agenda • Studio de Beleza (FastAPI + SQLite + PWA)

App responsivo (mobile-first) para agendamento de serviços de beleza, com calendário e horários.

## ✅ Recursos
- Calendário mensal com:
  - **Verde**: dia com horários disponíveis
  - **Vermelho**: dia lotado
  - **Cinza**: dia fechado (configurável)
- Lista de horários por dia
- Formulário com Nome + WhatsApp
- Banco SQLite local (arquivo)
- PWA (instalável no celular)

---

## Rodar localmente (VS Code)

### 1) Criar ambiente e instalar
```bash
python -m venv .venv
# Windows:
.venv\\Scripts\\activate
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
```

### 2) Executar
```bash
uvicorn app.main:app --reload
```

Abra: http://127.0.0.1:8000

---

## Configurações (opcionais)

### Horários do dia
Você pode definir via variável de ambiente `TIME_SLOTS`:
```bash
TIME_SLOTS="09:00,10:00,11:00,14:00,15:00,16:00,17:00"
```

### Dia(s) fechado(s)
`CLOSED_WEEKDAYS` (0=segunda ... 6=domingo). Padrão: domingo (6)
```bash
CLOSED_WEEKDAYS="6"
```

### Admin (listar agendamentos do dia)
Defina um token:
```bash
ADMIN_TOKEN="minha_senha_forte"
```
Depois consulte:
`/api/admin/bookings?date_str=2026-02-20&token=minha_senha_forte`

---

## PWA: ícones
Coloque seus ícones em:
`static/icons/icon-192.png` e `static/icons/icon-512.png`

---

## Deploy (para gerar seu “link público”)
Você pode publicar em plataformas como Render, Railway ou Fly.io.
Veja instruções no chat (ou use a documentação oficial das plataformas).


## Admin (visualizar agendamentos)
1) Defina `ADMIN_TOKEN` (uma senha) no ambiente do servidor.
2) Acesse: `/admin` e digite o token.
3) Escolha a data e clique em **Carregar**.

Também existe a API:
`/api/admin/bookings?date_str=YYYY-MM-DD&token=SEU_TOKEN`
