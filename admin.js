import { verificarAcesso, sairDoSistema } from "./auth.js";

document.addEventListener("DOMContentLoaded", async () => {
  const adminPerfil = await verificarAcesso("admin");
  if (!adminPerfil) return; // Já redireciona automaticamente se não for admin

  // Continua carregando o mapa e os pontos da cidade...
});

import {
  buscarPontos,
  criarPonto,
  atualizarStatusPonto,
  observarPontosEmTempoReal
} from "./supabase-config.js";

let pontos = [];

document.addEventListener("DOMContentLoaded", async () => {
  atualizarDataCabecalho();
  iniciarMapa();
  configurarEventos();

  pontos = await buscarPontos();
  atualizarTudo();

  // Atualiza a tela do admin automaticamente quando um usuário criar um pedido
  observarPontosEmTempoReal(async () => {
    pontos = await buscarPontos();
    atualizarTudo();
  });
});

import { buscarCoordenadasPorEndereco } from "./geocoding.js";
import { criarPonto } from "./supabase-config.js";

async function adicionarPonto(e) {
  e.preventDefault();

  const rua = document.getElementById("campoRua").value.trim();
  const bairro = document.getElementById("campoBairro").value.trim();
  const tipo = document.getElementById("campoTipo").value;

  // Busca lat/lng reais pelo endereço (pode adicionar ", Sua Cidade - UF" se quiser mais precisão)
  const coords = await buscarCoordenadasPorEndereco(rua, bairro);

  const novoPonto = {
    street: rua,
    neighborhood: bairro,
    type: tipo,
    status: "Pendente",
    lat: coords.lat,
    lng: coords.lng
  };

  // Se estiver usando Supabase:
  const salvo = await criarPonto(novoPonto);
  if (salvo) {
    pontos.unshift(salvo);
    atualizarTudo();
    focarMapa(salvo.lat, salvo.lng);
    mostrarToast(
      coords.encontrado
        ? "Endereço localizado no mapa e pedido salvo!"
        : "Pedido salvo (endereço aproximado no mapa)."
    );
  }

  document.getElementById("formNovoPonto").reset();
  document.getElementById("modalPonto").classList.add("hidden");
}

document.addEventListener("DOMContentLoaded", () => {
  atualizarDataCabecalho();
  iniciarMapa();
  configurarEventos();
  atualizarTudo();
});

function atualizarDataCabecalho() {
  const hoje = new Date().toLocaleDateString("pt-BR");
  document.getElementById("subtituloData").textContent =
    `${hoje} • Monitoramento da cidade e navegação GPS`;
}

function salvarPontos() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(pontos));
}

function configurarEventos() {
  // Navegação lateral
  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");

      const alvo = btn.dataset.section;
      document.querySelectorAll(".section").forEach(sec => sec.classList.remove("active"));
      document.getElementById(alvo).classList.add("active");

      if (alvo === "sec-mapa") {
        setTimeout(() => map.invalidateSize(), 100);
      }
    });
  });

  document.getElementById("filtroStatus").addEventListener("change", renderizarListaPainel);
  document.getElementById("btnGerarRota").addEventListener("click", gerarRotaCidade);
  document.getElementById("btnSimular").addEventListener("click", alternarSimulacao);
  document.getElementById("btnLimparRota").addEventListener("click", limparRota);

  // Modal de novo ponto
  document.getElementById("btnNovoPontoRapido").addEventListener("click", () => {
    document.getElementById("modalPonto").classList.remove("hidden");
  });
  document.getElementById("btnFecharModal").addEventListener("click", () => {
    document.getElementById("modalPonto").classList.add("hidden");
  });
  document.getElementById("formNovoPonto").addEventListener("submit", adicionarPonto);
}

function atualizarTudo() {
  atualizarContadores();
  renderizarListaPainel();
  renderizarListaCompleta();
  renderizarMarcadores();
}

function atualizarContadores() {
  const total = pontos.length;
  const concluidos = pontos.filter(p => p.status === "Concluído").length;
  const pendentes = pontos.filter(p => p.status !== "Concluído").length;
  const emColeta = pontos.filter(p => p.status === "Em coleta").length;

  document.getElementById("countTotal").textContent = total;
  document.getElementById("countPendentes").textContent = pendentes;
  document.getElementById("countConcluidos").textContent = concluidos;

  document.getElementById("resumoTotal").textContent = total;
  document.getElementById("resumoEmColeta").textContent = emColeta;
  document.getElementById("resumoConcluido").textContent = concluidos;
}

function classeBadge(status) {
  if (status === "Em coleta") return "em-coleta";
  if (status === "Concluído") return "concluido";
  return "pendente";
}

function renderizarListaPainel() {
  const filtro = document.getElementById("filtroStatus").value;
  const container = document.getElementById("listaPontosMapa");
  container.innerHTML = "";

  const filtrados = filtro === "todos" ? pontos : pontos.filter(p => p.status === filtro);

  if (filtrados.length === 0) {
    container.innerHTML = `<p style="font-size:12px;color:#94a3b8;padding:12px;">Nenhum ponto encontrado.</p>`;
    return;
  }

  filtrados.forEach(p => {
    const card = document.createElement("div");
    card.className = "point-card";
    card.innerHTML = `
      <div class="point-head" onclick="focarMapa(${p.lat}, ${p.lng})">
        <div>
          <strong>${p.street}</strong>
          <small>${p.neighborhood} • ${p.type}</small>
        </div>
        <span class="badge ${classeBadge(p.status)}">${p.status}</span>
      </div>
      <div class="point-foot">
        <span>ID #${p.id}</span>
        <button class="btn-status" onclick="alternarStatus(${p.id})">Mudar status</button>
      </div>
    `;
    container.appendChild(card);
  });
}

function renderizarListaCompleta() {
  const container = document.getElementById("listaCompletaPedidos");
  container.innerHTML = "";

  pontos.forEach(p => {
    const card = document.createElement("div");
    card.className = "point-card";
    card.innerHTML = `
      <div class="point-head">
        <div>
          <strong>${p.street}</strong>
          <small>${p.neighborhood} • ${p.type}</small>
        </div>
        <span class="badge ${classeBadge(p.status)}">${p.status}</span>
      </div>
      <div class="point-foot">
        <button class="btn-status" onclick="focarMapa(${p.lat}, ${p.lng}); document.querySelector('[data-section=\"sec-mapa\"]').click();">
          Ver no mapa
        </button>
        <button class="btn-status" onclick="alternarStatus(${p.id})">Atualizar</button>
      </div>
    `;
    container.appendChild(card);
  });
}

function alternarStatus(id) {
  const item = pontos.find(p => p.id === id);
  if (!item) return;

  if (item.status === "Pendente") item.status = "Em coleta";
  else if (item.status === "Em coleta") item.status = "Concluído";
  else item.status = "Pendente";

  salvarPontos();
  atualizarTudo();
  mostrarToast(`"${item.street}" → ${item.status}`);
}

function adicionarPonto(e) {
  e.preventDefault();
  const rua = document.getElementById("campoRua").value.trim();
  const bairro = document.getElementById("campoBairro").value.trim();
  const tipo = document.getElementById("campoTipo").value;

  const novo = {
    id: Date.now(),
    street: rua,
    neighborhood: bairro,
    type: tipo,
    status: "Pendente",
    lat: GARAGEM[0] + (Math.random() - 0.5) * 0.02,
    lng: GARAGEM[1] + (Math.random() - 0.5) * 0.02
  };

  pontos.unshift(novo);
  salvarPontos();
  atualizarTudo();
  document.getElementById("formNovoPonto").reset();
  document.getElementById("modalPonto").classList.add("hidden");
  mostrarToast("Novo pedido adicionado à cidade!");
}

function iniciarMapa() {
  map = L.map("map").setView(GARAGEM, 14);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap"
  }).addTo(map);

  layerMarcadores = L.layerGroup().addTo(map);
  layerRota = L.layerGroup().addTo(map);

  const iconeCaminhao = L.divIcon({
    className: "truck-icon",
    html: `<div style="
      width:36px;height:36px;border-radius:50%;
      background:#3b82f6;color:#fff;border:3px solid #fff;
      display:flex;align-items:center;justify-content:center;
      box-shadow:0 4px 12px rgba(59,130,246,0.7);font-size:15px;
    "><i class="fa-solid fa-truck"></i></div>`
  });

  marcadorCaminhao = L.marker(GARAGEM, { icon: iconeCaminhao, zIndexOffset: 1000 })
    .addTo(map)
    .bindPopup("Caminhão EcoColeta");
}

function renderizarMarcadores(mapaOrdem = {}) {
  layerMarcadores.clearLayers();

  pontos.forEach(p => {
    const cor = p.status === "Concluído" ? "#3b82f6" : p.status === "Em coleta" ? "#f59e0b" : "#00d26a";
    const numero = mapaOrdem[p.id];

    const icon = L.divIcon({
      className: "pin-ponto",
      html: `<div style="
        width:26px;height:26px;border-radius:50%;
        background:${cor};color:#06120b;font-weight:800;font-size:12px;
        border:2px solid #fff;display:flex;align-items:center;justify-content:center;
        box-shadow:0 2px 8px rgba(0,0,0,0.45);
      ">${numero || "<i class='fa-solid fa-trash-can' style='font-size:10px'></i>"}</div>`
    });

    L.marker([p.lat, p.lng], { icon })
      .addTo(layerMarcadores)
      .bindPopup(`<b>${p.street}</b><br>${p.neighborhood}<br>Status: ${p.status}`);
  });
}

function focarMapa(lat, lng) {
  map.setView([lat, lng], 15);
}

// Gera a ordem de passagem e busca o trajeto pelas ruas via OSRM
async function gerarRotaCidade() {
  const pendentes = pontos.filter(p => p.status !== "Concluído");
  if (pendentes.length === 0) {
    mostrarToast("Não há pontos pendentes para iniciar a rota.");
    return;
  }

  rotaAtual = ordenarPorProximidade(GARAGEM, pendentes);
  rotaAtual.forEach(p => (p.status = "Em coleta"));
  salvarPontos();

  const mapaOrdem = {};
  rotaAtual.forEach((p, idx) => (mapaOrdem[p.id] = idx + 1));

  atualizarContadores();
  renderizarListaPainel();
  renderizarListaCompleta();
  renderizarMarcadores(mapaOrdem);
  exibirOrdemNaLista(rotaAtual);

  const waypoints = [GARAGEM, ...rotaAtual.map(p => [p.lat, p.lng])];
  const url = `https://router.project-osrm.org/route/v1/driving/${waypoints.map(c => `${c[1]},${c[0]}`).join(";")}?overview=full&geometries=geojson`;

  try {
    const resp = await fetch(url);
    const data = await resp.json();

    if (data.routes && data.routes[0]) {
      const rota = data.routes[0];
      coordsRuas = rota.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
      document.getElementById("gpsDistancia").textContent = `${(rota.distance / 1000).toFixed(1)} km`;
      document.getElementById("gpsTempo").textContent = `${Math.max(1, Math.round(rota.duration / 60))} min`;
    } else {
      coordsRuas = waypoints;
      document.getElementById("gpsDistancia").textContent = "-- km";
      document.getElementById("gpsTempo").textContent = "-- min";
    }
  } catch {
    coordsRuas = waypoints;
    document.getElementById("gpsDistancia").textContent = "Offline";
    document.getElementById("gpsTempo").textContent = "-- min";
  }

  layerRota.clearLayers();
  const linha = L.polyline(coordsRuas, { color: "#3b82f6", weight: 6, opacity: 0.92 }).addTo(layerRota);
  map.fitBounds(linha.getBounds(), { padding: [70, 70] });

  document.getElementById("gpsBanner").classList.remove("hidden");
  document.getElementById("gpsProximaRua").textContent = rotaAtual[0].street;
  document.getElementById("gpsDetalhes").textContent = `Parada 1 de ${rotaAtual.length} • ${rotaAtual[0].neighborhood}`;
  document.getElementById("statusOperacao").textContent = `Rota ativa (${rotaAtual.length} paradas)`;
  document.getElementById("btnSimular").disabled = false;

  mostrarToast(`Rota gerada com ${rotaAtual.length} paradas!`);
}

function ordenarPorProximidade(origem, lista) {
  const restantes = [...lista];
  const ordenada = [];
  let atual = origem;

  while (restantes.length > 0) {
    let idxMaisPerto = 0;
    let menorDist = Infinity;

    restantes.forEach((item, idx) => {
      const d = Math.hypot(item.lat - atual[0], item.lng - atual[1]);
      if (d < menorDist) {
        menorDist = d;
        idxMaisPerto = idx;
      }
    });

    const escolhido = restantes.splice(idxMaisPerto, 1)[0];
    ordenada.push(escolhido);
    atual = [escolhido.lat, escolhido.lng];
  }

  return ordenada;
}

function exibirOrdemNaLista(listaOrdenada) {
  const box = document.getElementById("ordemRotaBox");
  const ol = document.getElementById("listaOrdemRota");
  box.classList.remove("hidden");
  ol.innerHTML = "";

  listaOrdenada.forEach(p => {
    const li = document.createElement("li");
    li.textContent = `${p.street} (${p.neighborhood})`;
    ol.appendChild(li);
  });
}

function alternarSimulacao() {
  const btn = document.getElementById("btnSimular");

  if (timerSimulacao) {
    clearInterval(timerSimulacao);
    timerSimulacao = null;
    btn.innerHTML = `<i class="fa-solid fa-play"></i><span>Retomar</span>`;
    return;
  }

  if (!coordsRuas.length) return;
  if (passoAtual >= coordsRuas.length) passoAtual = 0;

  btn.innerHTML = `<i class="fa-solid fa-pause"></i><span>Pausar</span>`;

  timerSimulacao = setInterval(() => {
    if (passoAtual >= coordsRuas.length) {
      clearInterval(timerSimulacao);
      timerSimulacao = null;
      btn.innerHTML = `<i class="fa-solid fa-play"></i><span>Simular GPS</span>`;
      document.getElementById("gpsProximaRua").textContent = "Rota concluída!";
      document.getElementById("statusOperacao").textContent = "Rota finalizada";
      return;
    }

    const coord = coordsRuas[passoAtual];
    marcadorCaminhao.setLatLng(coord);
    map.panTo(coord, { animate: true, duration: 0.35 });

    rotaAtual.forEach(parada => {
      const dist = Math.hypot(coord[0] - parada.lat, coord[1] - parada.lng);
      if (dist < 0.0012 && parada.status !== "Concluído") {
        parada.status = "Concluído";
        const real = pontos.find(p => p.id === parada.id);
        if (real) real.status = "Concluído";
        salvarPontos();
        atualizarContadores();
        renderizarListaPainel();
        renderizarListaCompleta();

        const proxima = rotaAtual.find(p => p.status !== "Concluído");
        if (proxima) {
          document.getElementById("gpsProximaRua").textContent = proxima.street;
          document.getElementById("gpsDetalhes").textContent = `Indo para ${proxima.neighborhood}`;
        }
      }
    });

    passoAtual++;
  }, 160);
}

function limparRota() {
  if (timerSimulacao) {
    clearInterval(timerSimulacao);
    timerSimulacao = null;
  }
  passoAtual = 0;
  layerRota.clearLayers();
  marcadorCaminhao.setLatLng(GARAGEM);
  document.getElementById("gpsBanner").classList.add("hidden");
  document.getElementById("ordemRotaBox").classList.add("hidden");
  document.getElementById("btnSimular").disabled = true;
  document.getElementById("btnSimular").innerHTML = `<i class="fa-solid fa-play"></i><span>Simular GPS</span>`;
  document.getElementById("statusOperacao").textContent = "Aguardando rota";
  map.setView(GARAGEM, 14);
  renderizarMarcadores();
  mostrarToast("Rota limpa.");
}

function mostrarToast(msg) {
  const toast = document.getElementById("toast");
  document.getElementById("toastMsg").textContent = msg;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2800);
}