import { supabase } from "./supabase-config.js";
import { verificarAcesso, sairDoSistema } from "./auth.js";
import { buscarCoordenadasPorEndereco } from "./geocoding.js";

const GARAGEM_PADRAO = [-23.1895, -52.7528]; // Fallback: Cidade Gaúcha - PR
let garagemAtual = [...GARAGEM_PADRAO];

let adminCidadeUf = "Cidade Gaúcha, PR";
let adminCidadeIbge = null;
let adminCep = null;

let map = null;
let layerMarcadores = null;
let layerRota = null;
let marcadorCaminhao = null;

let pontos = [];
let rotaAtual = [];
let coordsRuas = [];
let timerSimulacao = null;
let passoAtual = 0;
let realtimeChannel = null;

const cacheGeoEnderecos = new Map();

function escapeHTML(valor = "") {
  return String(valor)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function buscarMapaPerfisPorIds(userIds) {
  const idsUnicos = [...new Set((userIds || []).filter(Boolean))];
  if (idsUnicos.length === 0) return new Map();

  const { data, error } = await supabase
    .from("perfis")
    .select("id, nome, endereco, numero_casa, cep, cidade, uf")
    .in("id", idsUnicos);

  if (error) {
    console.warn("Não foi possível carregar perfis dos cidadãos:", error.message);
    return new Map();
  }

  return new Map((data || []).map((p) => [p.id, p]));
}

function normalizarPonto(row, perfilMap = new Map()) {
  const perfil = row.user_id ? perfilMap.get(row.user_id) : null;
  const enderecoPerfil = perfil?.endereco
    ? `${perfil.endereco}${perfil.numero_casa ? `, ${perfil.numero_casa}` : ""}`
    : "";

  const enderecoBase =
    row.notes ||
    enderecoPerfil ||
    row.endereco ||
    row.street ||
    "Ponto sem endereço";

  const temCoordsOriginais =
    Number.isFinite(Number(row.lat)) && Number.isFinite(Number(row.lng));
  const lat = temCoordsOriginais ? Number(row.lat) : garagemAtual[0];
  const lng = temCoordsOriginais ? Number(row.lng) : garagemAtual[1];

  const tipo = row.tipo_residuo || row.type || "Reciclável Geral";
  const origemLabel = row.origem === "reportar" ? "Reporte cidadão" : "Agendamento";
  const autor = perfil?.nome ? ` • ${perfil.nome}` : "";

  return {
    id: row.id,
    user_id: row.user_id || null,
    street: enderecoBase,
    neighborhood: row.preferred_date
      ? `${origemLabel} • ${row.preferred_date}${autor}`
      : `${origemLabel}${autor}`,
    type: tipo,
    status: row.status || "Pendente",
    cidade_ibge: row.cidade_ibge || null,
    enderecoGeo: enderecoPerfil || row.endereco || row.street || "",
    cidadeGeo:
      perfil?.cidade && perfil?.uf
        ? `${perfil.cidade}, ${perfil.uf}`
        : row.cidade && row.uf
          ? `${row.cidade}, ${row.uf}`
          : adminCidadeUf,
    temCoordsOriginais,
    lat,
    lng
  };
}

async function enriquecerCoordenadasPontos(listaPontos) {
  for (const p of listaPontos) {
    if (p.temCoordsOriginais || !p.enderecoGeo) continue;

    const chave = `${p.enderecoGeo}|${p.cidadeGeo}`.toLowerCase();
    if (!cacheGeoEnderecos.has(chave)) {
      cacheGeoEnderecos.set(chave, await buscarCoordenadasPorEndereco(p.enderecoGeo, p.cidadeGeo));
    }

    const coords = cacheGeoEnderecos.get(chave);
    if (
      coords?.encontrado &&
      Number.isFinite(Number(coords.lat)) &&
      Number.isFinite(Number(coords.lng))
    ) {
      p.lat = Number(coords.lat);
      p.lng = Number(coords.lng);
    }
  }
}

async function buscarPontosSupabase() {
  let query = supabase
    .from("pontos_coleta")
    .select(
      "id, user_id, tipo_residuo, preferred_date, notes, origem, status, cep, cidade, uf, cidade_ibge, created_at"
    )
    .order("created_at", { ascending: false });

  if (adminCidadeIbge) {
    query = query.eq("cidade_ibge", adminCidadeIbge);
  }

  const { data, error } = await query;

  if (error) {
    console.error("Erro ao carregar pontos_coleta:", error.message);
    mostrarToast("Erro ao carregar pedidos do Supabase.");
    return [];
  }

  const rows = data || [];
  const perfilMap = await buscarMapaPerfisPorIds(rows.map((r) => r.user_id));
  const normalizados = rows.map((r) => normalizarPonto(r, perfilMap));

  await enriquecerCoordenadasPontos(normalizados);
  return normalizados;
}

function atualizarDataCabecalho() {
  const el = document.getElementById("subtituloData");
  if (!el) return;
  const hoje = new Date().toLocaleDateString("pt-BR");
  el.textContent = `${hoje} • ${adminCidadeUf} • Monitoramento e GPS`;
}

function iniciarMapa() {
  map = L.map("map").setView(garagemAtual, 14);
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

  marcadorCaminhao = L.marker(garagemAtual, { icon: iconeCaminhao, zIndexOffset: 1000 })
    .addTo(map)
    .bindPopup("Caminhão EcoColeta");
}

async function centralizarMapaPorCidade() {
  const coordsCidade =
    (await buscarCoordenadasPorEndereco("", adminCidadeUf)) ||
    (await buscarCoordenadasPorEndereco(adminCidadeUf, "Brasil"));

  if (
    coordsCidade?.encontrado &&
    Number.isFinite(Number(coordsCidade.lat)) &&
    Number.isFinite(Number(coordsCidade.lng))
  ) {
    garagemAtual = [Number(coordsCidade.lat), Number(coordsCidade.lng)];
  }

  map?.setView(garagemAtual, 14);
  marcadorCaminhao?.setLatLng(garagemAtual);
}

function configurarEventos() {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      const alvo = btn.dataset.section;
      document.querySelectorAll(".section").forEach((sec) => sec.classList.remove("active"));
      document.getElementById(alvo)?.classList.add("active");

      if (alvo === "sec-mapa" && map) {
        setTimeout(() => map.invalidateSize(), 100);
      }
    });
  });

  document.getElementById("filtroStatus")?.addEventListener("change", renderizarListaPainel);
  document.getElementById("btnGerarRota")?.addEventListener("click", gerarRotaCidade);
  document.getElementById("btnSimular")?.addEventListener("click", alternarSimulacao);
  document.getElementById("btnLimparRota")?.addEventListener("click", limparRota);

  document.getElementById("btnNovoPontoRapido")?.addEventListener("click", () => {
    document.getElementById("modalPonto")?.classList.remove("hidden");
  });
  document.getElementById("btnFecharModal")?.addEventListener("click", () => {
    document.getElementById("modalPonto")?.classList.add("hidden");
  });
  document.getElementById("formNovoPonto")?.addEventListener("submit", adicionarPonto);

  document.getElementById("btnSairAdmin")?.addEventListener("click", async () => {
    await sairDoSistema();
  });
}

function atualizarTudo() {
  atualizarContadores();
  renderizarListaPainel();
  renderizarListaCompleta();
  renderizarMarcadores();
}

function atualizarContadores() {
  const total = pontos.length;
  const concluidos = pontos.filter((p) => p.status === "Concluído").length;
  const pendentes = pontos.filter((p) => p.status !== "Concluído").length;
  const emColeta = pontos.filter((p) => p.status === "Em coleta").length;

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
  const filtro = document.getElementById("filtroStatus")?.value || "todos";
  const container = document.getElementById("listaPontosMapa");
  if (!container) return;

  container.innerHTML = "";
  const filtrados = filtro === "todos" ? pontos : pontos.filter((p) => p.status === filtro);

  if (filtrados.length === 0) {
    container.innerHTML = `<p style="font-size:12px;color:#94a3b8;padding:12px;">Nenhum ponto encontrado.</p>`;
    return;
  }

  filtrados.forEach((p) => {
    const card = document.createElement("div");
    card.className = "point-card";
    card.innerHTML = `
      <div class="point-head" onclick="focarMapa(${p.lat}, ${p.lng})">
        <div>
          <strong>${escapeHTML(p.street)}</strong>
          <small>${escapeHTML(p.neighborhood)} • ${escapeHTML(p.type)}</small>
        </div>
        <span class="badge ${classeBadge(p.status)}">${escapeHTML(p.status)}</span>
      </div>
      <div class="point-foot">
        <span>#${escapeHTML(String(p.id).slice(0, 8))}</span>
        <button class="btn-status" onclick="alternarStatus('${escapeHTML(String(p.id))}')">Mudar status</button>
      </div>
    `;
    container.appendChild(card);
  });
}

function renderizarListaCompleta() {
  const container = document.getElementById("listaCompletaPedidos");
  if (!container) return;

  container.innerHTML = "";
  pontos.forEach((p) => {
    const card = document.createElement("div");
    card.className = "point-card";
    card.innerHTML = `
      <div class="point-head">
        <div>
          <strong>${escapeHTML(p.street)}</strong>
          <small>${escapeHTML(p.neighborhood)} • ${escapeHTML(p.type)}</small>
        </div>
        <span class="badge ${classeBadge(p.status)}">${escapeHTML(p.status)}</span>
      </div>
      <div class="point-foot">
        <button class="btn-status" onclick="focarMapa(${p.lat}, ${p.lng}); document.querySelector('[data-section=\"sec-mapa\"]').click();">
          Ver no mapa
        </button>
        <button class="btn-status" onclick="alternarStatus('${escapeHTML(String(p.id))}')">Atualizar</button>
      </div>
    `;
    container.appendChild(card);
  });
}

export async function alternarStatus(id) {
  const item = pontos.find((p) => String(p.id) === String(id));
  if (!item) return;

  const proximoStatus =
    item.status === "Pendente"
      ? "Em coleta"
      : item.status === "Em coleta"
        ? "Concluído"
        : "Pendente";

  const { error } = await supabase
    .from("pontos_coleta")
    .update({ status: proximoStatus })
    .eq("id", item.id);

  if (error) {
    mostrarToast("Erro ao atualizar status no banco.");
    return;
  }

  item.status = proximoStatus;
  atualizarTudo();
  mostrarToast(`Status atualizado → ${proximoStatus}`);
}

async function adicionarPonto(e) {
  e.preventDefault();

  const rua = document.getElementById("campoRua").value.trim();
  const bairro = document.getElementById("campoBairro").value.trim();
  const tipo = document.getElementById("campoTipo").value;

  const coords = await buscarCoordenadasPorEndereco(`${rua}, ${bairro}`, adminCidadeUf);
  const hojeISO = new Date().toISOString().slice(0, 10);
  const [cidadeNome = "", ufSigla = ""] = adminCidadeUf.split(",").map((s) => s.trim());

  const { data: salvo, error } = await supabase
    .from("pontos_coleta")
    .insert([
      {
        tipo_residuo: tipo,
        preferred_date: hojeISO,
        notes: `${rua} — ${bairro}`,
        origem: "admin",
        status: "Pendente",
        cep: adminCep,
        cidade: cidadeNome || null,
        uf: ufSigla || null,
        cidade_ibge: adminCidadeIbge
      }
    ])
    .select(
      "id, user_id, tipo_residuo, preferred_date, notes, origem, status, cep, cidade, uf, cidade_ibge"
    )
    .single();

  if (error || !salvo) {
    mostrarToast("Erro ao salvar pedido no Supabase.");
    return;
  }

  const pontoFormatado = normalizarPonto({
    ...salvo,
    lat: coords?.lat ?? garagemAtual[0],
    lng: coords?.lng ?? garagemAtual[1]
  });

  pontos.unshift(pontoFormatado);
  atualizarTudo();
  focarMapa(pontoFormatado.lat, pontoFormatado.lng);
  mostrarToast(coords?.encontrado ? "Endereço localizado e salvo!" : "Pedido salvo no banco.");

  document.getElementById("formNovoPonto").reset();
  document.getElementById("modalPonto").classList.add("hidden");
}

function renderizarMarcadores(mapaOrdem = {}) {
  if (!layerMarcadores) return;
  layerMarcadores.clearLayers();

  pontos.forEach((p) => {
    const cor =
      p.status === "Concluído" ? "#3b82f6" : p.status === "Em coleta" ? "#f59e0b" : "#00d26a";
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
      .bindPopup(
        `<b>${escapeHTML(p.street)}</b><br>${escapeHTML(p.neighborhood)}<br>Status: ${escapeHTML(p.status)}`
      );
  });
}

export function focarMapa(lat, lng) {
  map?.setView([lat, lng], 15);
}

async function gerarRotaCidade() {
  const pendentes = pontos.filter((p) => p.status !== "Concluído");
  if (pendentes.length === 0) {
    mostrarToast("Não há pontos pendentes para iniciar a rota.");
    return;
  }

  rotaAtual = ordenarPorProximidade(garagemAtual, pendentes);

  for (const p of rotaAtual) {
    p.status = "Em coleta";
    await supabase.from("pontos_coleta").update({ status: "Em coleta" }).eq("id", p.id);
  }

  const mapaOrdem = {};
  rotaAtual.forEach((p, idx) => (mapaOrdem[p.id] = idx + 1));

  atualizarContadores();
  renderizarListaPainel();
  renderizarListaCompleta();
  renderizarMarcadores(mapaOrdem);
  exibirOrdemNaLista(rotaAtual);

  const waypoints = [garagemAtual, ...rotaAtual.map((p) => [p.lat, p.lng])];
  const url = `https://router.project-osrm.org/route/v1/driving/${waypoints
    .map((c) => `${c[1]},${c[0]}`)
    .join(";")}?overview=full&geometries=geojson`;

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
    }
  } catch {
    coordsRuas = waypoints;
    document.getElementById("gpsDistancia").textContent = "Offline";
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
  if (!box || !ol) return;

  box.classList.remove("hidden");
  ol.innerHTML = "";

  listaOrdenada.forEach((p) => {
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

  timerSimulacao = setInterval(async () => {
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

    for (const parada of rotaAtual) {
      const dist = Math.hypot(coord[0] - parada.lat, coord[1] - parada.lng);
      if (dist < 0.0012 && parada.status !== "Concluído") {
        parada.status = "Concluído";
        await supabase.from("pontos_coleta").update({ status: "Concluído" }).eq("id", parada.id);

        atualizarContadores();
        renderizarListaPainel();
        renderizarListaCompleta();

        const proxima = rotaAtual.find((p) => p.status !== "Concluído");
        if (proxima) {
          document.getElementById("gpsProximaRua").textContent = proxima.street;
          document.getElementById("gpsDetalhes").textContent = `Indo para ${proxima.neighborhood}`;
        }
      }
    }

    passoAtual++;
  }, 160);
}

function limparRota() {
  if (timerSimulacao) {
    clearInterval(timerSimulacao);
    timerSimulacao = null;
  }
  passoAtual = 0;
  layerRota?.clearLayers();
  marcadorCaminhao?.setLatLng(garagemAtual);
  document.getElementById("gpsBanner")?.classList.add("hidden");
  document.getElementById("ordemRotaBox")?.classList.add("hidden");
  const btnSimular = document.getElementById("btnSimular");
  if (btnSimular) {
    btnSimular.disabled = true;
    btnSimular.innerHTML = `<i class="fa-solid fa-play"></i><span>Simular GPS</span>`;
  }
  document.getElementById("statusOperacao").textContent = "Aguardando rota";
  map?.setView(garagemAtual, 14);
  renderizarMarcadores();
  mostrarToast("Rota limpa.");
}

function mostrarToast(msg) {
  const toast = document.getElementById("toast");
  const toastMsg = document.getElementById("toastMsg");
  if (!toast || !toastMsg) return;

  toastMsg.textContent = msg;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2800);
}

function assinarRealtimePontos() {
  if (realtimeChannel) {
    supabase.removeChannel(realtimeChannel);
  }

  realtimeChannel = supabase
    .channel("admin-pontos-coleta")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "pontos_coleta" },
      async (payload) => {
        const novoIbge = payload.new?.cidade_ibge;
        const antigoIbge = payload.old?.cidade_ibge;
        if (
          adminCidadeIbge &&
          novoIbge &&
          antigoIbge &&
          novoIbge !== adminCidadeIbge &&
          antigoIbge !== adminCidadeIbge
        ) {
          return;
        }
        pontos = await buscarPontosSupabase();
        atualizarTudo();
      }
    )
    .subscribe();
}

window.focarMapa = focarMapa;
window.alternarStatus = alternarStatus;

document.addEventListener("DOMContentLoaded", async () => {
  const adminPerfil = await verificarAcesso("admin");
  if (!adminPerfil) return;

  adminCidadeIbge = adminPerfil.cidade_ibge || null;
  adminCep = adminPerfil.cep || null;
  if (adminPerfil.cidade && adminPerfil.uf) {
    adminCidadeUf = `${adminPerfil.cidade}, ${adminPerfil.uf}`;
  }

  atualizarDataCabecalho();
  iniciarMapa();
  await centralizarMapaPorCidade();
  configurarEventos();

  pontos = await buscarPontosSupabase();
  atualizarTudo();
  assinarRealtimePontos();
});