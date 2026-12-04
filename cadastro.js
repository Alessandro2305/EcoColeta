import { cadastrarCidadao } from "./auth.js";

const formCadastro = document.getElementById("formCadastro");
const feedback = document.getElementById("cadastroFeedback");

formCadastro?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const nome = document.getElementById("name").value.trim();
  const cpf = document.getElementById("cpf").value.trim();
  const email = document.getElementById("email").value.trim();
  const telefone = document.getElementById("telefone").value.trim();
  const endereco = document.getElementById("endereco").value.trim();
  const senha = document.getElementById("senha").value;
  const confirmaSenha = document.getElementById("confirmasenha").value;

  if (senha !== confirmaSenha) {
    if (feedback) {
      feedback.style.color = "#f59e0b";
      feedback.textContent = "As senhas não conferem.";
    }
    return;
  }

  if (feedback) {
    feedback.style.color = "#94a3b8";
    feedback.textContent = "Criando conta...";
  }

  try {
    await cadastrarCidadao(nome, email, senha, { cpf, telefone, endereco });
    if (feedback) {
      feedback.style.color = "#22c55e";
      feedback.textContent = "Cadastro realizado! Redirecionando para o login...";
    }
    setTimeout(() => {
      window.location.href = "login.html";
    }, 1000);
  } catch (erro) {
    if (feedback) {
      feedback.style.color = "#f59e0b";
      feedback.textContent = "Erro ao cadastrar: " + erro.message;
    }
  }
});