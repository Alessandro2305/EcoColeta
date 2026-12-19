import { supabase } from "./supabase-config.js";
import { verificarAcesso, sairDoSistema } from "./auth.js";

let usuarioAtual = null;

// --- 1. NAVEGAÇÃO ENTRE TELAS E ABAS ---

export function goToScreen(screenId) {
  document.querySelectorAll(".screen").forEach((screen) => {
    screen.classList.remove("active");
  });

  const targetScreen = document.getElementById(screenId);
  if (targetScreen) {
    targetScreen.classList.add("active");
  }

  document.querySelectorAll(".bottom-nav .nav-btn").forEach((btn) => {
    btn.classList.remove("active");
    const onclickAttr = btn.getAttribute("onclick");
    if (onclickAttr && onclickAttr.includes(screenId)) {
      btn.classList.add("active");
    }
  });
}

export function switchTab(button, screenId) {
  document.querySelectorAll(".bottom-nav .nav-btn").forEach((btn) => {
    btn.classList.remove("active");
  });
  if (button) {
    button.classList.add("active");
  }
  goToScreen(screenId);
}

// --- 2. SELEÇÃO DE TIPO DE RESÍDUO (NOVO PEDIDO) ---

let tipoResiduoSelecionado = null;
let iconeResiduoSelecionado = null;

const mapaIconesResiduo = {
  "móveis velhos": "fa-couch",
  "moveis velhos": "fa-couch",
  "móveis / eletrodomésticos": "fa-couch",
  "moveis / eletrodomesticos": "fa-couch",
  "entulho": "fa-trowel-bricks",
  "entulho de obra (sacos)": "fa-trowel-bricks",
  "eletrônicos": "fa-bolt",
  "eletronicos": "fa-bolt",
  "lixo eletrônico": "fa-bolt",
  "lixo eletronico": "fa-bolt",
  "poda de árvore": "fa-tree",
  "poda de arvore": "fa-tree",
  "poda de jardim": "fa-tree",
  "papel": "img/papel.png",
  "plástico": "img/plastico.png",
  "plastico": "img/plastico.png",
  "vidro": "img/vidro.png",
  "metal": "img/metal.png",
  "eletrónico": "img/eletronico.png",
  "eletrônico": "img/eletronico.png",
  "madeira": "img/madeira.png",
  "radioativos": "img/radioativo.png",
  "orgânico": "img/organico.png",
  "organico": "img/organico.png",
  "jardim": "img/jardim.png"
};

function obterIconePorTipo(tipo, iconeExplicit = null) {
  if (iconeExplicit) return iconeExplicit;
  const chave = (tipo || "").toLowerCase().trim();
  return mapaIconesResiduo[chave] || "fa-box-archive";
}

function extrairDadosBotao(btn) {
  if (!btn) return null;

  const spanText = btn.querySelector("span");
  const nome =
    btn.dataset.residuo?.trim() ||
    (spanText ? spanText.innerText.trim() : btn.innerText.trim());

  const imgEl = btn.querySelector("img");
  const icone =
    btn.dataset.icone?.trim() ||
    (imgEl && imgEl.getAttribute("src") ? imgEl.getAttribute("src").trim() : null) ||
    obterIconePorTipo(nome);

  return { nome, icone };
}

function ativarBotao(event) {
  if (event) event.preventDefault();

  const origem =
    event && (event.currentTarget || event.target)
      ? event.currentTarget || event.target
      : this;

  const clickedBtn =
    origem && origem.closest ? origem.closest(".tiporesiduo button") : null;
  if (!clickedBtn) return;

  document.querySelectorAll(".tiporesiduo button").forEach((btn) => {
    btn.classList.remove("selected");
  });

  clickedBtn.classList.add("selected");

  const dados = extrairDadosBotao(clickedBtn);
  if (dados) {
    tipoResiduoSelecionado = dados.nome;
    iconeResiduoSelecionado = dados.icone;
  }
}

// --- 3. GERENCIAMENTO E HISTÓRICO DE PEDIDOS ---

let pedidosData = [];
let filtroAtual = "todos";

function getStorageKeyPedidos() {
  return usuarioAtual?.id ? `pedidos_${usuarioAtual.id}` : "pedidos_convidado";
}

function carregarPedidosUsuario() {
  try {
    const salvos = JSON.parse(localStorage.getItem(getStorageKeyPedidos()));
    pedidosData = Array.isArray(salvos) ? salvos : [];
  } catch (err) {
    pedidosData = [];
  }
}

function salvarPedidosUsuario() {
  try {
    localStorage.setItem(getStorageKeyPedidos(), JSON.stringify(pedidosData));
  } catch (err) {
    console.warn("Não foi possível salvar os pedidos localmente:", err);
  }
}

function renderizarIconePedido(icone, tipo, isPendente) {
  const classePosicao = isPendente ? "iconn" : "icon";
  const iconeResolvido = obterIconePorTipo(tipo, icone);

  if (
    iconeResolvido.includes("/") ||
    /\.(png|jpg|jpeg|webp|svg)$/i.test(iconeResolvido)
  ) {
    return `<img src="${iconeResolvido}" alt="${tipo}" class="${classePosicao}" style="width: 24px; height: 24px; object-fit: contain;">`;
  }

  return `<i class="fa-solid ${iconeResolvido} ${classePosicao}"></i>`;
}

export function renderizarPedidos(filtro = filtroAtual) {
  filtroAtual = filtro;
  const listaContainer = document.getElementById("fullRequestsList");
  if (!listaContainer) return;

  listaContainer.innerHTML = "";

  const pedidosFiltrados =
    filtro === "todos"
      ? pedidosData
      : pedidosData.filter((p) => p.status.toLowerCase() === filtro.toLowerCase());

  if (pedidosFiltrados.length === 0) {
    listaContainer.innerHTML = `<p style="text-align: center; color: var(--text-gray); font-size: 12px; padding: 20px;">Nenhum pedido encontrado.</p>`;
  } else {
    pedidosFiltrados.forEach((pedido) => {
      let badgeClass = "badge-green";
      let itemClass = "request-item";
      const isPendente = pedido.status === "Pendente";

      if (isPendente) {
        badgeClass = "badge-orange";
        itemClass = "request-item-pendete";
      }

      const iconeHTML = renderizarIconePedido(pedido.icone, pedido.tipo, isPendente);

      const itemHTML = `
        <div class="${itemClass}">
          ${iconeHTML}
          <div class="${isPendente ? "info-eletro" : "info"}">
            <h4>${pedido.tipo}</h4>
            <p>Solicitado em: ${pedido.data}</p>
          </div>
          <span class="${badgeClass}">${pedido.status}</span>
          <button type="button" class="btn-excluir-pedido" onclick="excluirPedido(${pedido.id})" title="Excluir pedido" aria-label="Excluir pedido" style="background: transparent; border: none; color: #ef4444; cursor: pointer; padding: 6px; margin-left: 4px;">
            <i class="fa-solid fa-trash"></i>
          </button>
        </div>
      `;
      listaContainer.innerHTML += itemHTML;
    });
  }

  const contador = document.getElementById("pedidos");
  if (contador) {
    contador.innerText = `${pedidosData.length} pedidos`;
  }
}

export function excluirPedido(id) {
  if (!confirm("Deseja realmente excluir este pedido?")) return;

  pedidosData = pedidosData.filter((pedido) => pedido.id !== id);
  salvarPedidosUsuario();
  renderizarPedidos(filtroAtual);
}

export function filterRequests(status, buttonElement) {
  document.querySelectorAll(".btn-filtro button").forEach((btn) => {
    btn.classList.remove("active-filter");
  });

  if (buttonElement) {
    buttonElement.classList.add("active-filter");
  }

  renderizarPedidos(status);
}

export function salvarPedido(event) {
  event.preventDefault();

  const formAtual = event.target;
  const dataInput =
    formAtual?.querySelector("#campo-data, #dataPreferencia") ||
    document.getElementById("campo-data") ||
    document.getElementById("dataPreferencia");
  const novaDataVal = dataInput ? dataInput.value : "Hoje";

  let dataFormatada = novaDataVal;
  if (novaDataVal.includes("-")) {
    const partes = novaDataVal.split("-");
    dataFormatada = `${partes[2]}/${partes[1]}`;
  }

  const selectResiduo = formAtual?.querySelector("#tipoResiduo") || document.getElementById("tipoResiduo");
  const botaoSelecionado =
    formAtual?.querySelector(".tiporesiduo button.selected") ||
    document.querySelector(".tiporesiduo button.selected");
  const dadosBotao = extrairDadosBotao(botaoSelecionado);

  let tipoFinal = "Resíduo";
  let iconeFinal = "fa-box-archive";

  if (selectResiduo && selectResiduo.value) {
    tipoFinal = selectResiduo.value.trim();
    iconeFinal = obterIconePorTipo(tipoFinal);
  } else if (dadosBotao && dadosBotao.nome) {
    tipoFinal = dadosBotao.nome;
    iconeFinal = dadosBotao.icone;
  } else if (tipoResiduoSelecionado) {
    tipoFinal = tipoResiduoSelecionado;
    iconeFinal = obterIconePorTipo(tipoFinal, iconeResiduoSelecionado);
  }

  pedidosData.unshift({
    id: Date.now(),
    tipo: tipoFinal,
    data: dataFormatada,
    status: "Pendente",
    icone: iconeFinal
  });

  salvarPedidosUsuario();

  alert("Solicitação agendada com sucesso!");

  if (formAtual && typeof formAtual.reset === "function") {
    formAtual.reset();
  }
  document.querySelectorAll(".tiporesiduo button").forEach((btn) => {
    btn.classList.remove("selected");
  });
  tipoResiduoSelecionado = null;
  iconeResiduoSelecionado = null;

  renderizarPedidos("todos");
  goToScreen("screen-history");
}

// --- 4. PERFIL DO USUÁRIO (FOTO + DADOS NO SUPABASE) ---

function aplicarFotoAvatar(url) {
  if (!url) return;

  const avatarTopo = document.querySelector(".avatar");
  const avatarPerfil = document.querySelector(".avatar-perfil");

  [avatarTopo, avatarPerfil].forEach((el) => {
    if (el) {
      el.style.backgroundImage = `url('${url}')`;
      el.style.backgroundSize = "cover";
      el.style.backgroundPosition = "center";
    }
  });
}

async function carregarDadosPerfil(userId, emailAuth) {
  const { data: perfil, error } = await supabase
    .from("perfis")
    .select("nome, endereco, avatar_url")
    .eq("id", userId)
    .single();

  if (error || !perfil) return;

  // 1. Preenche inputs da aba Perfil (#nome, #email, #endereco)
  const inputNome = document.getElementById("nome");
  const inputEmail = document.getElementById("email");
  const inputEndereco = document.getElementById("endereco");

  if (inputNome) inputNome.value = perfil.nome || "";
  if (inputEmail) inputEmail.value = emailAuth || "";
  if (inputEndereco) inputEndereco.value = perfil.endereco || "";

  // 2. Atualiza cabeçalho e card do Perfil
  const headerNome = document.getElementById("header-nome");
  const headerEndereco = document.getElementById("header-endereco");
  const cardNome = document.querySelector(".perfil-info");
  const cardEmail = document.querySelector(".perfil-sub");

  if (headerNome && perfil.nome) headerNome.textContent = perfil.nome;
  if (cardNome && perfil.nome) cardNome.textContent = perfil.nome;
  if (headerEndereco && perfil.endereco) headerEndereco.textContent = perfil.endereco;
  if (cardEmail && emailAuth) {
    cardEmail.innerHTML = `${emailAuth}<i class="fa-solid fa-check"></i>`;
  }

  // 3. Aplica a foto salva nos dois círculos (.avatar e .avatar-perfil)
  if (perfil.avatar_url) {
    aplicarFotoAvatar(perfil.avatar_url);
  }
}

export async function handleUploadAvatar(event) {
  const file = event.target.files?.[0];
  if (!file || !usuarioAtual) return;

  // Pré-visualização imediata na tela antes mesmo de concluir o upload
  const previewUrl = URL.createObjectURL(file);
  aplicarFotoAvatar(previewUrl);

  const extensao = file.name.split(".").pop();
  const caminhoArquivo = `${usuarioAtual.id}/avatar_${Date.now()}.${extensao}`;

  const { error: uploadError } = await supabase.storage
    .from("avatars")
    .upload(caminhoArquivo, file, { upsert: true });

  if (uploadError) {
    alert("Erro ao enviar foto: " + uploadError.message);
    return;
  }

  const { data: publicUrlData } = supabase.storage
    .from("avatars")
    .getPublicUrl(caminhoArquivo);

  const novaUrl = publicUrlData.publicUrl;

  const { error: dbError } = await supabase
    .from("perfis")
    .update({ avatar_url: novaUrl })
    .eq("id", usuarioAtual.id);

  if (dbError) {
    alert("Foto enviada, mas erro ao salvar no perfil: " + dbError.message);
    return;
  }

  aplicarFotoAvatar(novaUrl);
  alert("Foto de perfil atualizada com sucesso!");
}

export async function salvarDadosPerfil(event) {
  if (event) event.preventDefault();
  if (!usuarioAtual) return;

  const novoNome = document.getElementById("nome")?.value.trim();
  const novoEmail = document.getElementById("email")?.value.trim();
  const novoEndereco = document.getElementById("endereco")?.value.trim();

  const { error: perfilError } = await supabase
    .from("perfis")
    .update({
      nome: novoNome,
      endereco: novoEndereco
    })
    .eq("id", usuarioAtual.id);

  if (perfilError) {
    alert("Erro ao salvar dados: " + perfilError.message);
    return;
  }

  if (novoEmail && novoEmail !== usuarioAtual.email) {
    const { error: emailError } = await supabase.auth.updateUser({
      email: novoEmail
    });
    if (emailError) {
      alert("Dados salvos, mas aviso ao atualizar e-mail: " + emailError.message);
    }
  }

  await carregarDadosPerfil(usuarioAtual.id, novoEmail || usuarioAtual.email);
  alert("Alterações salvas com sucesso!");
}

// Expõe funções globais usadas nos atributos onclick do HTML
window.goToScreen = goToScreen;
window.switchTab = switchTab;
window.filterRequests = filterRequests;
window.salvarPedido = salvarPedido;
window.excluirPedido = excluirPedido;
window.sairDoSistema = sairDoSistema;
window.salvarDadosPerfil = salvarDadosPerfil;
window.ativarBotao = ativarBotao;

// --- 5. INICIALIZAÇÃO ÚNICA ---

document.addEventListener("DOMContentLoaded", async () => {
  const cidadaoPerfil = await verificarAcesso("cidadao");
  if (!cidadaoPerfil) return;

  const { data: { user } } = await supabase.auth.getUser();
  usuarioAtual = user;
  if (usuarioAtual) {
    await carregarDadosPerfil(usuarioAtual.id, usuarioAtual.email);
  }

  carregarPedidosUsuario();
  renderizarPedidos("todos");

  document.querySelectorAll(".tiporesiduo button").forEach((btn) => {
    btn.addEventListener("click", ativarBotao);
  });

  document.getElementById("upload-avatar")?.addEventListener("change", handleUploadAvatar);
  document.getElementById("btnSalvarPerfil")?.addEventListener("click", salvarDadosPerfil);
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./service-worker.js");
}

// --- 6. CALENDARIO ---

document.addEventListener("DOMContentLoaded", () => {
const monthNames = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];

// Começa em DOM porque startOfWeek usa getDay() (0 = Domingo)
const dayNames = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];

let today = new Date();
let referenceDate = new Date(today);

let monthYearEl;
let calendarWeekEl;
let prevBtn;
let nextBtn;
let exitBtn;

const sampleEvents = {};

function formatDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isSameDate(d1, d2) {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

function ensureTodaySampleEvent() {
  const key = formatDateKey(today);
  if (!sampleEvents[key]) {
    sampleEvents[key] = ["yellow", "green"];
  }
}

function renderCalendar() {
  if (!monthYearEl || !calendarWeekEl) {
    console.warn("Elementos #month-year ou #calendar-week não encontrados no DOM.");
    return;
  }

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
    dayCol.classList.add("day-column");

    if (currentDay.getMonth() === activeMonth) {
      dayCol.classList.add("current-month");
    } else {
      dayCol.classList.add("other-month");
    }

    if (isSameDate(currentDay, today)) {
      dayCol.classList.add("today");
    }

    const dayNameEl = document.createElement("span");
    dayNameEl.classList.add("day-name");
    dayNameEl.textContent = dayNames[i];

    const dayNumberEl = document.createElement("span");
    dayNumberEl.classList.add("day-number");
    dayNumberEl.textContent = String(currentDay.getDate()).padStart(2, "0");

    dayCol.appendChild(dayNameEl);
    dayCol.appendChild(dayNumberEl);

    const dateKey = formatDateKey(currentDay);
    if (sampleEvents[dateKey]) {
      const dotsContainer = document.createElement("div");
      dotsContainer.classList.add("event-dots");

      sampleEvents[dateKey].forEach((color) => {
        const dot = document.createElement("span");
        dot.classList.add("dot", color);
        dotsContainer.appendChild(dot);
      });

      dayCol.appendChild(dotsContainer);
    }

    calendarWeekEl.appendChild(dayCol);
  }
}

function initCalendar() {
  monthYearEl = document.getElementById("month-year");
  calendarWeekEl = document.getElementById("calendar-week");
  prevBtn = document.getElementById("prev-week");
  nextBtn = document.getElementById("next-week");
  exitBtn = document.querySelector(".btn-sair");

  ensureTodaySampleEvent();

  prevBtn?.addEventListener("click", () => {
    referenceDate.setDate(referenceDate.getDate() - 7);
    renderCalendar();
  });

  nextBtn?.addEventListener("click", () => {
    referenceDate.setDate(referenceDate.getDate() + 7);
    renderCalendar();
  });

  exitBtn?.addEventListener("click", async () => {
    try {
      const capacitorApp = await import("@capacitor/app");
      await capacitorApp.App.exitApp();
    } catch (err) {
      console.warn("App.exitApp() indisponível neste ambiente:", err);
    }
  });

  setInterval(() => {
    const now = new Date();
    if (!isSameDate(now, today)) {
      const wasOnToday = isSameDate(referenceDate, today);
      today = now;
      ensureTodaySampleEvent();
      if (wasOnToday) {
        referenceDate = new Date(today);
      }
      renderCalendar();
    }
  }, 60000);

  renderCalendar();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initCalendar);
} else {
  initCalendar();
}

});

document.addEventListener('DOMContentLoaded', () => {
  const inputData = document.getElementById('dataPreferencia') || document.getElementById('campo-data');
  if (!inputData) {
    console.warn('Input de data não encontrado no DOM.');
    return;
  }

  // Exemplo: bloquear datas anteriores a hoje (fuso local)
  const hoje = new Date();
  const yyyy = hoje.getFullYear();
  const mm = String(hoje.getMonth() + 1).padStart(2, '0');
  const dd = String(hoje.getDate()).padStart(2, '0');
  inputData.min = `${yyyy}-${mm}-${dd}`;
});