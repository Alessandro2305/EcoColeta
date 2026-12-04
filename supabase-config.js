import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://puvwqshbhheuskilqxkc.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB1dndxc2hiaGhldXNraWxxeGtjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyMzgwMTcsImV4cCI6MjExMTgxNDAxN30.2Lzva6UZEIDG4uivEpSlAtaE-GZQLdRHgpm1qxnJ_kA";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Busca todos os pontos ordenados do mais recente para o mais antigo
export async function buscarPontos() {
  const { data, error } = await supabase
    .from("pontos_coleta")
    .select("*")
    .order("id", { ascending: false });

  if (error) {
    console.error("Erro ao buscar pontos:", error);
    return [];
  }
  return data;
}

// Cria um novo pedido de coleta (usado na tela do usuário ou admin)
export async function criarPonto(ponto) {
  const { data, error } = await supabase
    .from("pontos_coleta")
    .insert([ponto])
    .select()
    .single();

  if (error) {
    console.error("Erro ao criar ponto:", error);
    return null;
  }
  return data;
}

// Atualiza o status de um ponto ('Pendente', 'Em coleta', 'Concluído')
export async function atualizarStatusPonto(id, status) {
  const { data, error } = await supabase
    .from("pontos_coleta")
    .update({ status })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    console.error("Erro ao atualizar status:", error);
    return null;
  }
  return data;
}

// Escuta qualquer mudança na tabela em tempo real
export function observarPontosEmTempoReal(aoMudar) {
  return supabase
    .channel("pontos-coleta-realtime")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "pontos_coleta" },
      () => {
        aoMudar();
      }
    )
    .subscribe();
}