import { supabase } from "./supabase-config.js";

function escapeHTML(valor = "") {
  return String(valor)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatarDataBR(dataISO) {
  if (typeof dataISO === "string" && /^\d{4}-\d{2}-\d{2}/.test(dataISO)) {
    const [, mes, dia] = dataISO.slice(0, 10).split("-");
    return `${dia}/${mes}`;
  }
  return "Hoje";
}

export async function carregarExtratoERecompensas(userId) {
  if (!userId) {
    return { extrato: [], recompensas: [], vouchers: [] };
  }

  const [extratoRes, recompensasRes, vouchersRes] = await Promise.all([
    supabase
      .from("pontos_extrato")
      .select("id, acao, delta, descricao, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("recompensas")
      .select("id, titulo, descricao, custo_pontos, estoque, estabelecimentos_parceiros(nome, endereco)")
      .eq("ativo", true)
      .order("custo_pontos", { ascending: true }),
    supabase
      .from("resgates_pontos")
      .select("id, codigo_voucher, pontos_debitados, status, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(10)
  ]);

  if (extratoRes.error) console.warn("Erro ao carregar extrato:", extratoRes.error.message);
  if (recompensasRes.error) console.warn("Erro ao carregar recompensas:", recompensasRes.error.message);
  if (vouchersRes.error) console.warn("Erro ao carregar vouchers:", vouchersRes.error.message);

  return {
    extrato: extratoRes.data || [],
    recompensas: recompensasRes.data || [],
    vouchers: vouchersRes.data || []
  };
}

export async function resgatarRecompensaEco(recompensaId, hooks = {}) {
  const { usuarioAtual, onSucesso, onErro, onToast } = hooks;

  if (!usuarioAtual?.id || !recompensaId) {
    onToast?.("Faça login para resgatar recompensas.", "aviso");
    return null;
  }

  const { data, error } = await supabase.rpc("resgatar_recompensa", {
    p_recompensa_id: recompensaId
  });

  if (error) {
    const msg = error.message || "Não foi possível resgatar a recompensa.";
    onToast?.(msg, "erro");
    onErro?.(error);
    return null;
  }

  const linha = Array.isArray(data) ? data[0] : data;

  if (typeof linha?.saldo_restante === "number") {
    await onSucesso?.(linha);
  } else {
    await onSucesso?.(linha);
  }

  onToast?.(`Voucher gerado: ${linha?.codigo_voucher || "OK"}`, "info");
  return linha;
}

export async function renderizarCentralPontos({
  userId,
  saldoAtual = 0,
  onResgatar
} = {}) {
  const elExtrato = document.getElementById("listaExtratoPontos");
  const elRecompensas = document.getElementById("listaRecompensasEco");
  const elVouchers = document.getElementById("listaVouchersEco");

  if (!elExtrato && !elRecompensas && !elVouchers) return;

  const { extrato, recompensas, vouchers } = await carregarExtratoERecompensas(userId);
  const saldo = Number.isFinite(Number(saldoAtual)) ? Number(saldoAtual) : 0;

  if (elExtrato) {
    elExtrato.innerHTML = extrato.length
      ? extrato
          .map((item) => {
            const sinal = item.delta > 0 ? `+${item.delta}` : String(item.delta);
            return `
              <div class="schedule-item">
                <div>
                  <p class="schedule-title">${escapeHTML(item.descricao || item.acao)}</p>
                  <p class="schedule-time">${formatarDataBR(item.created_at)}</p>
                </div>
                <strong>${escapeHTML(sinal)} pts</strong>
              </div>
            `;
          })
          .join("")
      : `<p class="schedule-time">Nenhuma movimentação ainda.</p>`;
  }

  if (elRecompensas) {
    elRecompensas.innerHTML = recompensas.length
      ? recompensas
          .map((rec) => {
            const podeTrocar = saldo >= rec.custo_pontos && rec.estoque > 0;
            const loja = rec.estabelecimentos_parceiros?.nome || "Parceiro local";
            return `
              <div class="schedule-item">
                <div>
                  <p class="schedule-title">${escapeHTML(rec.titulo)}</p>
                  <p class="schedule-time">${escapeHTML(loja)} • ${rec.custo_pontos} pts • Estoque: ${rec.estoque}</p>
                </div>
                <button
                  type="button"
                  class="btn-trocar-recompensa"
                  data-recompensa-id="${escapeHTML(rec.id)}"
                  ${podeTrocar ? "" : "disabled"}
                >
                  Trocar
                </button>
              </div>
            `;
          })
          .join("")
      : `<p class="schedule-time">Nenhuma recompensa cadastrada na sua cidade.</p>`;

    if (typeof onResgatar === "function") {
      elRecompensas.querySelectorAll(".btn-trocar-recompensa").forEach((btn) => {
        btn.addEventListener("click", () => onResgatar(btn.dataset.recompensaId));
      });
    }
  }

  if (elVouchers) {
    elVouchers.innerHTML = vouchers.length
      ? vouchers
          .map(
            (v) => `
              <div class="schedule-item">
                <div>
                  <p class="schedule-title">${escapeHTML(v.codigo_voucher)}</p>
                  <p class="schedule-time">${v.pontos_debitados} pts • ${escapeHTML(v.status)}</p>
                </div>
              </div>
            `
          )
          .join("")
      : `<p class="schedule-time">Nenhum voucher emitido.</p>`;
  }
}