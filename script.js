import { supabase } from "./supabase-config.js";
import { verificarAcesso, sairDoSistema } from "./auth.js";

let usuarioAtual = null;
let perfilAtual = null;
let toastTimeoutId = null;
let tipoResiduoSelecionado = null;
let iconeResiduoSelecionado = null;
let pedidosData = [];
let filtroAtual = "todos";
let canalRealtimeCidadao = null;
let sincronizacaoEmAndamento = false;
let logoutEmAndamento = false;
let calendarInitialized = false;
let calendarIntervalId = null;

const DIAS_COLETA_SETOR = { A: [1, 3, 5], B: [2, 4, 6] };
const DIAS_JARDIM_MADEIRA = [5];

const mapaIconesResiduo = {
  "móveis velhos": "fa-couch", "moveis velhos": "fa-couch",
  "móveis / eletrodomésticos": "fa-couch", "moveis / eletrodomesticos": "fa-couch",
  "entulho": "fa-trowel-bricks", "entulho de obra (sacos)": "fa-trowel-bricks",
  "eletrônicos": "fa-bolt", "eletronicos": "fa-bolt",
  "lixo eletrônico": "fa-bolt", "lixo eletronico": "fa-bolt",
  "poda de árvore": "fa-tree", "poda de arvore": "fa-tree", "poda de jardim": "fa-tree",
  "papel": "img/papel.png", "plástico": "img/plastico.png", "plastico": "img/plastico.png",
  "vidro": "img/vidro.png", "metal": "img/metal.png",
  "eletrónico": "img/eletronico.png", "eletrônico": "img/eletronico.png",
  "madeira": "img/madeira.png", "radioativos": "img/radioativo.png",
  "orgânico": "img/organico.png", "organico": "img/organico.png", "jardim": "img/jardim.png"
};

const ITENS_POR_RESIDUO = {
  Papel: ["Caixas de papelão", "Jornais e revistas", "Folhas / cadernos", "Embalagens longa vida", "Outro"],
  Plástico: ["Garrafas PET", "Sacolas e filmes", "Embalagens de limpeza", "Potes / móveis plásticos", "Outro"],
  Vidro: ["Garrafas", "Potes de conserva", "Vidros de janela", "Cacos embalados", "Outro"],
  Metal: ["Latinhas", "Latas de aço", "Ferragens / canos", "Fios e peças metálicas", "Outro"],
  Eletrônico: ["TV / monitor", "Celular / tablet", "Geladeira / fogão", "Cabos, pilhas e baterias", "Outro"],
  Madeira: ["Móveis desmontados", "Pallets / caixotes", "Tábuas e sarrafos", "Restos de madeira", "Outro"],
  Radioativos: ["Equipamento sinalizado", "Detector / sensor antigo", "Material controlado", "Outro"],
  Orgânico: ["Restos de alimentos", "Cascas e borra de café", "Sacos de lixo orgânico", "Outro"],
  Jardim: ["Folhas secas", "Galhos e podas", "Grama cortada", "Restos de plantas", "Outro"]
};

const monthNames = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];
const dayNames = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
const diasSemanaExtenso = [
  "Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira",
  "Quinta-feira", "Sexta-feira", "Sábado"
];

let today = new Date();
let referenceDate = new Date(today);
const sampleEvents = {};

const escapeHTML = (valor = "") => String(valor)
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

const normalizarTexto = (txt = "") => String(txt)
  .toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

const isImagemResiduo = (valor = "") =>
  valor.includes("/") || /\.(png|jpg|jpeg|webp|svg)$/i.test(valor.trim());

const obterIconePorTipo = (tipo, iconeExplicit = null) =>
  iconeExplicit || mapaIconesResiduo[normalizarTexto(tipo)] || "fa-box-archive";

const isPedidoConcluido = (pedido) =>
  ["concluído", "concluido"].includes(normalizarTexto(pedido?.status));

function formatDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function isSameDate(d1, d2) {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

function formatarDataBR(dataISO) {
  if (typeof dataISO === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dataISO)) {
    const [, mes, dia] = dataISO.split("-");
    return `${dia}/${mes}`;
  }
  return "Hoje";
}

function formatarDiaColeta(dataObj, fallbackTexto) {
  if (!dataObj) return fallbackTexto ? `Será pego em: ${fallbackTexto}` : "A confirmar";
  const hojeZero = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const alvoZero = new Date(dataObj.getFullYear(), dataObj.getMonth(), dataObj.getDate());
  const diffDias = Math.round((alvoZero - hojeZero) / 86400000);
  const diaMes = `${String(dataObj.getDate()).padStart(2, "0")}/${String(dataObj.getMonth() + 1).padStart(2, "0")}`;
  if (diffDias === 0) return `Hoje (${diaMes}) • Será pego hoje`;
  if (diffDias === 1) return `Amanhã (${diaMes}) • Será pego amanhã`;
  if (diffDias > 1) return `Será pego em ${dayNames[dataObj.getDay()]}, ${diaMes}`;
  return `Solicitado em: ${diaMes}`;
}

function formatarMetaProximaColeta(dataObj, fallbackTexto) {
  const turno = new Date().getHours() < 12 ? "Manhã" : "Tarde";
  if (!dataObj) return fallbackTexto ? `${fallbackTexto} • ${turno}` : `A confirmar • ${turno}`;
  const diaMes = `${String(dataObj.getDate()).padStart(2, "0")}/${String(dataObj.getMonth() + 1).padStart(2, "0")}`;
  return `${diasSemanaExtenso[dataObj.getDay()]}, ${diaMes} • ${turno}`;
}

export async function buscarDadosPorCep(cepBruto) {
  const cep = String(cepBruto || "").replace(/\D/g, "");
  if (cep.length !== 8) return null;
  try {
    const resp = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
    const data = await resp.json();
    if (data.erro) return null;
    return {
      cep: data.cep, endereco: data.logradouro || "", bairro: data.bairro || "",
      cidade: data.localidade || "", uf: data.uf || "", cidade_ibge: data.ibge || ""
    };
  } catch (err) {
    console.warn("Falha ao consultar ViaCEP:", err);
    return null;
  }
}

function mostrarToast(mensagem, tipo = "info") {
  let toast = document.getElementById("ecocoleta-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "ecocoleta-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.style.cssText = [
      "position:fixed", "left:50%", "bottom:84px",
      "transform:translateX(-50%) translateY(12px)", "z-index:9999",
      "max-width:90vw", "padding:10px 16px", "border-radius:10px",
      "font-size:13px", "font-weight:600", "color:#ffffff",
      "background:rgba(18,29,40,0.96)", "border:1px solid #00d26a",
      "box-shadow:0 8px 24px rgba(0,0,0,0.45)", "opacity:0",
      "pointer-events:none", "transition:opacity 0.2s ease,transform 0.2s ease"
    ].join(";");
    document.body.appendChild(toast);
  }
  toast.style.borderColor = tipo === "erro" ? "#ef4444" : tipo === "aviso" ? "#f59e0b" : "#00d26a";
  toast.textContent = mensagem;
  requestAnimationFrame(() => {
    toast.style.opacity = "1";
    toast.style.transform = "translateX(-50%) translateY(0)";
  });
  if (toastTimeoutId) clearTimeout(toastTimeoutId);
  toastTimeoutId = setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(-50%) translateY(12px)";
  }, 2800);
}

export function goToScreen(screenId) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  document.getElementById(screenId)?.classList.add("active");
  document.querySelectorAll(".bottom-nav .nav-btn").forEach((btn) => {
    const match =
      (btn.dataset.screen || "") === screenId ||
      (btn.getAttribute("onclick") || "").includes(screenId);
    btn.classList.toggle("active", match);
  });
  if (screenId === "screen-pontos" || screenId === "screen-recompensas") {
    void renderizarCentralPontos();
  }
}

export function switchTab(button, screenId) {
  document.querySelectorAll(".bottom-nav .nav-btn").forEach((btn) => btn.classList.remove("active"));
  button?.classList.add("active");
  goToScreen(screenId);
}

export function atualizarItensReporte() {
  const selectResiduo = document.getElementById("tipoResiduo");
  const grupoOutroItem = document.getElementById("grupoOutroItem");
  const inputOutro = document.getElementById("outroItemReporte");
  if (!selectResiduo || !grupoOutroItem) return;
  if (selectResiduo.value) {
    grupoOutroItem.hidden = false;
    const sugestoes = ITENS_POR_RESIDUO[selectResiduo.value] || [];
    if (inputOutro && sugestoes.length) {
      inputOutro.placeholder = `Ex: ${sugestoes.slice(0, 3).join(", ")}...`;
    }
  } else {
    grupoOutroItem.hidden = true;
    if (inputOutro) inputOutro.value = "";
  }
}

function extrairDadosBotao(btn) {
  if (!btn) return null;
  const spanText = btn.querySelector("span");
  const nome = btn.dataset.residuo?.trim() || (spanText ? spanText.innerText.trim() : btn.innerText.trim());
  const imgEl = btn.querySelector("img");
  const icone =
    btn.dataset.icone?.trim() ||
    (imgEl?.getAttribute("src") ? imgEl.getAttribute("src").trim() : null) ||
    obterIconePorTipo(nome);
  return { nome, icone };
}

export function podeSolicitarHoje(tipoResiduo, setor, dataBase = new Date()) {
  const amanha = new Date(dataBase);
  amanha.setDate(amanha.getDate() + 1);
  const diaAmanha = amanha.getDay();
  const tipo = normalizarTexto(tipoResiduo);

  if (tipo.includes("jardim") || tipo.includes("madeira") || tipo.includes("poda")) {
    const liberado = DIAS_JARDIM_MADEIRA.includes(diaAmanha);
    return {
      liberado,
      motivo: liberado
        ? "Coleta de Jardim/Madeira amanhã (sexta-feira)."
        : "Jardim e Madeira: liberado apenas na quinta-feira (coleta na sexta)."
    };
  }

  const diasDoSetor = DIAS_COLETA_SETOR[setor];
  if (!diasDoSetor) return { liberado: true, motivo: "Setor não definido para esta rua." };

  const liberado = diasDoSetor.includes(diaAmanha);
  return {
    liberado,
    motivo: liberado
      ? `Coleta do Setor ${setor} amanhã.`
      : setor === "A"
        ? "Setor A: solicite domingo, terça ou quinta (coleta seg/qua/sex)."
        : "Setor B: solicite segunda, quarta ou sexta (coleta ter/qui/sáb)."
  };
}

export function aplicarRegraDiasNosBotoes(setorUsuario = perfilAtual?.setor || null) {
  document.querySelectorAll(".tiporesiduo button").forEach((btn) => {
    const dados = extrairDadosBotao(btn);
    const { liberado, motivo } = podeSolicitarHoje(dados?.nome, setorUsuario);
    btn.disabled = !liberado;
    btn.classList.toggle("btn-bloqueado", !liberado);
    btn.title = motivo;
  });
}

export function ativarBotao(eventOrElement) {
  eventOrElement?.preventDefault?.();
  const origem = eventOrElement?.currentTarget || eventOrElement?.target || eventOrElement || this;
  const clickedBtn = origem?.closest ? origem.closest(".tiporesiduo button") : null;
  if (!clickedBtn) return;
  if (clickedBtn.disabled || clickedBtn.classList.contains("btn-bloqueado")) {
    if (clickedBtn.title) mostrarToast(clickedBtn.title, "aviso");
    return;
  }
  document.querySelectorAll(".tiporesiduo button").forEach((btn) => {
    btn.classList.remove("selected");
    btn.setAttribute("aria-pressed", "false");
  });
  clickedBtn.classList.add("selected");
  clickedBtn.setAttribute("aria-pressed", "true");
  const dados = extrairDadosBotao(clickedBtn);
  if (dados) {
    tipoResiduoSelecionado = dados.nome;
    iconeResiduoSelecionado = dados.icone;
    const hiddenInput = document.getElementById("tipo-residuo-selecionado");
    if (hiddenInput) hiddenInput.value = dados.nome;
  }
}

function getStorageKeyPedidos() {
  return usuarioAtual?.id ? `pedidos_${usuarioAtual.id}` : "pedidos_convidado";
}

function salvarPedidosUsuario() {
  try { localStorage.setItem(getStorageKeyPedidos(), JSON.stringify(pedidosData)); } catch {}
}

function mapearRegistroBancoParaPedido(row) {
  const dataISO = row.preferred_date || formatDateKey(today);
  const tipo = row.tipo_residuo || "Resíduo";
  return {
    id: row.id, tipo, data: formatarDataBR(dataISO), dataISO,
    status: row.status || "Pendente", icone: obterIconePorTipo(tipo),
    observacao: row.notes || "", origem: row.origem || "agendamento"
  };
}

async function carregarPedidosUsuario() {
  if (usuarioAtual?.id) {
    const { data, error } = await supabase
      .from("pontos_coleta")
      .select("id, tipo_residuo, preferred_date, notes, origem, status, created_at")
      .eq("user_id", usuarioAtual.id)
      .order("created_at", { ascending: false });
    if (!error && Array.isArray(data)) {
      pedidosData = data.map(mapearRegistroBancoParaPedido);
      salvarPedidosUsuario();
      return;
    }
  }
  try {
    const salvos = JSON.parse(localStorage.getItem(getStorageKeyPedidos()));
    pedidosData = Array.isArray(salvos) ? salvos : [];
  } catch { pedidosData = []; }
}

const getStatusMeta = (pedido) => {
  const st = normalizarTexto(pedido?.status || "Pendente");
  if (st === "concluido") return { classeBadge: "status-confirmed", icone: "fa-check", corCalendario: "blue" };
  if (st === "em coleta") return { classeBadge: "status-confirmed", icone: "fa-truck", corCalendario: "yellow" };
  return { classeBadge: "status-pending", icone: "fa-clock", corCalendario: "green" };
};

function normalizarDataPedido(pedido) {
  if (pedido?.dataISO && /^\d{4}-\d{2}-\d{2}$/.test(pedido.dataISO)) {
    const [y, m, d] = pedido.dataISO.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  if (typeof pedido?.data === "string" && /^\d{2}\/\d{2}$/.test(pedido.data.trim())) {
    const [d, m] = pedido.data.trim().split("/").map(Number);
    const base = new Date(today);
    const cand = new Date(base.getFullYear(), m - 1, d);
    if (cand < new Date(base.getFullYear(), base.getMonth(), base.getDate() - 7)) {
      cand.setFullYear(base.getFullYear() + 1);
    }
    return cand;
  }
  return null;
}

function atualizarMetricasPerfil(pedidos = pedidosData) {
  const lista = Array.isArray(pedidos) ? pedidos : [];
  const elTotal = document.getElementById("qts-solicitacao") || document.querySelector('label[for="qts-solicitacao"]');
  const elPontos = document.getElementById("pontoeco") || document.querySelector('label[for="pontoeco"]');
  const elRec = document.getElementById("reciclagem") || document.querySelector('label[for="reciclagem"]');
  const concluidos = lista.filter(isPedidoConcluido).length;
  const total = lista.length;
  const pontos = Number.isFinite(Number(perfilAtual?.pontos_eco))
    ? Number(perfilAtual.pontos_eco)
    : concluidos * 20;
  if (elTotal) elTotal.textContent = String(total);
  if (elPontos) elPontos.textContent = String(pontos);
  if (elRec) elRec.textContent = `${total === 0 ? 0 : Math.round((concluidos / total) * 100)}%`;
}

function renderizarIconePedido(icone, tipo, isPendente) {
  const cls = isPendente ? "iconn" : "icon";
  const resolved = obterIconePorTipo(tipo, icone);
  if (isImagemResiduo(resolved)) {
    return `<img src="${escapeHTML(resolved)}" alt="${escapeHTML(tipo)}" class="pedido-icone ${cls}">`;
  }
  const fa = resolved.startsWith("fa-") ? resolved : `fa-${resolved}`;
  return `<i class="fa-solid ${escapeHTML(fa)} pedido-icone ${cls}" aria-hidden="true"></i>`;
}

function renderizarAtividadesRecentes() {
  const el = document.getElementById("atividadesRecentesList");
  if (!el) return;
  if (!pedidosData.length) { el.innerHTML = ""; return; }
  el.innerHTML = pedidosData.slice(0, 3).map((p) => {
    const meta = getStatusMeta(p);
    return `<div class="schedule-item"><div class="icon-info">${renderizarIconePedido(p.icone, p.tipo, normalizarTexto(p.status) === "pendente")}<div><p class="schedule-title">${escapeHTML(p.tipo)}</p><p class="schedule-time">Solicitado em: ${escapeHTML(p.data)}</p></div></div><span class="badge-status ${meta.classeBadge}">${escapeHTML(p.status)} <i class="fa-solid ${meta.icone}" aria-hidden="true"></i></span></div>`;
  }).join("");
}

function renderizarProximaColeta() {
  const container = document.getElementById("proximaColetaList") || document.querySelector(".schedules-list");
  const secao = container?.closest(".proxima-recolha, .card-recolha") || null;
  if (!container) return;
  const hojeZero = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const ativos = pedidosData
    .filter((p) => !isPedidoConcluido(p))
    .map((p) => ({ pedido: p, dataObj: normalizarDataPedido(p) }))
    .sort((a, b) => (!a.dataObj ? 1 : !b.dataObj ? -1 : a.dataObj - b.dataObj));
  if (!ativos.length) { container.innerHTML = ""; if (secao) secao.style.display = "none"; return; }
  if (secao) secao.style.display = "";
  const { pedido, dataObj } = ativos.find((i) => i.dataObj && i.dataObj >= hojeZero) || ativos[0];
  const meta = getStatusMeta(pedido);
  const tituloEl = document.getElementById("proximaColetaTitulo");
  const metaEl = document.getElementById("proximaColetaMeta");
  const chipEl = secao?.querySelector(".proxima-chip");
  const hojeEl = secao?.querySelector(".today");
  const iconeImgEl = secao?.querySelector(".proxima-icone");
  if (tituloEl) tituloEl.textContent = pedido.tipo || "Coleta";
  if (metaEl) metaEl.textContent = formatarMetaProximaColeta(dataObj, pedido.data);
  if (chipEl) chipEl.textContent = `#${(pedido.tipo || "Reciclagem").split("/")[0].trim().replace(/\s+/g, "")}`;
  if (hojeEl) {
    hojeEl.classList.remove("is-tomorrow");
    if (dataObj) {
      const diff = Math.round((new Date(dataObj.getFullYear(), dataObj.getMonth(), dataObj.getDate()) - hojeZero) / 86400000);
      hojeEl.textContent = diff === 0 ? "Hoje na sua rua" : diff === 1 ? "Amanhã na sua rua" : formatarDiaColeta(dataObj, pedido.data);
      if (diff === 1) hojeEl.classList.add("is-tomorrow");
    } else {
      hojeEl.textContent = formatarDiaColeta(null, pedido.data);
    }
  }
  if (iconeImgEl) {
    const res = obterIconePorTipo(pedido.tipo, pedido.icone);
    iconeImgEl.src = isImagemResiduo(res) ? res : "img/iconhome.png";
  }
  container.innerHTML = `<span class="badge-status ${meta.classeBadge}" data-pickup-date="${dataObj ? formatDateKey(dataObj) : ""}">${escapeHTML(pedido.status)} <i class="fa-solid ${meta.icone}" aria-hidden="true"></i></span>`;
}

function ensureTodaySampleEvent() {
  const key = formatDateKey(today);
  if (!sampleEvents[key]) sampleEvents[key] = ["yellow", "green"];
}

function sincronizarEventosCalendario() {
  Object.keys(sampleEvents).forEach((k) => delete sampleEvents[k]);
  ensureTodaySampleEvent();
  pedidosData.forEach((p) => {
    if (isPedidoConcluido(p)) return;
    const d = normalizarDataPedido(p);
    if (!d) return;
    const k = formatDateKey(d);
    sampleEvents[k] = sampleEvents[k] || [];
    const { corCalendario } = getStatusMeta(p);
    if (!sampleEvents[k].includes(corCalendario)) sampleEvents[k].push(corCalendario);
  });
  renderCalendar();
}

export function renderizarPedidos(filtro = filtroAtual) {
  filtroAtual = filtro;
  const lista = document.getElementById("fullRequestsList");
  if (lista) {
    const filtrados = filtro === "todos"
      ? pedidosData
      : pedidosData.filter((p) => normalizarTexto(p.status) === normalizarTexto(filtro));
    lista.innerHTML = filtrados.length
      ? filtrados.map((p) => {
          const meta = getStatusMeta(p);
          const isPendente = normalizarTexto(p.status) === "pendente";
          return `<div class="schedule-item"><div class="icon-info">${renderizarIconePedido(p.icone, p.tipo, isPendente)}<div><p class="schedule-title">${escapeHTML(p.tipo)}</p><p class="schedule-time">Solicitado em: ${escapeHTML(p.data)}</p></div></div><div class="schedule-actions"><span class="badge-status ${meta.classeBadge}">${escapeHTML(p.status)} <i class="fa-solid ${meta.icone}" aria-hidden="true"></i></span><button type="button" class="btn-excluir-pedido" onclick="excluirPedido('${escapeHTML(String(p.id))}')" title="Excluir pedido"><i class="fa-solid fa-trash" aria-hidden="true"></i></button></div></div>`;
        }).join("")
      : `<p style="text-align:center;color:var(--text-gray);font-size:12px;padding:20px;">Nenhum pedido encontrado.</p>`;
  }
  const contador = document.getElementById("pedidos");
  if (contador) contador.innerText = `${pedidosData.length} ${pedidosData.length === 1 ? "pedido" : "pedidos"}`;
  atualizarMetricasPerfil();
  renderizarAtividadesRecentes();
  renderizarProximaColeta();
  sincronizarEventosCalendario();
}

export async function excluirPedido(id) {
  if (usuarioAtual?.id) {
    const { error } = await supabase.from("pontos_coleta").delete().eq("id", id).eq("user_id", usuarioAtual.id);
    if (error) { mostrarToast("Erro ao remover: " + error.message, "erro"); return; }
  }
  pedidosData = pedidosData.filter((p) => String(p.id) !== String(id));
  salvarPedidosUsuario();
  renderizarPedidos(filtroAtual);
  mostrarToast("Pedido removido.");
}

export function filterRequests(status, buttonElement) {
  document.querySelectorAll(".btn-filtro button").forEach((b) => b.classList.remove("active-filter"));
  buttonElement?.classList.add("active-filter");
  renderizarPedidos(status);
}

export async function salvarPedido(event) {
  event.preventDefault();
  const form = event.target;
  const isReport = form?.closest("#screen-reportar") !== null;
  const dataInput = form?.querySelector("#dataPreferencia, #campo-data") || document.getElementById(isReport ? "dataPreferencia" : "campo-data");
  const dataISO = /^\d{4}-\d{2}-\d{2}$/.test(dataInput?.value || "") ? dataInput.value : formatDateKey(today);
  const selectRes = form?.querySelector("#tipoResiduo") || document.getElementById("tipoResiduo");
  const dadosBotao = extrairDadosBotao(form?.querySelector(".tiporesiduo button.selected") || document.querySelector(".tiporesiduo button.selected"));
  let tipoFinal = isReport ? "Denúncia de Lixo" : "Resíduo";
  let iconeFinal = "fa-box-archive";
  if (!isReport && (dadosBotao?.nome || tipoResiduoSelecionado)) {
    tipoFinal = dadosBotao?.nome || tipoResiduoSelecionado;
    iconeFinal = obterIconePorTipo(tipoFinal, dadosBotao?.icone || iconeResiduoSelecionado);
  } else if (selectRes?.value) {
    tipoFinal = selectRes.value.trim();
    iconeFinal = obterIconePorTipo(tipoFinal);
  }
  const outro = isReport ? document.getElementById("outroItemReporte")?.value.trim() : "";
  const obsBase = form?.querySelector("textarea")?.value.trim() || "";
  const observacao = outro ? `Item: ${outro}${obsBase ? " — " + obsBase : ""}` : obsBase;
  const origem = isReport ? "reportar" : "agendamento";
  let novoPedido = { id: Date.now(), tipo: tipoFinal, data: formatarDataBR(dataISO), dataISO, status: "Pendente", icone: iconeFinal, observacao, origem };

  if (usuarioAtual?.id) {
    const { data: inserido, error } = await supabase.from("pontos_coleta").insert([{
      user_id: usuarioAtual.id, tipo_residuo: tipoFinal, preferred_date: dataISO,
      notes: observacao || null, origem, status: "Pendente",
      cep: perfilAtual?.cep || null, cidade: perfilAtual?.cidade || null, uf: perfilAtual?.uf || null,
      cidade_ibge: perfilAtual?.cidade_ibge || "4105607", setor: perfilAtual?.setor || null
    }]).select("id, tipo_residuo, preferred_date, notes, origem, status").single();
    if (error) { mostrarToast("Erro ao enviar: " + error.message, "erro"); return; }
    if (inserido) novoPedido = mapearRegistroBancoParaPedido(inserido);
  }

  pedidosData.unshift(novoPedido);
  salvarPedidosUsuario();
  if (usuarioAtual?.id) await carregarDadosPerfil(usuarioAtual.id, usuarioAtual.email);
  mostrarToast(isReport ? "Notificação enviada! +5 EcoPontos." : "Solicitação agendada! +3 EcoPontos.");
  form?.reset?.();
  const grupoOutro = document.getElementById("grupoOutroItem");
  const inputOutro = document.getElementById("outroItemReporte");
  if (grupoOutro) grupoOutro.hidden = true;
  if (inputOutro) inputOutro.value = "";
  document.querySelectorAll(".tiporesiduo button").forEach((b) => { b.classList.remove("selected"); b.setAttribute("aria-pressed", "false"); });
  tipoResiduoSelecionado = iconeResiduoSelecionado = null;
  renderizarPedidos("todos");
  goToScreen("screen-history");
}

function aplicarFotoAvatar(url) {
  if (!url) return;
  const safe = String(url).replace(/'/g, "%27");
  [document.querySelector(".avatar"), document.querySelector(".avatar-perfil")].forEach((el) => {
    if (el) { el.style.backgroundImage = `url('${safe}')`; el.style.backgroundSize = "cover"; el.style.backgroundPosition = "center"; }
  });
}

async function resolverSetorPorRua(endereco, cidadeIbge) {
  const ruaLimpa = String(endereco || "").split(",")[0].trim();
  const ibge = cidadeIbge || "4105607";
  if (!ruaLimpa) return null;
  const { data, error } = await supabase
    .from("ruas_setores").select("setor")
    .eq("cidade_ibge", ibge).ilike("nome_rua", `%${ruaLimpa}%`)
    .limit(1).maybeSingle();
  return error ? null : data?.setor || null;
}

async function carregarDadosPerfil(userId, emailAuth) {
  const { data: perfil, error } = await supabase
    .from("perfis")
    .select("nome, endereco, cep, cidade, uf, cidade_ibge, setor, avatar_url, pontos_eco")
    .eq("id", userId).single();
  if (error || !perfil) return;
  if (!perfil.setor && perfil.endereco) {
    perfil.setor = await resolverSetorPorRua(perfil.endereco, perfil.cidade_ibge);
  }
  perfilAtual = perfil;
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ""; };
  setVal("nome", perfil.nome); setVal("email", emailAuth); setVal("cep", perfil.cep); setVal("endereco", perfil.endereco);
  const headerNome = document.getElementById("header-nome");
  const headerEnd = document.getElementById("header-endereco");
  const headerCep = document.getElementById("header-cep");
  const cardNome = document.querySelector(".perfil-info");
  const cardEmail = document.querySelector(".perfil-sub");
  if (headerNome && perfil.nome) headerNome.textContent = perfil.nome;
  if (cardNome && perfil.nome) cardNome.textContent = perfil.nome;
  if (headerEnd && perfil.endereco) headerEnd.textContent = perfil.endereco;
  if (headerCep) headerCep.textContent = [perfil.cep, perfil.cidade && `${perfil.cidade}/${perfil.uf}`, perfil.setor && `Setor ${perfil.setor}`].filter(Boolean).join(" • ");
  if (cardEmail && emailAuth) {
    cardEmail.textContent = emailAuth;
    const icon = document.createElement("i"); icon.className = "fa-solid fa-check"; icon.setAttribute("aria-hidden", "true");
    cardEmail.appendChild(icon);
  }
  if (perfil.avatar_url) aplicarFotoAvatar(perfil.avatar_url);
  aplicarRegraDiasNosBotoes(perfilAtual?.setor || null);
  atualizarMetricasPerfil();
}

export async function salvarDadosPerfil(event) {
  event?.preventDefault?.();
  if (!usuarioAtual) return;
  const novoNome = document.getElementById("nome")?.value.trim();
  const novoEmail = document.getElementById("email")?.value.trim();
  const novoCep = document.getElementById("cep")?.value.trim();
  const novoEnd = document.getElementById("endereco")?.value.trim();
  const dadosCep = await buscarDadosPorCep(novoCep);
  const cidadeIbge = dadosCep?.cidade_ibge || perfilAtual?.cidade_ibge || "4105607";
  const setorResolvido = await resolverSetorPorRua(novoEnd || dadosCep?.endereco, cidadeIbge) || perfilAtual?.setor || null;
  const { error } = await supabase.from("perfis").update({
    nome: novoNome, cep: dadosCep?.cep || novoCep || null, endereco: novoEnd || dadosCep?.endereco || null,
    cidade: dadosCep?.cidade || perfilAtual?.cidade || null, uf: dadosCep?.uf || perfilAtual?.uf || null,
    cidade_ibge: cidadeIbge, setor: setorResolvido
  }).eq("id", usuarioAtual.id);
  if (error) { mostrarToast("Erro ao salvar: " + error.message, "erro"); return; }
  if (novoEmail && novoEmail !== usuarioAtual.email) await supabase.auth.updateUser({ email: novoEmail }).catch(() => {});
  await carregarDadosPerfil(usuarioAtual.id, novoEmail || usuarioAtual.email);
  mostrarToast("Alterações salvas!");
}

export async function handleUploadAvatar(event) {
  const file = event.target.files?.[0];
  if (!file || !usuarioAtual) return;
  const preview = URL.createObjectURL(file);
  aplicarFotoAvatar(preview);
  const ext = file.name.split(".").pop() || "png";
  const path = `${usuarioAtual.id}/avatar_${Date.now()}.${ext}`;
  const { error: upErr } = await supabase.storage.from("avatars").upload(path, file, { upsert: true });
  if (upErr) { URL.revokeObjectURL(preview); mostrarToast("Erro ao enviar foto: " + upErr.message, "erro"); return; }
  const novaUrl = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  const { error: dbErr } = await supabase.from("perfis").update({ avatar_url: novaUrl }).eq("id", usuarioAtual.id);
  URL.revokeObjectURL(preview);
  if (dbErr) { mostrarToast("Foto enviada, erro ao salvar.", "aviso"); return; }
  aplicarFotoAvatar(novaUrl);
  mostrarToast("Foto atualizada!");
}

export async function carregarExtratoERecompensas() {
  if (!usuarioAtual?.id) return { extrato: [], recompensas: [], vouchers: [] };
  const [extratoRes, recompensasRes, vouchersRes] = await Promise.all([
    supabase.from("pontos_extrato").select("id, acao, delta, descricao, created_at").eq("user_id", usuarioAtual.id).order("created_at", { ascending: false }).limit(20),
    supabase.from("recompensas").select("id, titulo, descricao, custo_pontos, estoque, estabelecimentos_parceiros(nome, endereco)").eq("ativo", true).order("custo_pontos", { ascending: true }),
    supabase.from("resgates_pontos").select("id, codigo_voucher, pontos_debitados, status, created_at").eq("user_id", usuarioAtual.id).order("created_at", { ascending: false }).limit(10)
  ]);
  return { extrato: extratoRes.data || [], recompensas: recompensasRes.data || [], vouchers: vouchersRes.data || [] };
}

export async function resgatarRecompensaEco(recompensaId) {
  if (!usuarioAtual?.id || !recompensaId) return;
  const { data, error } = await supabase.rpc("resgatar_recompensa", { p_recompensa_id: recompensaId });
  if (error) { mostrarToast(error.message || "Não foi possível resgatar.", "erro"); return; }
  const linha = Array.isArray(data) ? data[0] : data;
  await sincronizarEstadoCidadao(false);
  await renderizarCentralPontos();
  mostrarToast(`Voucher gerado: ${linha?.codigo_voucher || "OK"}`);
  return linha;
}

export async function renderizarCentralPontos() {
  const elExtrato = document.getElementById("listaExtratoPontos");
  const elRecompensas = document.getElementById("listaRecompensasEco");
  const elVouchers = document.getElementById("listaVouchersEco");
  if (!elExtrato && !elRecompensas && !elVouchers) return;
  const { extrato, recompensas, vouchers } = await carregarExtratoERecompensas();
  const saldoAtual = Number(perfilAtual?.pontos_eco ?? 0);
  if (elExtrato) {
    elExtrato.innerHTML = extrato.length
      ? extrato.map((i) => `<div class="schedule-item"><div><p class="schedule-title">${escapeHTML(i.descricao || i.acao)}</p><p class="schedule-time">${formatarDataBR(String(i.created_at).slice(0, 10))}</p></div><strong>${i.delta > 0 ? `+${i.delta}` : i.delta} pts</strong></div>`).join("")
      : `<p class="schedule-time">Nenhuma movimentação ainda.</p>`;
  }
  if (elRecompensas) {
    elRecompensas.innerHTML = recompensas.length
      ? recompensas.map((r) => {
          const ok = saldoAtual >= r.custo_pontos && r.estoque > 0;
          const loja = r.estabelecimentos_parceiros?.nome || "Parceiro local";
          return `<div class="schedule-item"><div><p class="schedule-title">${escapeHTML(r.titulo)}</p><p class="schedule-time">${escapeHTML(loja)} • ${r.custo_pontos} pts • Estoque: ${r.estoque}</p></div><button type="button" ${ok ? "" : "disabled"} onclick="resgatarRecompensaEco('${escapeHTML(r.id)}')">Trocar</button></div>`;
        }).join("")
      : `<p class="schedule-time">Nenhuma recompensa cadastrada na sua cidade.</p>`;
  }
  if (elVouchers) {
    elVouchers.innerHTML = vouchers.length
      ? vouchers.map((v) => `<div class="schedule-item"><div><p class="schedule-title">${escapeHTML(v.codigo_voucher)}</p><p class="schedule-time">${v.pontos_debitados} pts • ${escapeHTML(v.status)}</p></div></div>`).join("")
      : `<p class="schedule-time">Nenhum voucher emitido.</p>`;
  }
}

function renderCalendar() {
  const monthYearEl = document.getElementById("month-year");
  const calendarWeekEl = document.getElementById("calendar-week");
  if (!monthYearEl || !calendarWeekEl) return;
  const startOfWeek = new Date(referenceDate);
  startOfWeek.setHours(0, 0, 0, 0);
  startOfWeek.setDate(referenceDate.getDate() - referenceDate.getDay());
  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(startOfWeek.getDate() + 6);
  const activeMonth = endOfWeek.getMonth();
  const activeYear = endOfWeek.getFullYear();
  monthYearEl.textContent = `${monthNames[activeMonth]} ${activeYear}`;
  calendarWeekEl.innerHTML = "";
  for (let i = 0; i < 7; i++) {
    const currentDay = new Date(startOfWeek);
    currentDay.setDate(startOfWeek.getDate() + i);
    const dayCol = document.createElement("div");
    dayCol.className = `day-column ${currentDay.getMonth() === activeMonth ? "current-month" : "other-month"}${isSameDate(currentDay, today) ? " today" : ""}`;
    dayCol.innerHTML = `<span class="day-name">${dayNames[i]}</span><span class="day-number">${String(currentDay.getDate()).padStart(2, "0")}</span>`;
    const dateKey = formatDateKey(currentDay);
    if (sampleEvents[dateKey]) {
      dayCol.classList.add("has-pickup");
      dayCol.innerHTML += `<div class="event-dots">${sampleEvents[dateKey].map((c) => `<span class="event-dot dot-${c}"></span>`).join("")}</div>`;
    }
    calendarWeekEl.appendChild(dayCol);
  }
}

export function changeWeek(deltaDays) {
  referenceDate.setDate(referenceDate.getDate() + deltaDays);
  renderCalendar();
}

function iniciarCalendario() {
  ensureTodaySampleEvent();
  renderCalendar();
  if (!calendarInitialized) {
    calendarInitialized = true;
    calendarIntervalId = setInterval(() => {
      const agora = new Date();
      if (!isSameDate(agora, today)) {
        today = agora;
        referenceDate = new Date(agora);
        sincronizarEventosCalendario();
      }
    }, 60000);
  }
}

async function sincronizarEstadoCidadao(exibirToast = false) {
  if (!usuarioAtual?.id || sincronizacaoEmAndamento) return;
  sincronizacaoEmAndamento = true;
  try {
    await carregarDadosPerfil(usuarioAtual.id, usuarioAtual.email);
    await carregarPedidosUsuario();
    renderizarPedidos(filtroAtual);
    if (exibirToast) mostrarToast("Dados atualizados.");
  } finally { sincronizacaoEmAndamento = false; }
}

async function assinarRealtimeCidadao(userId) {
  if (!userId) return;
  if (canalRealtimeCidadao) {
    try { await supabase.removeChannel(canalRealtimeCidadao); } catch {}
    canalRealtimeCidadao = null;
  }
  canalRealtimeCidadao = supabase
    .channel(`cidadao-sync-${userId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "pontos_coleta", filter: `user_id=eq.${userId}` }, async (payload) => {
      await carregarPedidosUsuario();
      renderizarPedidos(filtroAtual);
      if (payload.eventType === "UPDATE" && payload.new?.status) mostrarToast(`Status: ${payload.new.status}`);
    })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "perfis", filter: `id=eq.${userId}` }, (payload) => {
      if (perfilAtual && payload.new) {
        perfilAtual.pontos_eco = payload.new.pontos_eco ?? perfilAtual.pontos_eco;
        if (payload.new.setor && payload.new.setor !== perfilAtual.setor) {
          perfilAtual.setor = payload.new.setor;
          aplicarRegraDiasNosBotoes(perfilAtual.setor);
        }
        atualizarMetricasPerfil();
      }
    })
    .subscribe((status) => console.log("[Realtime cidadão]", status));
}

async function executarLogoutSeguro() {
  if (logoutEmAndamento) return;
  logoutEmAndamento = true;
  if (calendarIntervalId) { clearInterval(calendarIntervalId); calendarIntervalId = null; }
  const canal = canalRealtimeCidadao;
  canalRealtimeCidadao = null;
  try { if (canal) await Promise.race([supabase.removeChannel(canal), new Promise((r) => setTimeout(r, 1200))]); } catch {}
  try { if (typeof sairDoSistema === "function") { await sairDoSistema(); return; } } catch {}
  try { await supabase.auth.signOut(); } finally { logoutEmAndamento = false; window.location.replace("./login.html"); }
}

Object.assign(window, {
  goToScreen, switchTab, ativarBotao, atualizarItensReporte, filterRequests,
  excluirPedido, salvarPedido, salvarDadosPerfil, handleUploadAvatar, changeWeek,
  aplicarRegraDiasNosBotoes, resgatarRecompensaEco, renderizarCentralPontos,
  sairApp: executarLogoutSeguro
});

document.addEventListener("click", async (e) => {
  const alvo = e.target?.closest?.("#btnSair, #btnSairCidadao, #btnSairAdmin, [data-logout='true']");
  if (!alvo) return;
  e.preventDefault();
  await executarLogoutSeguro();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && usuarioAtual?.id) {
    void sincronizarEstadoCidadao(false);
    void assinarRealtimeCidadao(usuarioAtual.id);
  }
});

window.addEventListener("pageshow", () => {
  if (usuarioAtual?.id) void sincronizarEstadoCidadao(false);
});

document.addEventListener("DOMContentLoaded", async () => {
  iniciarCalendario();
  const perfil = await verificarAcesso("cidadao");
  if (!perfil) return;
  const { data } = await supabase.auth.getUser();
  usuarioAtual = data?.user || { id: perfil.id, email: perfil.email || "" };
  await sincronizarEstadoCidadao(false);
  await assinarRealtimeCidadao(usuarioAtual.id);
});