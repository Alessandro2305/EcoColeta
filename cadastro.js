import { cadastrarCidadao } from "./auth.js";

const formCadastro = document.getElementById("formCadastro");
const feedback = document.getElementById("cadastroFeedback");
const btnSubmit = formCadastro?.querySelector('button[type="submit"]');

const inputCpf = document.getElementById("cpf");
const inputTelefone = document.getElementById("telefone");
const inputCep = document.getElementById("cep");

// Máscaras de formatação em tempo real
inputCpf?.addEventListener("input", (e) => {
  let v = e.target.value.replace(/\D/g, "").slice(0, 11);
  v = v.replace(/(\d{3})(\d)/, "$1.$2");
  v = v.replace(/(\d{3})(\d)/, "$1.$2");
  v = v.replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  e.target.value = v;
});

inputTelefone?.addEventListener("input", (e) => {
  let v = e.target.value.replace(/\D/g, "").slice(0, 11);
  if (v.length > 10) {
    v = v.replace(/^(\d{2})(\d{1})(\d{4})(\d{4}).*/, "($1) $2 $3-$4");
  } else if (v.length > 6) {
    v = v.replace(/^(\d{2})(\d{4})(\d{0,4}).*/, "($1) $2-$3");
  } else if (v.length > 2) {
    v = v.replace(/^(\d{2})(\d{0,5})/, "($1) $2");
  }
  e.target.value = v;
});

inputCep?.addEventListener("input", (e) => {
  let v = e.target.value.replace(/\D/g, "").slice(0, 8);
  v = v.replace(/^(\d{5})(\d)/, "$1-$2");
  e.target.value = v;
});

function setFeedback(mensagem, cor) {
  if (!feedback) return;
  feedback.style.color = cor;
  feedback.textContent = mensagem;
}

formCadastro?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const nome = document.getElementById("name").value.trim();
  const email = document.getElementById("email").value.trim();
  const cpfLimpo = inputCpf.value.replace(/\D/g, "");
  const telefoneLimpo = inputTelefone.value.replace(/\D/g, "");
  const rua = document.getElementById("endereco").value.trim();
  const cepLimpo = inputCep.value.replace(/\D/g, "");
  const numeroCasa = document.getElementById("numerocasa").value.trim();
  const senha = document.getElementById("senha").value;
  const confirmaSenha = document.getElementById("confirmasenha").value;

  if (cpfLimpo.length !== 11) {
    setFeedback("Informe um CPF válido com 11 dígitos.", "#f59e0b");
    inputCpf.focus();
    return;
  }

  if (cepLimpo.length !== 8) {
    setFeedback("Informe um CEP válido com 8 dígitos.", "#f59e0b");
    inputCep.focus();
    return;
  }

  if (senha !== confirmaSenha) {
    setFeedback("As senhas não conferem.", "#f59e0b");
    return;
  }

  setFeedback("Criando conta...", "#94a3b8");
  if (btnSubmit) btnSubmit.disabled = true;

  // Monta o endereço completo ou envia os campos separados conforme o auth.js espera
  const enderecoCompleto = `${rua}, nº ${numeroCasa} - CEP ${inputCep.value}`;

  try {
    await cadastrarCidadao(nome, email, senha, {
      cpf: cpfLimpo,
      telefone: telefoneLimpo,
      endereco: enderecoCompleto,
      cep: cepLimpo,
      numero_casa: numeroCasa,
    });

    setFeedback("Cadastro realizado! Redirecionando para o login...", "#22c55e");
    setTimeout(() => {
      window.location.href = "login.html";
    }, 1000);
  } catch (erro) {
    setFeedback("Erro ao cadastrar: " + erro.message, "#f59e0b");
    if (btnSubmit) btnSubmit.disabled = false;
  }
});