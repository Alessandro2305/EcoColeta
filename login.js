import { entrarNoSistema } from "./auth.js";

const formLogin = document.getElementById("formLogin");
const emailInput = document.getElementById("loginEmail");
const senhaInput = document.getElementById("loginSenha");
const feedback = document.getElementById("loginFeedback");
const submitBtn = formLogin?.querySelector('button[type="submit"]');

function setFeedback(message, color = "#94a3b8") {
  if (!feedback) return;
  feedback.style.color = color;
  feedback.textContent = message;
}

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
    const mensagem = `Falha no login: ${erro?.message || "erro inesperado."}`;
    if (feedback) {
      setFeedback(mensagem, "#f59e0b");
    } else {
      alert(mensagem);
    }
    if (submitBtn) submitBtn.disabled = false;
  }
});