import { entrarNoSistema, sairDoSistema } from "./auth.js";

const formLogin = document.getElementById("formLogin");
const emailInput = document.getElementById("loginEmail");
const senhaInput = document.getElementById("loginSenha");
const feedback = document.getElementById("loginFeedback");
const submitBtn = formLogin?.querySelector('button[type="submit"]');
const btnSair = document.querySelector(".btn-sair");

function setFeedback(message, color = "#94a3b8") {
  if (!feedback) return;
  feedback.style.color = color;
  feedback.textContent = message;
}

btnSair?.addEventListener("click", async () => {
  btnSair.disabled = true;
  setFeedback("Saindo...", "#94a3b8");

  try {
    await sairDoSistema();
  } catch (erro) {
    setFeedback(`Erro ao sair: ${erro?.message || "tente novamente."}`, "#f59e0b");
    btnSair.disabled = false;
  }
});

formLogin?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = emailInput?.value.trim() ?? "";
  const senha = senhaInput?.value ?? "";

  if (!email || !senha) {
    setFeedback("Preencha e-mail e senha.", "#f59e0b");
    return;
  }

  if (submitBtn) submitBtn.disabled = true;
  setFeedback("Entrando...", "#94a3b8");

  try {
    const conta = await entrarNoSistema(email, senha);
    const destino = conta?.role === "admin" ? "admin.html" : "usuario.html";
    window.location.href = destino;
  } catch (erro) {
    const msgOriginal = erro?.message || "";
    let mensagem = "Não foi possível entrar. Tente novamente.";

    if (msgOriginal.includes("Invalid login credentials")) {
      mensagem = "E-mail ou senha incorretos (ou usuário não cadastrado).";
    } else if (msgOriginal.includes("Email not confirmed")) {
      mensagem = "Confirme seu e-mail antes de fazer login.";
    } else if (msgOriginal.includes("Too many requests")) {
      mensagem = "Muitas tentativas. Aguarde alguns minutos.";
    } else if (msgOriginal) {
      mensagem = `Falha no login: ${msgOriginal}`;
    }

    if (feedback) {
      setFeedback(mensagem, "#f59e0b");
    } else {
      alert(mensagem);
    }

    if (submitBtn) submitBtn.disabled = false;
  }
});