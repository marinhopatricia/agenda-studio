let selectedService = null;
let selectedDate = null;
let selectedTime = null;

const servicesEl = document.getElementById("services");
const slotsEl = document.getElementById("slots");
const statusEl = document.getElementById("status");
const confirmBtn = document.getElementById("confirmBtn");

function setStatus(msg, tone="muted"){
  statusEl.textContent = msg || "";
  statusEl.style.color = tone === "ok" ? "#18a86b" : tone === "bad" ? "#e5396b" : "#6a5f73";
}

function enableConfirm(){
  confirmBtn.disabled = !(selectedService && selectedDate && selectedTime);
}

function formatPt(dateIso){
  // YYYY-MM-DD -> DD/MM/YYYY
  const [y,m,d] = dateIso.split("-");
  return `${d}/${m}/${y}`;
}

async function loadServices(){
  const res = await fetch("/api/services");
  const data = await res.json();

  servicesEl.innerHTML = "";
  data.forEach(svc => {
    const card = document.createElement("div");
    card.className = "service";
    card.tabIndex = 0;
    card.innerHTML = `
      <div>
        <div class="name">${svc.name}</div>
        <div class="meta">Duração média: ${svc.duration_min} min</div>
      </div>
      <div class="price">${svc.price}</div>
    `;
    card.addEventListener("click", () => {
      document.querySelectorAll(".service").forEach(el => el.classList.remove("active"));
      card.classList.add("active");
      selectedService = svc;
      setStatus(`Serviço selecionado: ${svc.name}`, "ok");
      enableConfirm();
    });
    servicesEl.appendChild(card);
  });
}

async function loadSlots(dateIso){
  selectedDate = dateIso;
  selectedTime = null;
  enableConfirm();

  slotsEl.innerHTML = "";
  setStatus(`Carregando horários de ${formatPt(dateIso)}...`);

  const res = await fetch(`/api/slots?date_str=${encodeURIComponent(dateIso)}`);
  const data = await res.json();

  if (data.closed){
    setStatus("Esse dia está fechado para agendamentos.", "bad");
    return;
  }

  setStatus(`Selecione um horário para ${formatPt(dateIso)}.`);
  data.slots.forEach(s => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "slot";
    b.textContent = s.time;

    if (!s.available){
      b.setAttribute("aria-disabled","true");
      b.disabled = true;
    }

    b.addEventListener("click", () => {
      document.querySelectorAll(".slot").forEach(el => el.classList.remove("active"));
      b.classList.add("active");
      selectedTime = s.time;
      setStatus(`Data: ${formatPt(dateIso)} • Horário: ${s.time}`, "ok");
      enableConfirm();
    });

    slotsEl.appendChild(b);
  });
}

function makeCalendar(){
  const el = document.getElementById("calendar");

  const calendar = new FullCalendar.Calendar(el, {
    locale: "pt-br",
    initialView: "dayGridMonth",
    height: "auto",
    fixedWeekCount: false,
    selectable: false,
    dayMaxEvents: true,
    headerToolbar: { left: "prev,next", center: "title", right: "" },

    datesSet: async (info) => {
      // Buscar disponibilidade para o range visível
      const start = info.startStr.slice(0,10);
      const end = info.endStr.slice(0,10);

      const res = await fetch(`/api/availability?start=${start}&end=${end}`);
      const days = await res.json();

      // Remover eventos anteriores e colocar novos backgrounds
      calendar.getEvents().forEach(e => e.remove());

      days.forEach(d => {
        // pintar o dia inteiro com base no status
        calendar.addEvent({
          start: d.date,
          end: d.date,
          allDay: true,
          display: "background",
          classNames: [d.status === "green" ? "bg-green" : d.status === "red" ? "bg-red" : "bg-gray"]
        });
      });
    },

    dateClick: (info) => {
      const dateIso = info.dateStr; // YYYY-MM-DD
      loadSlots(dateIso);
    },
  });

  calendar.render();
}

async function setupForm(){
  const form = document.getElementById("bookingForm");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!(selectedService && selectedDate && selectedTime)) return;

    const name = document.getElementById("name").value.trim();
    const phone = document.getElementById("phone").value.trim();
    const notes = document.getElementById("notes").value.trim();

    setStatus("Confirmando agendamento...");

    try{
      const res = await fetch("/api/book", {
        method: "POST",
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify({
          date: selectedDate,
          time: selectedTime,
          service_id: selectedService.id,
          name,
          phone,
          notes: notes || null
        })
      });

      const data = await res.json();
      if (!res.ok){
        setStatus(data.detail || "Erro ao agendar.", "bad");
        return;
      }

      setStatus(`✅ Agendado! ${formatPt(data.date)} às ${data.time} • ${selectedService.name}`, "ok");

      // reset seleção de horário e recarregar slots do dia (pra atualizar)
      await loadSlots(selectedDate);

      // opcional: limpar observações
      document.getElementById("notes").value = "";
    }catch(err){
      setStatus("Falha de conexão. Tente novamente.", "bad");
    }
  });
}

(async function init(){
  await loadServices();
  makeCalendar();
  setupForm();
})();
