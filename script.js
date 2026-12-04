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

let tipoResiduoSelecionado = "Móveis";

function ativarBotao(event) {
  if (event) event.preventDefault();

  const clickedBtn = event ? event.currentTarget : this;
  if (!clickedBtn) return;

  document.querySelectorAll(".tiporesiduo button").forEach((btn) => {
    btn.classList.remove("selected");
  });

  clickedBtn.classList.add("selected");

  const spanText = clickedBtn.querySelector("span");
  if (spanText) {
    tipoResiduoSelecionado = spanText.innerText.trim();
  }
}

// --- 3. GERENCIAMENTO E HISTÓRICO DE PEDIDOS ---

let pedidosData = [
  { id: 1, tipo: "Móveis/Madeiras", data: "25/10", status: "Agendado", icone: "fa-couch" },
  { id: 2, tipo: "Eletrodomésticos", data: "25/10", status: "Pendente", icone: "fa-bolt" },
  { id: 3, tipo: "Entulho", data: "28/10", status: "Concluído", icone: "fa-trowel-bricks" }
];

export function renderizarPedidos(filtro = "todos") {
  const listaContainer = document.getElementById("fullRequestsList");
  if (!listaContainer) return;

  listaContainer.innerHTML = "";

  const pedidosFiltrados =
    filtro === "todos"
      ? pedidosData
      : pedidosData.filter((p) => p.status.toLowerCase() === filtro.toLowerCase());

  if (pedidosFiltrados.length === 0) {
    listaContainer.innerHTML = `<p style="text-align: center; color: var(--text-gray); font-size: 12px; padding: 20px;">Nenhum pedido encontrado.</p>`;
    return;
  }

  pedidosFiltrados.forEach((pedido) => {
    let badgeClass = "badge-green";
    let itemClass = "request-item";
    const iconeClass = "fa-solid " + pedido.icone;

    if (pedido.status === "Pendente") {
      badgeClass = "badge-orange";
      itemClass = "request-item-pendete";
    }

    const itemHTML = `
      <div class="${itemClass}">
        <i class="${iconeClass} ${pedido.status === "Pendente" ? "iconn" : "icon"}"></i>
        <div class="${pedido.status === "Pendente" ? "info-eletro" : "info"}">
          <h4>${pedido.tipo}</h4>
          <p>Solicitado em: ${pedido.data}</p>
        </div>
        <span class="${badgeClass}">${pedido.status}</span>
      </div>
    `;
    listaContainer.innerHTML += itemHTML;
  });

  const contador = document.getElementById("pedidos");
  if (contador) {
    contador.innerText = `${pedidosData.length} pedidos`;
  }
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

  const dataInput = document.getElementById("dataPreferencia");
  const novaDataVal = dataInput ? dataInput.value : "Hoje";

  let dataFormatada = novaDataVal;
  if (novaDataVal.includes("-")) {
    const partes = novaDataVal.split("-");
    dataFormatada = `${partes[2]}/${partes[1]}`;
  }

  pedidosData.unshift({
    id: pedidosData.length + 1,
    tipo: tipoResiduoSelecionado,
    data: dataFormatada,
    status: "Pendente",
    icone: "fa-box-archive"
  });

  alert("Solicitação agendada com sucesso!");

  event.target.reset();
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