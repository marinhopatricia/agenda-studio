function $(id){ return document.getElementById(id); }

const tokenEl = $("token");
const dateEl = $("date");
const statusEl = $("status");
const rowsEl = $("rows");
const loadBtn = $("loadBtn");
const exportBtn = $("exportBtn");
const kpiCount = $("kpiCount");
const kpiPhone = $("kpiPhone");

function setStatus(msg, tone="muted"){
  statusEl.textContent = msg || "";
  statusEl.style.color = tone === "ok" ? "#18a86b" : tone === "bad" ? "#e5396b" : "#6a5f73";
}

function isoToday(){
  const d = new Date();
  const pad = (n)=>String(n).padStart(2,"0");
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
}

function escapeHtml(s){
  return (s ?? "").toString()
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#039;");
}

let lastData = [];
function render(data){
  lastData = data;
  kpiCount.textContent = String(data.length);
  kpiPhone.textContent = data.length ? data[data.length-1].phone : "—";

  if (!data.length){
    rowsEl.innerHTML = `<tr><td colspan="5" class="small">Nenhum agendamento para este dia.</td></tr>`;
    exportBtn.disabled = true;
    return;
  }

  rowsEl.innerHTML = data.map(r => `
    <tr>
      <td>${escapeHtml(r.time)}</td>
      <td>${escapeHtml(r.service)}</td>
      <td>${escapeHtml(r.name)}</td>
      <td>${escapeHtml(r.phone)}</td>
      <td>${escapeHtml(r.notes || "")}</td>
    </tr>
  `).join("");

  exportBtn.disabled = false;
}

async function load(){
  const token = tokenEl.value.trim();
  const date = dateEl.value;
  if (!token){ setStatus("Informe o token do admin.", "bad"); return; }
  if (!date){ setStatus("Escolha uma data.", "bad"); return; }

  // salva localmente para facilitar
  localStorage.setItem("admin_token", token);

  setStatus("Carregando agendamentos...");
  rowsEl.innerHTML = `<tr><td colspan="5" class="small">Carregando…</td></tr>`;
  exportBtn.disabled = true;

  try{
    const res = await fetch(`/api/admin/bookings?date_str=${encodeURIComponent(date)}&token=${encodeURIComponent(token)}`);
    const data = await res.json();
    if (!res.ok){
      setStatus(data.detail || "Falha ao carregar.", "bad");
      rowsEl.innerHTML = `<tr><td colspan="5" class="small">Sem dados.</td></tr>`;
      return;
    }
    setStatus(`✅ ${data.length} agendamento(s) em ${date.split("-").reverse().join("/")}.`, "ok");
    render(data);
  }catch(e){
    setStatus("Falha de conexão.", "bad");
    rowsEl.innerHTML = `<tr><td colspan="5" class="small">Sem dados.</td></tr>`;
  }
}

function exportCSV(){
  if (!lastData.length) return;
  const headers = ["Hora","Servico","Cliente","Whatsapp","Observacoes"];
  const lines = [headers.join(",")].concat(
    lastData.map(r => [
      r.time, r.service, r.name, r.phone, (r.notes || "")
    ].map(v => `"${String(v).replaceAll('"','""')}"`).join(","))
  );

  const blob = new Blob([lines.join("\n")], {type:"text/csv;charset=utf-8"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const d = dateEl.value || isoToday();
  a.download = `agendamentos_${d}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

loadBtn.addEventListener("click", load);
exportBtn.addEventListener("click", exportCSV);

(function init(){
  dateEl.value = isoToday();
  const saved = localStorage.getItem("admin_token");
  if (saved) tokenEl.value = saved;
  setStatus("Digite o token e clique em Carregar.");
})();
