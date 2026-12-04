import { supabase } from "./supabase-config.js";

// Cadastrar novo cidadão
export async function cadastrarCidadao(nome, email, password) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { nome }
    }
  });

  if (error) throw error;
  return data;
}

// Fazer login e retornar dados + papel ('cidadao' ou 'admin')
export async function entrarNoSistema(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error) throw error;

  const { data: perfil, error: perfilError } = await supabase
    .from("perfis")
    .select("nome, role")
    .eq("id", data.user.id)
    .single();

  if (perfilError) throw perfilError;

  return {
    user: data.user,
    nome: perfil.nome,
    role: perfil.role
  };
}

// Proteger páginas: bloqueia quem não está logado ou não tem permissão
export async function verificarAcesso(papelExigido = null) {
  const { data: { session } } = await supabase.auth.getSession();
  const paginaAtual = window.location.pathname.split("/").pop();

  if (!session) {
    if (paginaAtual !== "login.html") {
      window.location.href = "login.html";
    }
    return null;
  }

  const { data: perfil, error } = await supabase
    .from("perfis")
    .select("nome, role")
    .eq("id", session.user.id)
    .single();

  if (error || !perfil) {
    console.error("Erro ao buscar perfil em public.perfis (verifique RLS e trigger):", error);
    return null;
  }

  if (papelExigido && perfil.role !== papelExigido) {
    const destino = perfil.role === "admin" ? "admin.html" : "usuario.html";
    if (paginaAtual !== destino) {
      window.location.href = destino;
    }
    return null;
  }

  return perfil;
}

// Encerrar sessão
export async function sairDoSistema() {
  await supabase.auth.signOut();
  window.location.href = "login.html";
}